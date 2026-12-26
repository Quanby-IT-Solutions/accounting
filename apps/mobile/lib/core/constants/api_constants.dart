import 'package:flutter/foundation.dart';

/// Backend endpoints, resolved from build-time configuration.
///
/// The `API_BASE_URL` value used to come from a bundled `.env` asset
/// with a hard-coded `http://10.0.2.2:3000/api` fallback. Two problems: the
/// `.env` shipped inside every APK in cleartext, and a release built without
/// configuration silently pointed at a non-TLS address instead of failing.
///
/// Configuration now arrives via `--dart-define`, which is compiled in rather
/// than bundled as a readable asset:
///
/// ```bash
/// flutter build apk --release \
///   --dart-define=API_BASE_URL=https://qcas-be.quanbyit.com/api \
///   --dart-define=API_VERSION=v1
/// ```
class ApiConstants {
  ApiConstants._();

  /// Raw compile-time value. Empty when the define was not supplied.
  static const String _baseUrl = String.fromEnvironment('API_BASE_URL');

  static const String apiVersion = String.fromEnvironment(
    'API_VERSION',
    defaultValue: 'v1',
  );

  /// The production API, used by a release build given no `API_BASE_URL`.
  static const String _releaseUrl = 'https://invoices.ph/api';

  /// Base URL for the backend.
  ///
  /// `API_BASE_URL` wins when set. A release build without it uses the
  /// production API, never a plaintext address. Debug builds fall back to the
  /// local emulator's or simulator's host address so local work needs no
  /// extra flags.
  static String get baseUrl {
    if (_baseUrl.isNotEmpty) {
      // A real check, not an `assert`: asserts are stripped from release
      // builds, so an assert here would be absent from the only mode it
      // claims to guard. The release manifest denies cleartext anyway, but
      // failing loudly at startup beats every request dying obscurely later.
      if (kReleaseMode && !_baseUrl.startsWith('https://')) {
        throw StateError(
          'API_BASE_URL must be https:// in release builds — got "$_baseUrl". '
          'Release builds deny cleartext traffic, so a plain-http endpoint '
          'cannot work.',
        );
      }
      return _baseUrl;
    }

    if (kReleaseMode) return _releaseUrl;

    // Debug/profile only: how a local emulator reaches the host machine.
    // The Android emulator uses its 10.0.2.2 alias; the iOS simulator shares
    // the Mac's network, so it uses localhost. A physical phone reaches
    // neither and needs API_BASE_URL.
    final host = defaultTargetPlatform == TargetPlatform.iOS
        ? 'localhost'
        : '10.0.2.2';
    return 'http://$host:3000/api';
  }

  static String get versionedUrl => '$baseUrl/$apiVersion';

  /// The server's software identity and minimum app versions (REL-7,
  /// REL-8). Public.
  static String get mobileAppInfo => '$versionedUrl/mobile/app-info';

  // Auth endpoints (Better Auth, served by the accounting backend under
  // /api/v1/auth; no envelope).
  static String get signIn => '$versionedUrl/auth/sign-in/email';

  /// Google sign-in with an ID token from the phone (ACC-8).
  static String get signInSocial => '$versionedUrl/auth/sign-in/social';

  /// Public account creation (`RegistrationController`, ACC-4). No session.
  static String get registration => '$versionedUrl/registration';

  /// `users.resetPassword` for [userId]: the required change (ACC-2).
  static String resetPassword(String userId) =>
      '$versionedUrl/users/${Uri.encodeComponent(userId)}/reset-password';

  // The signed-in user's own account (ACC-6): `users.get` and `users.update`,
  // `users.getEsign` and `users.setEsign`, and the validated upload with its
  // authorised download.
  static String user(String userId) =>
      '$versionedUrl/users/${Uri.encodeComponent(userId)}';
  static String userEsign(String userId) => '${user(userId)}/esign';
  static String get uploadSingle => '$versionedUrl/upload/single';
  static String get uploadContent => '$versionedUrl/upload/content';

  /// Password recovery before sign-in (`users.requestForgotPassword` and
  /// `users.completeForgotPassword`, ACC-3).
  static String get requestForgotPassword =>
      '$versionedUrl/users/forgot-password/request';
  static String get completeForgotPassword =>
      '$versionedUrl/users/forgot-password/reset';

  // Email second factor (Better Auth twoFactor plugin, ACC-1).
  static String get sendSignInCode => '$versionedUrl/auth/two-factor/send-otp';
  static String get verifySignInCode =>
      '$versionedUrl/auth/two-factor/verify-otp';
  static String get disableTwoFactor => '$versionedUrl/auth/two-factor/disable';
  static String get signOut => '$versionedUrl/auth/sign-out';
  static String get getSession => '$versionedUrl/auth/get-session';

  // Workspace endpoints the web app already uses (MOB-2). The active company
  // lives on the server session; the branch is chosen per request.
  static String get clientWorkspaces => '$versionedUrl/client-workspaces';
  static String get switchClientWorkspace =>
      '$versionedUrl/client-workspaces/switch';
  static String get branchWorkspaces => '$versionedUrl/branch-workspaces';

  /// The user's page grants (`allowedRoutes`), for visibility only (FND-4).
  static String get routeAccess => '$versionedUrl/workspace-data/route-access';

  /// The server's invoice report: totals and counts for a period
  /// (`invoiceReports.overview`, DSH-1).
  static String get invoiceReports => '$versionedUrl/invoice-reports';

  /// The same report as a CSV file (`invoiceReports.exportCsv`, DSH-2).
  static String get invoiceReportsCsv => '$versionedUrl/invoice-reports/csv';

  /// Invoices (`salesInvoices.list` and `salesInvoices.get`). The legacy
  /// "official receipt" in the path does not change what a primary invoice
  /// is (guide M06).
  static String get salesInvoices =>
      '$versionedUrl/sales-invoice-official-receipt/invoices';

  /// The saved PDF archive (`transaction_documents`, INV-2): the list, and
  /// `/{id}/content` for the exact archived bytes.
  static String get documents => '$versionedUrl/accounting/documents';

  /// Server-rendered invoice PDF; for a draft, watermarked "DRAFT - NOT
  /// ISSUED" (INV-2).
  static String get invoicePdf => '$versionedUrl/accounting/invoice-pdf';

  /// An invoice's credit memos (`invoiceCredits.listCreditMemos`), its
  /// refunds (`/refunds`), a posted memo's PDF (`/{id}/pdf`) (CRD-1) and
  /// its JSON (`/{id}/json`, CRD-7).
  static String get invoiceCredits => '$versionedUrl/invoice-credits';

  /// One issued invoice as JSON (`GET /invoice-json/{id}`, INV-15).
  /// Read-only; the BIR preview exports under the same path stay gated
  /// (REL-1) and are never asked for.
  static String invoiceJson(int id) => '$versionedUrl/invoice-json/$id';

  /// One invoice's audit history as JSON (`POST /invoice-audit/{id}`,
  /// INV-15). An export, not a change: sent without an `Idempotency-Key`.
  static String invoiceAudit(int id) => '$versionedUrl/invoice-audit/$id';

  /// Records a collection on an issued invoice (`payments.create`, COL-1),
  /// lists an invoice's collections and reads one (`payments.list`,
  /// `payments.get`, COL-2). The other payments routes stay gated (REL-1).
  static String get collections => '$versionedUrl/payments';

  /// A buyer link for an issued invoice (`einvoiceFunctional.createBuyerLink`,
  /// DLV-1).
  static String get buyerLink => '$versionedUrl/einvoice/buyer-link';

  /// Emails an issued invoice to the buyer (`einvoiceFunctional.sendToBuyer`,
  /// DLV-2).
  static String get buyerEmail => '$versionedUrl/einvoice/send';

  /// The public buyer view of one invoice (`einvoiceFunctional.publicInvoice`,
  /// `{token}`, and `/pdf`, DLV-4). Sent without a session or workspace.
  static String get buyerPublicInvoice => '$versionedUrl/einvoice/buyer';

  /// Prepares the device for offline capture (`GET /offline/prepare`, OFF-1):
  /// the `/offline/context` answer, with the invoice write grant and a
  /// concrete branch required.
  static String get offlinePrepare => '$versionedUrl/offline/prepare';

  /// The web's read of the same answer, which "All branches" may ask
  /// (`branchId` is then null).
  static String get offlineContext => '$versionedUrl/offline/context';

  /// Syncs one offline draft (`POST /offline/sync`, OFF-3).
  static String get offlineSync => '$versionedUrl/offline/sync';

  /// Delivers the offline draft audit trail (`POST /offline/audit-events`,
  /// RON-339).
  static String get offlineAuditEvents => '$versionedUrl/offline/audit-events';

  /// Legacy manual invoices of a period (`einvoiceFunctional.manualInvoices`,
  /// OFF-5), scoped to the workspace branch.
  static String get manualInvoices => '$versionedUrl/einvoice/manual-invoices';

  /// The downtime report (`einvoiceFunctional.downtimeInvoices`); OFF-5 reads
  /// only its paper register rows, in All branches.
  static String get downtimeInvoices =>
      '$versionedUrl/einvoice/downtime-invoices';

  /// A paper register record's source-record PDF copy (`/{id}/copy`, OFF-5).
  /// The server answers only in All branches.
  static String get downtimePaperInvoices =>
      '$versionedUrl/einvoice/downtime-paper-invoices';

  /// Historical reserved offline number blocks (`einvoiceFunctional
  /// .offlineBlocks`, GET only; OFF-6 never reserves).
  static String get offlineBlocks => '$versionedUrl/einvoice/offline-blocks';

  /// This phone's blocks of official invoice numbers (RON-343, RON-456):
  /// `einvoiceFunctional.offlineNumberReservations` (GET `?deviceId=`) and
  /// `einvoiceFunctional.reserveOfflineNumbers` (POST). The server answers
  /// 409 while its `OFFLINE_NUMBER_RESERVATION_ENABLED` flag is off.
  static String get offlineNumberReservations =>
      '$versionedUrl/einvoice/offline-number-reservations';

  /// An invoice issued on the phone with one of its reserved numbers
  /// (`einvoiceFunctional.syncOfflineIssuedInvoice`, RON-344, RON-457, POST).
  /// The server answers 409 with no reason while its
  /// `OFFLINE_NUMBER_RESERVATION_ENABLED` flag is off.
  static String get offlineIssuedInvoices =>
      '$versionedUrl/einvoice/offline-issued-invoices';

  /// Offline references mapped to server serials, and the adjustment notices
  /// (`einvoiceFunctional.offlineReconciliation`, OFF-6).
  static String get offlineReconciliation =>
      '$versionedUrl/einvoice/offline-reconciliation';

  /// Issued invoices checked against their saved archives
  /// (`einvoiceFunctional.localArchiveChecks`, RON-365). Read-only.
  static String get localArchiveChecks =>
      '$versionedUrl/einvoice/local-archive-checks';

  /// The administrator-only offline and numbering audit trail
  /// (`offlineAuditTrail.list`, RON-360). Read-only: no write route exists.
  static String get offlineAuditTrail => '$versionedUrl/offline-audit-trail';

  /// An Offline Sync Adjustment Notice PDF: `.../{id}/pdf` (OFF-6).
  static String get offlineSyncNotices =>
      '$versionedUrl/einvoice/offline-sync-notices';

  /// An invoice's buyer delivery attempts
  /// (`einvoiceFunctional.buyerDeliveryHistory`, DLV-2).
  static String get buyerDeliveryHistory =>
      '$versionedUrl/einvoice/buyer-delivery-history';

  /// An invoice's active buyer share, shown again
  /// (`einvoiceFunctional.getBuyerShare`, `{invoiceId}/{shareId}`, DLV-5).
  /// The answer holds a bearer link: never cached or logged (P14).
  static String get buyerShares => '$versionedUrl/einvoice/buyer-shares';

  /// The public address printed on an issued invoice
  /// (`einvoiceFunctional.printedInvoiceQr`, `{invoiceId}`, RON-413). The
  /// answer holds a signed public code: never cached or logged (P14).
  static String get printedInvoiceQr => '$versionedUrl/einvoice/printed-qr';

  /// The credit memo layout with example data (`GET /adjustment-documents/
  /// credit-memo-template.pdf`, CRD-9). Not a real document.
  static String get creditMemoTemplatePdf =>
      '$versionedUrl/adjustment-documents/credit-memo-template.pdf';

  /// Asks for the signed-in user's account to be deleted (ACC-5).
  static String get accountDeletionRequests =>
      '$versionedUrl/account-deletion-requests';

  /// Support tickets (SUP-1): the list (`?beforeId=`), opening one, and
  /// `/{id}/acknowledge` and `/{id}/resolve`. `/contacts` (platform
  /// administration) is never called.
  static String get supportTickets => '$versionedUrl/support-tickets';

  /// Service notices (SUP-2): the list (`?beforeId=`) and
  /// `/{id}/acknowledge`. Publishing and withdrawing (platform
  /// administration) are never called.
  static String get serviceNotices => '$versionedUrl/service-notices';

  /// The company's taxpayer data export (`POST /taxpayer-export`, SET-17):
  /// `?mode=records` for the records only, none for the archive with PDFs.
  /// An export, not a change: sent without an `Idempotency-Key`.
  static String get taxpayerExport => '$versionedUrl/taxpayer-export';

  /// The general accounting audit trail, paged (`accountingAudit.page`,
  /// RON-364).
  static String get accountingAuditEntries =>
      '$versionedUrl/accounting-audit-entries';
  static String get accountingAuditSearch =>
      '$versionedUrl/accounting-audit-entries/search';

  /// Its CSV, and the record of a print or PDF. Exports, not changes: sent
  /// without an `Idempotency-Key`.
  static String get accountingAuditExport =>
      '$versionedUrl/accounting-audit/export';
  static String get accountingAuditRecordOutput =>
      '$versionedUrl/accounting-audit/record-output';
}
