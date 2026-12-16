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
    int? nextOffset,
  }) : _nextOffset = nextOffset;

  final List<RegisterRow> rows;

  /// INV-16: where the next server page starts. With a review filter the
  /// rows are narrowed on the phone, so it can be past [rows].
  final int? _nextOffset;
  int get nextOffset => _nextOffset ?? rows.length;
  final bool hasMore;
  final bool loadingMore;

  /// Why the next page could not load (the rows above stay).
  final Object? moreError;

  RegisterState copyWith({
    List<RegisterRow>? rows,
    bool? hasMore,
    bool? loadingMore,
    Object? Function()? moreError,
    int? nextOffset,
  }) => RegisterState(
    rows: rows ?? this.rows,
    hasMore: hasMore ?? this.hasMore,
    loadingMore: loadingMore ?? this.loadingMore,
    moreError: moreError == null ? this.moreError : moreError(),
    nextOffset: nextOffset ?? _nextOffset,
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
    final page = parseRegisterPage(raw);
    await _saveFirstPage(workspace, filters, raw);
    if (filters.view == null) {
      return RegisterState(
        rows: page,
        hasMore: page.length == registerPageSize,
      );
    }
    // INV-16: a review filter narrows each page; read on (a few pages at
    // most) until something shows or the server has no more.
    var rows = filters.narrow(page);
    var offset = page.length;
    var more = page.length == registerPageSize;
    for (var extra = 0; rows.isEmpty && more && extra < 3; extra++) {
      final next = parseRegisterPage(
        await ref
            .read(invoiceRegisterRepositoryProvider)
            .pageJson(filters, limit: registerPageSize, offset: offset),
      );
      rows = [...rows, ...filters.narrow(next)];
      offset += next.length;
      more = next.length == registerPageSize;
    }
    return RegisterState(rows: rows, hasMore: more, nextOffset: offset);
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

  /// RON-336: reads the pages already loaded again, keeping the list (and so
  /// the reader's place) on screen until the answer arrives. A failure
  /// changes nothing; pull to refresh still says why.
  Future<void> refreshInPlace() async {
    final current = state.value;
    if (current == null || state.isLoading || state.hasError) {
      ref.invalidateSelf();
      return;
    }
    if (current.loadingMore) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final filters = ref.read(invoiceRegisterFiltersProvider);
    if (workspace == null) return;
    final rows = <RegisterRow>[];
    var offset = 0;
    var more = true;
    try {
      while (more && (offset == 0 || offset < current.nextOffset)) {
        final raw = await ref
            .read(invoiceRegisterRepositoryProvider)
            .pageJson(filters, limit: registerPageSize, offset: offset);
        if (!ref.mounted ||
            ref.read(currentWorkspaceProvider)?.generation !=
                workspace.generation ||
            ref.read(invoiceRegisterFiltersProvider) != filters) {
          return;
        }
        final page = parseRegisterPage(raw);
        if (offset == 0) await _saveFirstPage(workspace, filters, raw);
        rows.addAll(filters.narrow(page));
        offset += page.length;
        more = page.length == registerPageSize;
      }
    } catch (_) {
      return;
    }
    // A page loaded meanwhile wins: its offset is further along.
    if (!ref.mounted || !identical(state.value, current)) return;
    state = AsyncData(
      RegisterState(rows: rows, hasMore: more, nextOffset: offset),
    );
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
            offset: current.nextOffset,
          );
      final next = parseRegisterPage(raw);
      if (!ref.mounted) return;
      state = AsyncData(
        current.copyWith(
          rows: [...current.rows, ...filters.narrow(next)],
          hasMore: next.length == registerPageSize,
          loadingMore: false,
          nextOffset: current.nextOffset + next.length,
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
      rows: filters.narrow(parseRegisterPage(saved['rows'])),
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
