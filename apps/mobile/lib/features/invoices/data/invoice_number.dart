/// RON-418: how an invoice's number and status are shown, as the web does
/// (`invoiceNumber`, `invoiceReference`, `displayInvoiceStatus`). Posting
/// gives the number, so a draft has none.
library;

const noNumberYet = 'No number yet';

/// The web's words for a historical record whose own number is not known.
const historicalNumberMissing = 'Official number not supplied';
const historicalReferenceMissing = 'Source reference not supplied';

final _draftPlaceholder = RegExp(r'^draft(?:$|[-\s])', caseSensitive: false);

/// [value] when it is a real number; never the server's "Draft" label or a
/// `DRAFT-…` placeholder.
String? usableInvoiceNumber(Object? value) {
  if (value is! String) return null;
  final text = value.trim();
  return text.isEmpty || _draftPlaceholder.hasMatch(text) ? null : text;
}

/// The number [json] shows. Paper and historical records keep their own.
String shownInvoiceNumber(
  Map json, {
  required bool historical,
  required bool paper,
}) {
  if (json['status'] == 'draft' && !historical && !paper) return noNumberYet;
  for (final key in [
    if (historical) 'originalInvoiceNo',
    'invoiceNo',
    'primaryDocumentNo',
    'receiptNo',
    if (paper) 'manualSerial',
  ]) {
    if (usableInvoiceNumber(json[key]) case final number?) return number;
  }
  if (!historical) return json['status'] == 'draft' ? noNumberYet : '—';
  return json['evidenceType'] == 'client_ledger_extract'
      ? historicalReferenceMissing
      : historicalNumberMissing;
}

/// Names one invoice in titles, messages and screen-reader labels, also
/// while it has no number.
String invoiceReference({required int id, required String number}) =>
    number == noNumberYet ? 'draft $id' : number;

/// The number line of a list row: two drafts can be told apart.
String invoiceNumberLine({required int id, required String number}) =>
    number == noNumberYet ? '$noNumberYet · Draft $id' : number;

/// An invoice's status. Every issued invoice is Posted: its payment is not
/// a separate status, and is shown with the payment details.
String invoiceStatusLabel(String status) => switch (status) {
  'draft' => 'Draft',
  'posted' || 'paid' || 'partially_paid' => 'Posted',
  'voided' => 'Voided',
  'refunded' => 'Refunded',
  'cancelled' => 'Cancelled',
  _ => status,
};
