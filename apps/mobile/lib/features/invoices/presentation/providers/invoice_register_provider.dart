import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'invoice_register_provider.g.dart';

/// No automatic retry: a refused or failed load shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// Rows per page. The server allows up to 100.
const registerPageSize = 25;

/// The user has no `invoice.register.view`: the register is not shown.
class RegisterNotGranted implements Exception {
  const RegisterNotGranted();
}

/// The register's filters for the current workspace. A new workspace starts
/// from none.
@riverpod
class InvoiceRegisterFilters extends _$InvoiceRegisterFilters {
  @override
  RegisterFilters build() {
    ref.watch(currentWorkspaceProvider);
    return const RegisterFilters();
  }

  void set(RegisterFilters filters) => state = filters;
}

/// The loaded pages.
class RegisterState {
  const RegisterState({
    required this.rows,
    required this.hasMore,
    this.loadingMore = false,
    this.moreError,
  });

  final List<RegisterRow> rows;
  final bool hasMore;
  final bool loadingMore;

  /// Why the next page could not load (the rows above stay).
  final Object? moreError;

  RegisterState copyWith({
    List<RegisterRow>? rows,
    bool? hasMore,
    bool? loadingMore,
    Object? Function()? moreError,
  }) => RegisterState(
    rows: rows ?? this.rows,
    hasMore: hasMore ?? this.hasMore,
    loadingMore: loadingMore ?? this.loadingMore,
    moreError: moreError == null ? this.moreError : moreError(),
  );
}

/// The register for the current workspace and filters, from the server,
/// page by page (`salesInvoices.list` in register mode). The first page is
/// also saved in the encrypted workspace cache (WSP-2), only to show while
/// a fresh one loads or when there is no connection.
@Riverpod(retry: _noRetry)
class InvoiceRegister extends _$InvoiceRegister {
  @override
  Future<RegisterState> build() async {
    final workspace = ref.watch(currentWorkspaceProvider);
    final access = await ref.watch(accessProvider.future);
    final filters = ref.watch(invoiceRegisterFiltersProvider);
    if (workspace == null || access == null) {
      return const RegisterState(rows: [], hasMore: false);
    }
    if (!access.can(Capability.invoiceRegisterView)) {
      throw const RegisterNotGranted();
    }
    final raw = await ref
        .read(invoiceRegisterRepositoryProvider)
        .pageJson(filters, limit: registerPageSize, offset: 0);
    final rows = parseRegisterPage(raw);
    await _saveFirstPage(workspace, filters, raw);
    return RegisterState(rows: rows, hasMore: rows.length == registerPageSize);
  }

  Future<void> _saveFirstPage(
    Workspace workspace,
    RegisterFilters filters,
    List<Object?> raw,
  ) async {
    try {
      await ref.read(workspaceCacheStoreProvider).write(
        CacheContext.of(workspace),
        filters.cacheKey,
        {'savedAt': DateTime.now().toUtc().toIso8601String(), 'rows': raw},
      );
    } catch (_) {
      // A cache is a convenience; failing to save it changes nothing.
    }
  }

  /// Loads the next page when the list nears its end.
  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || !current.hasMore || current.loadingMore) return;
    state = AsyncData(
      current.copyWith(loadingMore: true, moreError: () => null),
    );
    final filters = ref.read(invoiceRegisterFiltersProvider);
    try {
      final raw = await ref
          .read(invoiceRegisterRepositoryProvider)
          .pageJson(
            filters,
            limit: registerPageSize,
            offset: current.rows.length,
          );
      final next = parseRegisterPage(raw);
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(
          rows: [...current.rows, ...next],
          hasMore: next.length == registerPageSize,
          loadingMore: false,
        ),
      );
    } catch (error) {
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(loadingMore: false, moreError: () => error),
      );
    }
  }
}

/// The saved first page for the current workspace and filters, if any.
class CachedRegisterPage {
  const CachedRegisterPage({required this.rows, required this.savedAt});

  final List<RegisterRow> rows;
  final DateTime savedAt;
}

@Riverpod(retry: _noRetry)
Future<CachedRegisterPage?> cachedRegisterPage(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final filters = ref.watch(invoiceRegisterFiltersProvider);
  if (workspace == null) return null;
  try {
    final saved = await ref
        .read(workspaceCacheStoreProvider)
        .read(CacheContext.of(workspace), filters.cacheKey);
    if (saved is! Map) return null;
    final savedAt = DateTime.tryParse('${saved['savedAt']}');
    if (savedAt == null) return null;
    return CachedRegisterPage(
      rows: parseRegisterPage(saved['rows']),
      savedAt: savedAt,
    );
  } catch (_) {
    return null;
  }
}

/// A link to the register without `invoice.register.view`: the server is
/// still asked, so it decides and audits a refusal; the app shows only the
/// denied state, whatever it answers.
@Riverpod(retry: _noRetry)
Future<void> invoiceRegisterDeniedProbe(Ref ref) async {
  if (ref.watch(currentWorkspaceProvider) == null) return;
  try {
    await ref
        .read(invoiceRegisterRepositoryProvider)
        .pageJson(const RegisterFilters(), limit: 1, offset: 0);
  } catch (_) {
    // Refused (403, audited by the server) or failed: denied either way.
  }
}

/// One invoice opened from the register or an old link
/// (`salesInvoices.get`). The server checks company and branch; a row from
/// another branch is refused there.
@Riverpod(retry: _noRetry)
Future<RegisterRow> openedInvoice(Ref ref, int id) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) throw const RegisterNotGranted();
  if (!access.can(Capability.invoiceRegisterView)) {
    throw const RegisterNotGranted();
  }
  final json = await ref.read(invoiceRegisterRepositoryProvider).invoice(id);
  // `get` does not carry the register's derived fields; the source is
  // worked out the same way the server does.
  final source = json['recordOrigin'] == 'historical'
      ? 'historical'
      : (json['manualSerial'] is String &&
            (json['manualSerial'] as String).trim().isNotEmpty)
      ? 'manual'
      : json['status'] == 'draft'
      ? 'draft'
      : 'electronic';
  return parseRegisterRow({...json, 'source': source});
}
