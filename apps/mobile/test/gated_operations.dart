// REL-1 (guide §8, P15): the operations the app must never call, even
// though a contract method exists for each. Shared by
// `test/gated_operations_test.dart` (source and route-table scan) and
// `integration_test/gated_features_test.dart` (device network capture).
//
// Each entry names the pinned contract procedure
// (`packages/contracts/mobile/orpc-contract.json`), so a renamed or removed
// operation fails the test instead of silently dropping out of the list.
// A future release that opens a gate removes its entry here in the same
// change as its approved acceptance criteria (`docs/gated-features.md`).

/// Why an operation is gated: the row in `docs/gated-features.md`.
// RON-456 / RON-457 (owner, 2026-12-22) opened reserved-number issuance
// (`offline-number-reservations`, `offline-issued-invoices`). The older block
// reservation and serial sync below stay gated.
enum GatedFeature {
  birSubmission('1. Direct BIR submission and the approved JSON export'),
  offlineOfficialNumbers('3. New final official offline numbers'),
  commercialAutomation('5. Unapproved commercial automation'),
  collections('Gated backlog: collections (COL-1, COL-2)');

  const GatedFeature(this.label);
  final String label;
}

class GatedOperation {
  const GatedOperation(this.procedure, this.method, this.path, this.feature);

  /// The oRPC procedure in the pinned contract artifact.
  final String procedure;
  final String method;

  /// The contract path without `/v1`, `{id}` for a path parameter.
  final String path;
  final GatedFeature feature;

  /// Whether a request ([method], URL [requestPath] such as
  /// `/api/v1/bir-eis/submissions/7`) is this operation.
  bool matches(String method, String requestPath) {
    if (method.toUpperCase() != this.method) return false;
    final pattern = RegExp(
      '/v1${RegExp.escape(path).replaceAll(RegExp(r'\\\{[^}]+\\\}'), '[^/]+')}'
      r'/?$',
    );
    return pattern.hasMatch(requestPath);
  }
}

const gatedOperations = [
  GatedOperation(
    'birEis.health',
    'GET',
    '/bir-eis/health',
    GatedFeature.birSubmission,
  ),
  GatedOperation(
    'birEis.list',
    'GET',
    '/bir-eis/submissions',
    GatedFeature.birSubmission,
  ),
  GatedOperation(
    'birEis.get',
    'GET',
    '/bir-eis/submissions/{id}',
    GatedFeature.birSubmission,
  ),
  GatedOperation(
    'birEis.retry',
    'POST',
    '/bir-eis/submissions/{id}/retry',
    GatedFeature.birSubmission,
  ),
  GatedOperation(
    'einvoiceFunctional.reserveOfflineBlock',
    'POST',
    '/einvoice/offline-blocks',
    GatedFeature.offlineOfficialNumbers,
  ),
  GatedOperation(
    'einvoiceFunctional.syncOfflineSerial',
    'POST',
    '/einvoice/offline-serial-sync',
    GatedFeature.offlineOfficialNumbers,
  ),
  GatedOperation(
    'salesInvoices.recordQlegalPlatformFee',
    'POST',
    '/sales-invoice-official-receipt/quanby-platform-fees',
    GatedFeature.commercialAutomation,
  ),
  GatedOperation(
    'salesInvoices.recordQlegalSalesInvoice',
    'POST',
    '/sales-invoice-official-receipt/qlegal/sales-invoices',
    GatedFeature.commercialAutomation,
  ),
  GatedOperation(
    'salesInvoices.recordQlegalServiceInvoice',
    'POST',
    '/sales-invoice-official-receipt/qlegal/service-invoices',
    GatedFeature.commercialAutomation,
  ),
  GatedOperation(
    'salesInvoices.getQlegalInvoicePdf',
    'GET',
    '/sales-invoice-official-receipt/qlegal/service-invoices/{id}/pdf',
    GatedFeature.commercialAutomation,
  ),
  // COL-1 opened `payments.create` and COL-2 `payments.list` and
  // `payments.get`; the rest stay gated.
  GatedOperation(
    'payments.acknowledge',
    'POST',
    '/payments/acknowledgements',
    GatedFeature.collections,
  ),
  GatedOperation(
    'payments.recordQlegalPayment',
    'POST',
    '/payments/qlegal/payments',
    GatedFeature.collections,
  ),
  GatedOperation(
    'payments.updateReconciliation',
    'PATCH',
    '/payments/{id}/reconciliation',
    GatedFeature.collections,
  ),
  GatedOperation(
    'payments.reverse',
    'POST',
    '/payments/{id}/reverse',
    GatedFeature.collections,
  ),
];

/// Path fragments that only gated operations use. No app source file may
/// contain one (as a literal or an `ApiConstants` getter's value).
const gatedPathFragments = [
  'bir-eis',
  'offline-serial-sync',
  'quanby-platform-fees',
  '/qlegal/',
  // COL-1 and COL-2: `/payments` and `/payments/{id}` are open. The app
  // builds the id path from `ApiConstants.collections`, so no source names
  // `/payments/`; the gated sub-paths stay in [gatedOperations].
  '/payments/',
];

/// Words that would name a gated feature in a route or destination.
final gatedRouteWords = RegExp(
  r'bir|eis|submission|json|reserv|payment|collection|subscription|billing|'
  r'platform-fee|qlegal|purge|replace|approver|warehouse|stock|cwt',
  caseSensitive: false,
);

/// The first gated operation [method] and [requestPath] hit, or null.
GatedOperation? gatedOperationFor(String method, String requestPath) {
  for (final operation in gatedOperations) {
    if (operation.matches(method, requestPath)) return operation;
  }
  return null;
}
