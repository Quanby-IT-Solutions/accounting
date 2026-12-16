import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_memo_source.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'credit_history_provider.g.dart';

/// No automatic retry: a refused or failed load shows its state and Retry.
Duration? _noRetry(int retryCount, Object error) => null;

/// The user has no `credit.memo.view`: nothing is asked or shown.
class CreditsNotGranted implements Exception {
  const CreditsNotGranted();
}

/// Rows of source invoices per page.
const creditSourcePageSize = 25;

/// Re-read for every workspace (P03); throws without `credit.memo.view`.
Future<void> _requireCredits(Ref ref) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) throw const CreditsNotGranted();
  if (!access.can(Capability.creditMemoView)) throw const CreditsNotGranted();
}

/// The source-invoice search on the Credit Memos tab. A new workspace starts
/// from none.
@riverpod
class CreditSourceSearch extends _$CreditSourceSearch {
  @override
  String build() {
    ref.watch(currentWorkspaceProvider);
    return '';
  }

  void set(String search) => state = search.trim();
}

/// The loaded source invoices.
class CreditSources {
  const CreditSources({
    required this.rows,
    required this.hasMore,
    this.loadingMore = false,
    this.moreError,
  });

  final List<RegisterRow> rows;
  final bool hasMore;
  final bool loadingMore;
  final Object? moreError;
}

/// Invoices that can carry credits: the register (`salesInvoices.list`,
/// register mode) with `source=electronic`, keeping only issued rows
/// (INV-1 `isIssuedElectronic`). The server filters by workspace and branch.
/// Not cached: a credit's source is always read fresh.
@Riverpod(retry: _noRetry)
class CreditSourceInvoices extends _$CreditSourceInvoices {
  RegisterFilters get _filters => RegisterFilters(
    source: InvoiceSource.electronic,
    search: ref.read(creditSourceSearchProvider),
  );

  Future<(List<RegisterRow>, bool)> _page(int offset) async {
    final raw = await ref
        .read(invoiceRegisterRepositoryProvider)
        .pageJson(_filters, limit: creditSourcePageSize, offset: offset);
    final rows = parseRegisterPage(raw);
    return (
      rows.where((row) => row.isIssuedElectronic).toList(),
      rows.length == creditSourcePageSize,
    );
  }

  @override
  Future<CreditSources> build() async {
    // Watched before any await: otherwise, while access is re-read (a tab
    // change), the search has no listener, is disposed and comes back empty.
    ref.watch(creditSourceSearchProvider);
    await _requireCredits(ref);
    _sent = creditSourcePageSize;
    final (rows, hasMore) = await _page(0);
    return CreditSources(rows: rows, hasMore: hasMore);
  }

  /// The next page, when asked for.
  Future<void> loadMore() async {
    final current = state.value;
    if (current == null || !current.hasMore || current.loadingMore) return;
    state = AsyncData(
      CreditSources(rows: current.rows, hasMore: true, loadingMore: true),
    );
    try {
      // The server's offset counts every row it sent, issued or not.
      final (rows, hasMore) = await _page(_sent);
      if (!ref.mounted) return;
      _sent += creditSourcePageSize;
      state = AsyncData(
        CreditSources(rows: [...current.rows, ...rows], hasMore: hasMore),
      );
    } catch (error) {
      if (!ref.mounted) return;
      state = AsyncData(
        CreditSources(rows: current.rows, hasMore: true, moreError: error),
      );
    }
  }

  int _sent = creditSourcePageSize;
}

/// An invoice's credit memos, fresh from `invoiceCredits.listCreditMemos`
/// for the current workspace (AC1).
@Riverpod(retry: _noRetry)
Future<List<CreditMemo>> invoiceCreditMemos(Ref ref, int invoiceId) async {
  await _requireCredits(ref);
  return ref.read(creditHistoryRepositoryProvider).creditMemos(invoiceId);
}

/// An invoice's refunds, fresh from `invoiceCredits.listRefunds` (AC1).
@Riverpod(retry: _noRetry)
Future<List<CreditRefund>> invoiceRefunds(Ref ref, int invoiceId) async {
  await _requireCredits(ref);
  return ref.read(creditHistoryRepositoryProvider).refunds(invoiceId);
}

/// What a credit memo for the invoice will print (RON-406), fresh from
/// `invoiceCredits.creditMemoSource`. Never cached.
@Riverpod(retry: _noRetry)
Future<CreditMemoSource> creditMemoSource(Ref ref, int invoiceId) async {
  await _requireCredits(ref);
  return ref.read(creditHistoryRepositoryProvider).source(invoiceId);
}

/// The invoice an unposted memo corrects (RON-407): its line, for the draft
/// page. Fresh from `salesInvoices.get`, never cached.
@Riverpod(retry: _noRetry)
Future<InvoiceDetail> creditMemoInvoice(Ref ref, int invoiceId) async {
  await _requireCredits(ref);
  return ref.read(invoiceDocumentsRepositoryProvider).invoice(invoiceId);
}

/// A posted memo's PDF from `invoiceCredits.creditMemoPdf` (AC3). Never
/// cached and never rendered on the device: the bytes are the server's.
///
/// The server audits each read, so it is read once per opening (RON-407):
/// access that was only checked again reads nothing; access taken away
/// drops the bytes.
@Riverpod(retry: _noRetry)
Future<CreditMemoPdf> creditMemoPdf(Ref ref, int memoId) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final (known, granted) = ref.watch(
    accessProvider.select(
      (access) => (
        access.hasValue || access.hasError,
        access.value?.can(Capability.creditMemoView) ?? false,
      ),
    ),
  );
  // Read again as soon as the access is known.
  if (!known) return Completer<CreditMemoPdf>().future;
  if (workspace == null || !granted) throw const CreditsNotGranted();
  return ref.read(creditHistoryRepositoryProvider).creditMemoPdf(memoId);
}

/// The workspace's credit memo register (CRD-8), fresh from
/// `invoiceCredits.listCreditMemos` with no invoice: the branch workspace's
/// memos, or the company's in All branches (the server scopes both).
/// Never cached.
@Riverpod(retry: _noRetry)
Future<List<CreditMemo>> creditMemoRegister(Ref ref) async {
  await _requireCredits(ref);
  final workspace = ref.read(currentWorkspaceProvider);
  return ref
      .read(creditHistoryRepositoryProvider)
      .register(branchId: workspace?.branchId);
}

/// What a register search matches (CRD-8), as on the web: the memo's
/// document number or return number, the source invoice number and the
/// customer, ignoring case.
bool creditMemoMatches(CreditMemo memo, String search) {
  final term = search.trim().toLowerCase();
  if (term.isEmpty) return true;
  return [
    memo.documentNo ?? memo.returnNo,
    memo.returnNo,
    memo.sourceInvoiceNo,
    memo.customerName ?? '',
  ].join(' ').toLowerCase().contains(term);
}

/// The credit memo layout with example data (CRD-9), fresh from
/// `GET /adjustment-documents/credit-memo-template.pdf`. Never cached; the
/// bytes shown are the server's.
@Riverpod(retry: _noRetry)
Future<Uint8List> creditMemoTemplatePdf(Ref ref) async {
  await _requireCredits(ref);
  return ref.read(creditHistoryRepositoryProvider).templatePdf();
}

/// Whether both histories of [invoiceId] are settled (AC2): a credit write
/// waits while either loads, reloads or has failed.
HistoryReadiness creditHistoryReadiness(
  AsyncValue<Object?> memos,
  AsyncValue<Object?> refunds,
) {
  if (memos.hasError || refunds.hasError) {
    return memos.isLoading || refunds.isLoading
        ? HistoryReadiness.loading
        : HistoryReadiness.failed;
  }
  if (memos.isLoading || refunds.isLoading) return HistoryReadiness.loading;
  return HistoryReadiness.ready;
}
