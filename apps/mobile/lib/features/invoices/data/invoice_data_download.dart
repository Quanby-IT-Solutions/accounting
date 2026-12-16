import 'dart:convert';
import 'dart:typed_data';

import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';

/// The data files the app can download (INV-15, CRD-7). Each is an existing
/// server export, read online and handed to the share sheet unchanged. The
/// BIR preview exports stay gated (REL-1 gate 1): they are not listed here
/// and the app never asks for them.
enum DataDownloadKind {
  /// The issued invoice as JSON (`GET /invoice-json/{id}`).
  invoiceJson(
    label: 'Download invoice data (JSON)',
    busyLabel: 'Preparing invoice data…',
    prefix: 'invoice',
    post: false,
  ),

  /// The invoice's sales data as JSON (`GET /invoice-json/{id}/sales-data`).
  salesData(
    label: 'Download sales data (JSON)',
    busyLabel: 'Preparing sales data…',
    prefix: 'sales-data',
    post: false,
  ),

  /// The invoice's audit history as JSON (`POST /invoice-audit/{id}`): a
  /// read, sent without an `Idempotency-Key` and never resent.
  auditHistory(
    label: 'Download audit history (JSON)',
    busyLabel: 'Preparing audit history…',
    prefix: 'invoice-audit',
    post: true,
  ),

  /// A posted credit memo as JSON (`GET /invoice-credits/{id}/json`).
  creditMemoJson(
    label: 'Download credit memo data (JSON)',
    busyLabel: 'Preparing credit memo data…',
    prefix: 'credit-memo',
    post: false,
  );

  const DataDownloadKind({
    required this.label,
    required this.busyLabel,
    required this.prefix,
    required this.post,
  });

  /// The action's fixed words.
  final String label;
  final String busyLabel;

  /// The start of the file name the app builds.
  final String prefix;

  /// Sent as `POST` (the audit history), else `GET`.
  final bool post;

  /// The endpoint for record [id].
  String url(int id) => switch (this) {
    invoiceJson => ApiConstants.invoiceJson(id),
    salesData => '${ApiConstants.invoiceJson(id)}/sales-data',
    auditHistory => ApiConstants.invoiceAudit(id),
    creditMemoJson => '${ApiConstants.invoiceCredits}/$id/json',
  };

  /// What the record is called in a message.
  String get subject => this == creditMemoJson ? 'credit memo' : 'invoice';
}

/// How one download ended. Each has one fixed message; no server text, file
/// name or URL is ever shown or logged (P14).
enum DataDownloadOutcome {
  /// Handed to the share sheet.
  shared,

  /// The share sheet was closed without sharing. Not an error.
  dismissed,

  /// The server refused (403/404, audited).
  denied,

  /// The server says the saved data needs review first (409).
  review,

  /// No connection or no answer in time.
  offline,

  /// Access is being checked again after the app came back (WSP-4).
  paused,

  /// The answer was not UTF-8 JSON; it was not shared.
  unsafe,

  /// Anything else.
  failed,

  /// The workspace changed meanwhile: the answer was dropped (P03).
  discarded,
}

/// The fixed message for [outcome] of [kind], or `null` when nothing needs
/// saying.
String? dataDownloadMessage(
  DataDownloadKind kind,
  DataDownloadOutcome outcome,
) {
  final subject = kind.subject;
  return switch (outcome) {
    DataDownloadOutcome.shared ||
    DataDownloadOutcome.dismissed ||
    DataDownloadOutcome.discarded => null,
    DataDownloadOutcome.denied =>
      kind == DataDownloadKind.auditHistory
          ? 'Only a company administrator can download the audit history in '
                'this workspace. No file was made.'
          : 'This $subject’s data isn’t available to your account in this '
                'workspace. No file was made.',
    DataDownloadOutcome.review =>
      'This $subject’s saved data needs review before it can be downloaded. '
          'No file was made.',
    DataDownloadOutcome.offline =>
      'No connection. Check it and try again. No file was made.',
    DataDownloadOutcome.paused =>
      'Access is being checked again. Try again in a moment.',
    DataDownloadOutcome.unsafe =>
      'The download failed a safety check and was not shared.',
    DataDownloadOutcome.failed =>
      'The download couldn’t be prepared. Try again.',
  };
}

/// Web parity (INV-15, the sales invoice page's `canExportJson`): a saved
/// invoice that was issued electronically or on paper and posted, never a
/// draft or a historical record.
bool canDownloadInvoiceData(InvoiceDetail invoice) =>
    invoice.id > 0 &&
    invoice.source != InvoiceSource.historical &&
    const {
      'posted',
      'paid',
      'partially_paid',
      'refunded',
    }.contains(invoice.status) &&
    (invoice.postingStatus == null || invoice.postingStatus == 'posted');

/// The file name the app writes: built from [number] (the invoice or memo
/// number), never taken from a server header. Anything but letters, digits,
/// `_` and `-` becomes `-`, as the server and the web do.
String dataDownloadFileName(DataDownloadKind kind, String number, int id) {
  var safe = number.trim().replaceAll(RegExp(r'[^a-zA-Z0-9_-]'), '-');
  if (safe.length > 100) safe = safe.substring(0, 100);
  if (safe.replaceAll('-', '').isEmpty) safe = '$id';
  return '${kind.prefix}-$safe.json';
}

/// The most a data file may be (a single invoice's JSON is a few KB).
const dataDownloadMaxBytes = 10 * 1024 * 1024;

/// Whether [bytes] are strict UTF-8 holding one JSON object: what every
/// data export is. Anything else is never shared.
bool isJsonObject(Uint8List bytes) {
  if (bytes.isEmpty || bytes.length > dataDownloadMaxBytes) return false;
  try {
    final text = const Utf8Decoder(allowMalformed: false).convert(bytes);
    return jsonDecode(text) is Map;
  } on FormatException {
    return false;
  }
}
