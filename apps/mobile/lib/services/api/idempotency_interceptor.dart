import 'dart:math';

import 'package:dio/dio.dart';

/// The write register (WSP-3, P08, P09, PRD D15). Every write the app may
/// resend after a lost response is listed here and in
/// `apps/mobile/docs/write-operations.md`, with a replay test in
/// `apps/backend/test/mobile-idempotency.e2e-spec.ts`. Only an operation
/// proven replay-safe there is resent automatically.
enum WriteOperation {
  setupSkipStep('setup.skipStep', replaySafe: true),
  setupFinishOnboarding('setup.finishOnboarding', replaySafe: true),
  setupSaveCompany('setup.saveCompany', replaySafe: true),

  /// SET-9: creates one staff account (`users.create`). Not resent
  /// automatically: a lost answer is shown, and the user saves again with
  /// the same key.
  userCreate('user.create', replaySafe: false),

  /// SET-9: edits or deactivates one staff account (`users.update`). Not
  /// resent automatically.
  userUpdate('user.update', replaySafe: false),

  /// INV-3: re-runs the archive worker for one saved PDF. It never touches the
  /// invoice or its payments. The same key returns the stored answer, so a
  /// resend after a lost answer cannot prepare the PDF twice.
  documentRetry('document.retry', replaySafe: true),

  /// SET-7: creates or edits one customer ({mode, id, ...draft}). Not
  /// resent automatically: a lost answer is shown, and the user saves again
  /// with the same key.
  customerSave('customer.save', replaySafe: false),

  /// SET-8: creates or edits one catalog item ({mode, id, ...draft}). Not
  /// resent automatically: a lost answer is shown, and the user saves again
  /// with the same key.
  catalogSave('catalog.save', replaySafe: false),

  /// SET-4: creates one tax configuration (`POST /setup/save-step`, step
  /// `tax`). Not resent automatically: a lost answer is shown, and the user
  /// saves again with the same key.
  taxCreate('tax.create', replaySafe: false),

  /// SET-4: edits one tax configuration (`PATCH /setup/records/tax/{id}`).
  /// Not resent automatically.
  taxUpdate('tax.update', replaySafe: false),

  /// SET-4: archives or restores one tax configuration
  /// (`PATCH /setup/records/tax/{id}/status`). Not resent automatically.
  taxStatus('tax.status', replaySafe: false),

  /// resent automatically: its replay e2e test has not run.
  branchSave('branch.save', replaySafe: false),

  /// SET-5: saves one branch's series for one document type
  branchSeriesSave('branchSeries.save', replaySafe: false),

  /// SET-3: saves the invoice template (`PUT /sales-invoice-official-receipt/
  /// receipt-template/{companyId}`). Not resent automatically: a lost answer
  /// is shown, and the user saves again with the same key.
  setupSaveTemplate('setup.saveTemplate', replaySafe: false),

  /// SET-6: creates or edits one POS terminal ({mode, id, ...draft}). Not
  /// resent automatically: no test proves that this route replays its stored
  /// answer, so a lost answer is shown and the list reloaded.
  terminalSave('pos-terminal.save', replaySafe: false),

  /// INV-6: creates and posts one cash invoice
  /// (`POST /sales-invoice-official-receipt/invoices`). Never resent
  /// automatically: a lost answer shows "Outcome unknown", and only the
  /// user's Try again sends it again, with the same key and the stored
  /// payload (`operation_record`), which the server posts once.
  ///
  /// INV-14's Save Historical Draft is the same route with
  /// `recordOrigin: "historical"`, sent the same way; the server keeps that
  /// record a draft (no number, payment or post).
  invoiceCreate('invoice.create', replaySafe: false),

  /// INV-8: saves an eligible draft
  /// (`PATCH /sales-invoice-official-receipt/invoices/{id}`), keeping its
  /// record ID. Never resent automatically: a lost answer shows "Outcome
  /// unknown", and only the user's Try again resends, with the same key and
  /// the stored payload (`operation_record`).
  invoiceUpdate('invoice.update', replaySafe: false),

  /// INV-8: posts a saved draft
  /// (`POST /sales-invoice-official-receipt/invoices/{id}/post`). Never
  /// resent automatically; the server posts a record once and returns an
  /// already posted invoice unchanged.
  invoicePost('invoice.post', replaySafe: false),

  /// CRD-2: requests one credit memo for an invoice line
  /// (`POST /invoice-credits`). The `operation_record` UUID is both the
  /// body's `requestId` and the key. Replay-safe: the same key and body
  /// return the same memo and one row exists, and a changed body is refused
  /// (`credit-request.e2e-spec.ts`), so a lost answer is resent once.
  creditMemoRequest('credit.request', replaySafe: true),

  /// RON-406: creates and posts one credit memo in one step
  /// (`POST /invoice-credits/issue`). The `operation_record` UUID is both the
  /// body's `requestId` and the key. Never resent automatically: after a lost
  /// answer the form stays locked and only the user's Try again resends the
  /// same UUID and payload, which the server answers with the same memo
  /// (`credit-issue.e2e-spec.ts`).
  creditMemoIssue('credit.issue', replaySafe: false),

  /// CRD-3: approves one pending credit memo
  /// (`POST /invoice-credits/{id}/approve`, `{id}`), since RON-406 only as
  /// the first half of posting an older one. Replay-safe: the
  /// same key and body return the stored answer and approve once, and a
  /// changed body is a 409 (`credit-approval.e2e-spec.ts`).
  creditMemoApprove('credit.approve', replaySafe: true),

  /// CRD-3: rejects one pending credit memo with a reason, releasing its
  /// reservation (`POST /invoice-credits/{id}/reject`, `{id, reason}`).
  /// Replay-safe, proven as approval is.
  creditMemoReject('credit.reject', replaySafe: true),

  /// CRD-5: requests one refund linked to a posted credit memo
  /// (`POST /invoice-credits/refunds`). The `operation_record` UUID is both
  /// `requestId` and the key. Replay-safe: the same key and body give one
  /// refund, and a changed body is a 409 (`refund-request.e2e-spec.ts`).
  creditRefundRequest('credit.refundRequest', replaySafe: true),

  /// COL-1: records one collection on an issued invoice (`POST /payments`).
  /// The `operation_record` UUID is the key. Replay-safe: the same key and
  /// body give one payment and the same answer, and a changed body is a 409
  /// (`collection-record.e2e-spec.ts`).
  collectionRecord('collection.record', replaySafe: true),

  /// OFF-3: syncs one offline draft (`POST /offline/sync`, the original
  /// `mutationId`, `createdAt`, `offlineReference` and stored payload). The
  /// draft's UUID is the key. Replay-safe: the same operation gives one
  /// server draft and the same answer, also sent twice at once
  /// (`offline-sync-replay.e2e-spec.ts`), so a lost answer is resent once
  /// and an unconfirmed draft is sent again on the next sync.
  offlineSync('offline.sync', replaySafe: true),

  /// RON-339: delivers the offline draft audit trail (created, edited,
  /// printed, removed; `POST /offline/audit-events`). Replay-safe: the server
  /// writes each event ID once, the same key and body give the same answer,
  /// and a changed body under the key is 409
  /// (`offline-draft-audit.e2e-spec.ts`).
  offlineAuditEvents('offline.auditEvents', replaySafe: true),

  /// RON-343 / RON-456: asks the server for one block of official invoice
  /// numbers for this phone (`POST /einvoice/offline-number-reservations`,
  /// `{requestId, deviceId, documentType}`). The `requestId` is also the key.
  /// Replay-safe: the server binds a block to its `requestId`.
  offlineNumberReserve('offline.reserveNumbers', replaySafe: true),

  /// RON-344 / RON-457: syncs one invoice issued on the phone with a reserved
  /// number (`POST /einvoice/offline-issued-invoices`, the `operationId` is
  /// also the key). Replay-safe: the server records an operation once and
  /// answers the same key and facts with `replayed: true`.
  offlineIssuedInvoice('offline.issuedInvoice', replaySafe: true),

  /// OFF-8: records one paper original in the downtime register
  /// (`POST /einvoice/downtime-paper-invoices`). Replay-safe: the same key
  /// and body return the same record and one row exists, and a changed body
  /// with that key is a 409 (`downtime-paper-record.e2e-spec.ts`). Under a
  /// new key the server's facts hash keeps it single too.
  downtimePaperRecord('downtime.paperRecord', replaySafe: true),

  /// CRD-6: approves one pending linked refund with a reason
  /// (`POST /invoice-credits/refunds/{id}/approve`, `{id, notes}`).
  /// Replay-safe: the same key and body return the stored answer, and a
  /// changed body is a 409 (`refund-decision.e2e-spec.ts`).
  creditRefundApprove('credit.refundApprove', replaySafe: true),

  /// CRD-6: rejects one unposted linked refund with a reason, freeing its
  /// memo (`POST /invoice-credits/refunds/{id}/reject`, `{id, reason}`).
  /// Replay-safe, proven as approval is.
  creditRefundReject('credit.refundReject', replaySafe: true),

  /// ACC-6: edits the signed-in user's own profile fields or avatar
  /// (`PATCH /users/{id}`). Not resent automatically: a lost answer is shown,
  /// and the user saves again with the same key.
  accountUpdateProfile('account.updateProfile', replaySafe: false),

  /// ACC-6: saves or removes the signed-in user's own signature
  /// (`POST /users/{id}/esign`). Not resent automatically.
  accountSetSignature('account.setSignature', replaySafe: false),

  /// ACC-6: uploads one avatar or signature image
  /// (`POST /upload/single`). Never resent: every upload gets a new key.
  accountUploadImage('account.uploadImage', replaySafe: false),

  /// CRD-4: posts one approved credit memo (`POST /invoice-credits/{id}/post`).
  /// The `operation_record` UUID is the key. Never resent automatically:
  /// after a lost answer the app re-reads the histories first, and only the
  /// user's Try again resends the same UUID and payload. The server posts a
  /// memo once (`credit-post.e2e-spec.ts`).
  creditMemoPost('credit.post', replaySafe: false),

  /// CRD-6: posts one approved linked refund
  /// (`POST /invoice-credits/refunds/{id}/post`). The `operation_record`
  /// UUID is the key. Never resent automatically: after a lost answer the
  /// app re-reads the refund history first, and only the user's Try again
  /// resends the same UUID and payload. The server posts a refund once
  /// (`refund-decision.e2e-spec.ts`).
  creditRefundPost('credit.refundPost', replaySafe: false),

  /// DLV-2: emails one issued invoice to the buyer (`POST /einvoice/send`,
  /// `{id}`). The `operation_record` UUID is the key. Never resent
  /// automatically (a mail timeout is never resent): after a lost answer
  /// the app offers "Check again", which re-reads the delivery history.
  /// Only the user's Send again resends the same UUID and payload; the
  /// server keeps a sent answer under that key (`buyer-email.e2e-spec.ts`).
  invoiceEmail('invoice.email', replaySafe: false),

  /// ACC-9: saves the applicant's business details
  /// (`PUT /onboarding/application`, `{version, details}`). Never resent
  /// automatically. An applicant has no company, so the server keeps no
  /// receipt for the key; the `version` stops a second save instead (409).
  /// After a lost answer the app re-reads the application first.
  applicantSave('applicant.save', replaySafe: false),

  /// ACC-9: uploads one applicant document
  /// (`POST /onboarding/application/documents`, multipart `file`, `kind`,
  /// `version`). Never resent automatically; guarded by `version` as above.
  applicantUploadDocument('applicant.uploadDocument', replaySafe: false),

  /// ACC-9: removes one applicant document
  /// (`DELETE /onboarding/application/documents/{id}`, `{version}`). Never
  /// resent automatically; guarded by `version` as above.
  applicantRemoveDocument('applicant.removeDocument', replaySafe: false),

  /// ACC-9: submits the application for review
  /// (`POST /onboarding/application/submit`, `{version, consent: true}`).
  /// Never resent automatically: after a lost answer the app re-reads the
  /// application status first, and only the user's Try again resends the
  /// same UUID and payload; guarded by `version` as above.
  applicantSubmit('applicant.submit', replaySafe: false),

  /// SET-13: saves the loose-leaf permit printed in the invoice footer on
  /// one company series (`PATCH /workspace-data/document-series`,
  /// `{id, looseLeafPermitNo, looseLeafPermitIssuedAt,
  /// looseLeafPermitValidUntil}`). Not resent automatically: no replay test
  /// has run for this route; a lost answer is shown, and the next Save tap
  /// sends the same key.
  seriesFooterSave('series.footerSave', replaySafe: false),

  /// SET-14: applies the company's VAT or Non-VAT tax preset
  /// (`POST /setup/initialize-records`, `{module: "tax"}`). It only adds the
  /// missing codes (`ON CONFLICT DO NOTHING`), but it is not resent
  /// automatically: a lost answer is shown, and the next tap sends the same
  /// key. Once the server answered, it is never sent again for that intent;
  /// only the saved codes are re-read.
  taxPreset('tax.preset', replaySafe: false),

  /// SET-16: deletes one tax configuration during onboarding
  /// (`DELETE /setup/records/tax/{id}`). Not resent automatically.
  taxDelete('tax.delete', replaySafe: false),

  /// SUP-1: opens one support ticket (`POST /support-tickets`,
  /// `{subject, body}`). The `operation_record` UUID is the key. Never
  /// resent automatically: after a lost answer the app re-reads the list,
  /// and only the user's Try again resends the same UUID and payload. The
  /// server also returns the open ticket it already has for the same
  /// subject and description instead of a second one.
  supportTicketOpen('support.open', replaySafe: false),

  /// SUP-1: acknowledges another user's open ticket
  /// (`PATCH /support-tickets/{id}/acknowledge`). Never resent
  /// automatically; a re-read that shows it acknowledged settles it.
  supportTicketAcknowledge('support.acknowledge', replaySafe: false),

  /// SUP-1: resolves an open ticket (`PATCH /support-tickets/{id}/resolve`).
  /// Never resent automatically; a re-read that shows it resolved settles
  /// it.
  supportTicketResolve('support.resolve', replaySafe: false),

  /// SUP-2: acknowledges one active service notice
  /// (`POST /service-notices/{id}/acknowledge`). Never resent
  /// automatically; a second acknowledgement returns the first receipt.
  serviceNoticeAcknowledge('notice.acknowledge', replaySafe: false),

  /// SET-18: creates the company's primary series for one invoice type from
  /// Invoice Setup (`POST /workspace-data/document-series`, the web's inline
  /// "Save invoice numbering"). Not resent automatically: no replay test has
  /// run for this route; a lost answer is shown, and the next Save tap sends
  /// the same key.
  seriesCreate('series.create', replaySafe: false),

  /// RON-320: the client workspace writes (`/client-workspaces`): add,
  /// archive or restore, delete, assign and remove staff. Online only, never
  /// resent automatically: no replay test has run for these routes.
  clientCreate('client.create', replaySafe: false),
  clientStatus('client.status', replaySafe: false),
  clientDelete('client.delete', replaySafe: false),
  clientMemberSave('client.memberSave', replaySafe: false),
  clientMemberRemove('client.memberRemove', replaySafe: false),

  /// RON-321: approves an onboarding application or asks for corrections
  /// (`POST /onboarding/review/{userId}/decision`). Online only, never resent
  /// automatically: the application's `version` stops a second decision
  /// (409), and after a lost answer the reviewer refreshes first.
  onboardingDecide('onboarding.decide', replaySafe: false),

  /// RON-322: the platform administration writes (operations report,
  /// incident reports, release log, support contacts, service notices).
  /// Online only, never resent automatically: no replay test has run for
  /// them. Where the server takes a `requestId`, it is the key.
  operationsProbe('operations.probe', replaySafe: false),
  operationsExercise('operations.exercise', replaySafe: false),
  filingPrepare('filing.prepare', replaySafe: false),
  filingReceipt('filing.receipt', replaySafe: false),
  filingPublish('filing.publish', replaySafe: false),
  incidentCreate('incident.create', replaySafe: false),
  incidentProgress('incident.progress', replaySafe: false),
  incidentResolve('incident.resolve', replaySafe: false),
  releaseCreate('release.create', replaySafe: false),
  supportContacts('support.contacts', replaySafe: false),
  noticePublish('notice.publish', replaySafe: false),
  noticeWithdraw('notice.withdraw', replaySafe: false),

  /// RON-366: sends a branch request, or a corrected one, with its documents
  /// (`POST /branch-requests`, multipart). The `operation_record` UUID is the
  /// key. Never resent automatically: the server's receipt is taken before
  /// the parts are read, so it cannot tell a changed body. After a lost
  /// answer the app re-reads the open requests first, and only the user's
  /// Try again resends the same UUID and payload. The server also allows one
  /// open request per branch code and per branch.
  branchRequestSubmit('branchRequest.submit', replaySafe: false),

  /// RON-366: cancels one open branch request
  /// (`POST /branch-requests/{id}/cancel`, `{version}`). The
  /// `operation_record` UUID is the key. Never resent automatically: after a
  /// lost answer the open requests are re-read, and only the user's Try again
  /// resends the same UUID and payload.
  branchRequestCancel('branchRequest.cancel', replaySafe: false),

  /// RON-367: approves a branch request or asks for corrections
  /// (`POST /onboarding/branch-requests/{id}/decision`, with the version that
  /// was read). The `operation_record` UUID is the key. Never resent
  /// automatically: a dedicated reviewer has no company, so the server keeps
  /// no receipt. After a lost answer the request is re-read, and only the
  /// user's Try again resends the same UUID and payload; the server refuses a
  /// version that was already decided.
  branchRequestDecide('branchRequest.decide', replaySafe: false);

  const WriteOperation(this.id, {required this.replaySafe});

  final String id;

  /// Proven by the replay e2e test: the same key and body give the stored
  /// answer, and the write takes effect once.
  final bool replaySafe;
}

/// `RequestOptions.extra` keys.
const idempotencyKeyExtra = 'idempotencyKey';
const writeOperationExtra = 'writeOperation';

final _uuid = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
);
final _random = Random.secure();

/// A new key for one intent: a random UUID v4. A retry of the same intent
/// reuses it; a changed request is a new intent with a new key (P09).
String newIdempotencyKey() {
  final bytes = List<int>.generate(16, (_) => _random.nextInt(256));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
      '${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
}

/// The options a registered write is sent with.
Options writeOptions(WriteOperation operation, String key) => Options(
  extra: {idempotencyKeyExtra: key, writeOperationExtra: operation.id},
);

/// Adds `Idempotency-Key` to a write that carries one in its extras. The
/// backend's IdempotencyInterceptor stores the answer per user, company and
/// key: the same request again gets the stored answer, and a different
/// request with that key gets 409.
class IdempotencyInterceptor extends Interceptor {
  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final key = options.extra[idempotencyKeyExtra];
    final write = !const {'GET', 'HEAD', 'OPTIONS'}.contains(options.method);
    if (write && key is String && _uuid.hasMatch(key)) {
      options.headers['Idempotency-Key'] = key;
    }
    handler.next(options);
  }
}

/// Whether [error] means the request may have reached the server but its
/// answer was lost: the only case where the same intent is resent.
bool responseLost(DioException error) => switch (error.type) {
  DioExceptionType.connectionError ||
  DioExceptionType.receiveTimeout ||
  DioExceptionType.sendTimeout ||
  DioExceptionType.unknown => error.response == null,
  _ => false,
};

/// Whether the API at [baseUrl] passes `Idempotency-Key` on to the backend.
/// The web proxy in front of the production API (`invoices.ph/api`) drops it,
/// so there a resend is only safe where the server has its own duplicate
/// check.
bool forwardsIdempotencyKey(String baseUrl) => !const {
  'invoices.ph',
  'www.invoices.ph',
}.contains(Uri.tryParse(baseUrl)?.host.toLowerCase());

/// Sends a registered write. If its answer is lost and [operation] is
/// replay-safe, sends it once more with the same key; the server then
/// answers with what it stored, so the write still takes effect once (P08).
/// Anything else (a refusal, paused writes, a second loss) reaches the
/// caller.
Future<T> sendWrite<T>(
  WriteOperation operation,
  Future<T> Function(Options options) send, {
  String? key,
}) async {
  final options = writeOptions(operation, key ?? newIdempotencyKey());
  try {
    return await send(options);
  } on DioException catch (error) {
    if (!operation.replaySafe || !responseLost(error)) rethrow;
    return send(options);
  }
}
