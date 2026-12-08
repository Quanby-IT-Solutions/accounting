/// The Dart mirror of the shared redaction policy (MOB-4, hand-off P14).
///
/// Source of truth: `packages/observability/src/redaction-manifest.json` for
/// the classes, and `packages/observability/src/redaction.ts` for the query
/// parameters and path segments. Dart cannot import either at compile time,
/// so they are copied here; `test/redaction_parity_test.dart` fails if they
/// drift, including on order.
library;

const String kRedactedValue = '[redacted]';

/// Field names per redaction class, spelled as in the manifest. Matching
/// ignores case, `-` and `_` (see `isRedactedKey`).
const Map<String, List<String>> kRedactionClasses = {
  'credential': [
    'password',
    'newPassword',
    'currentPassword',
    'secret',
    'token',
    'apiKey',
    'authorization',
    'cookie',
    'set-cookie',
  ],
  'session': [
    'session_token',
    'sessionToken',
    'buyerToken',
    'buyerLinkToken',
    'x-qlegal-api-key',
  ],
  'document_url': [
    'pdfUrl',
    'signedUrl',
    'downloadUrl',
    'previewUrl',
    'buyerLinkUrl',
  ],
  'tax_identity': ['tin', 'tinBranchCode', 'buyerTin', 'sellerTin'],
  'contact': ['email', 'phone', 'mobile', 'address'],
};

/// Query parameters whose values are credentials or personal data.
const List<String> kRedactedQueryParams = [
  'token',
  'code',
  'secret',
  'password',
  'access_token',
  'refresh_token',
  'id_token',
  'state',
  'signature',
  'x-amz-signature',
  'x-amz-credential',
  'tin',
  'email',
];

/// Path segments whose next segment is a credential (reset-password tokens,
/// buyer links).
const List<String> kRedactedPathSegments = [
  'reset-password',
  'buyer-invoice',
  'buyer',
];
