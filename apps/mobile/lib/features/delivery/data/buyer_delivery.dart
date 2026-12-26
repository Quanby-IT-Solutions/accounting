import 'dart:collection';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'buyer_delivery.g.dart';

const emailReceivedLabel = 'Email received';
const invoiceViewedLabel = 'Invoice viewed';

/// The channel for a register badge and its delivery history.
enum DeliveryHistoryMode {
  email('email-link', 'Email'),
  link('link', 'Link'),
  qr('qr', 'QR'),
  legacy('link-or-qr', 'Link / QR');

  const DeliveryHistoryMode(this.channel, this.label);
  final String channel;
  final String label;

  /// Recognizes the original register badges, which included their channel.
  static DeliveryHistoryMode ofBadge(String badge) {
    if (badge.startsWith('Link / QR')) return legacy;
    if (badge.startsWith('Link')) return link;
    if (badge.startsWith('QR')) return qr;
    return email;
  }
}

/// The server answered something that is not a delivery history or a send
/// result. Shown as failed, never guessed.
class MalformedDelivery implements Exception {
  const MalformedDelivery();
}

/// Where one buyer email attempt is (`invoice_delivery_events.status`, M13).
/// Each has its own wording, and none says "delivered": SMTP accepted only
/// means the mail server took the message (AC2).
enum DeliveryStatus {
  pending(
    'pending',
    'Pending',
    'Sending started; the outcome is not recorded yet.',
  ),
  smtpAccepted(
    'sent',
    'Email sent',
    'The mail server accepted the email. That is not proof it reached the '
        'buyer’s inbox.',
  ),
  failed('failed', 'Email failed', 'The email was not sent.'),
  unknown(
    'unknown',
    'Unknown',
    'The outcome of this attempt was not recorded.',
  );

  const DeliveryStatus(this.wire, this.label, this.meaning);
  final String wire;
  final String label;
  final String meaning;

  static DeliveryStatus? fromWire(Object? value) {
    for (final status in values) {
      if (status.wire == value) return status;
    }
    return null;
  }
}

/// Why an attempt failed (`errorCategory`), in fixed words.
String? failureReason(String? category) => switch (category) {
  'validation' => 'The buyer’s email address is missing or not valid.',
  'configuration' => 'Email sending is not set up for this company.',
  'preparation' => 'The invoice could not be prepared for email.',
  'render' => 'The invoice PDF could not be made.',
  'transport' => 'The mail server refused the email or could not be reached.',
  'unknown' => 'The reason was not recorded.',
  _ => null,
};

/// One event from `einvoiceFunctional.buyerDeliveryHistory`.
class DeliveryEvent {
  const DeliveryEvent({
    required this.id,
    required this.status,
    required this.occurredAt,
    required this.attemptId,
    required this.recipient,
    required this.errorCategory,
    this.channel = '',
    this.messageId,
    this.message,
  });

  /// `smtp` for an email the server sent itself.
  final String channel;

  /// RON-315: the mail server's message ID and what was sent, when recorded.
  final String? messageId;
  final ({String subject, String body, String attachmentName})? message;

  final int id;
  final DeliveryStatus status;
  final DateTime occurredAt;

  /// The attempt this event belongs to; null when the server could not
  /// attribute it.
  final int? attemptId;
  final String? recipient;
  final String? errorCategory;

  /// The attempt key: events of one attempt share it.
  int get attempt => attemptId ?? id;
}

DeliveryEvent parseDeliveryEvent(Object? json) {
  if (json is! Map) throw const MalformedDelivery();
  final id = json['id'];
  final status = DeliveryStatus.fromWire(json['status']);
  final occurred = json['occurredAt'];
  final at = occurred is String ? DateTime.tryParse(occurred) : null;
  final attempt = json['attemptId'];
  if (id is! int || id <= 0 || status == null || at == null) {
    throw const MalformedDelivery();
  }
  if (attempt != null && (attempt is! int || attempt <= 0)) {
    throw const MalformedDelivery();
  }
  final recipient = json['recipient'];
  final category = json['errorCategory'];
  final channel = json['channel'];
  final messageId = json['messageId'];
  final content = json['emailMessage'];
  return DeliveryEvent(
    channel: channel is String ? channel : '',
    messageId: messageId is String && messageId.isNotEmpty ? messageId : null,
    message:
        content is Map &&
            content['subject'] is String &&
            content['body'] is String &&
            content['attachmentName'] is String
        ? (
            subject: content['subject'] as String,
            body: content['body'] as String,
            attachmentName: content['attachmentName'] as String,
          )
        : null,
    id: id,
    status: status,
    occurredAt: at,
    attemptId: attempt as int?,
    recipient: recipient is String && recipient.trim().isNotEmpty
        ? recipient
        : null,
    errorCategory: category is String ? category : null,
  );
}

/// One attempt, as its latest recorded event says (AC1).
class DeliveryAttempt {
  const DeliveryAttempt(this.latest, this.startedAt);

  final DeliveryEvent latest;
  final DateTime startedAt;

  int get id => latest.attempt;
  DeliveryStatus get status => latest.status;
}

/// Groups events by attempt, newest attempt first; each shows its latest
/// event's status and its first event's time.
List<DeliveryAttempt> attemptsOf(List<DeliveryEvent> events) {
  final byAttempt = <int, List<DeliveryEvent>>{};
  for (final event in events) {
    byAttempt.putIfAbsent(event.attempt, () => []).add(event);
  }
  final attempts = [
    for (final group in byAttempt.values)
      () {
        group.sort((a, b) => a.id.compareTo(b.id));
        return DeliveryAttempt(group.last, group.first.occurredAt);
      }(),
  ]..sort((a, b) => b.id.compareTo(a.id));
  return attempts;
}

/// A buyer clicked an emailed link or opened the invoice. The event carries
/// no token, link or address.
class BuyerAccessEvent {
  const BuyerAccessEvent({
    required this.id,
    required this.channel,
    required this.occurredAt,
    this.emailReceived = false,
    this.format,
    this.firstOpenedAt,
  });

  final int id;

  /// `email-link`, `link`, `qr` or `link-or-qr` (older records).
  final String channel;
  final DateTime occurredAt;
  final bool emailReceived;

  /// `html` (the invoice page) or `pdf`, when recorded.
  final String? format;

  /// The first opening the server recorded for this channel.
  final DateTime? firstOpenedAt;

  String get label => emailReceived ? emailReceivedLabel : invoiceViewedLabel;

  String? get channelLabel => DeliveryHistoryMode.values
      .where((mode) => mode.channel == channel)
      .firstOrNull
      ?.label;

  /// What was opened, when recorded.
  String? get formatLabel => switch (format) {
    'pdf' => 'Invoice PDF',
    'html' => 'Invoice page',
    _ => null,
  };
}

/// A buyer share the server recorded (DLV-5): a `created` event, one per
/// channel (`link` and `qr` share the same [id], the share's ID). The server
/// says whether it can still show it again ([canReveal]) and until when.
/// It carries no token or link.
class BuyerShareEvent {
  const BuyerShareEvent({
    required this.id,
    required this.channel,
    required this.occurredAt,
    this.expiresAt,
    this.canReveal = false,
    this.firstOpenedAt,
    this.tracksOpening = false,
  });

  final int id;
  final String channel;
  final DateTime occurredAt;
  final DateTime? expiresAt;
  final bool canReveal;

  /// When this share was first opened; null when not opened or not known.
  final DateTime? firstOpenedAt;

  /// Whether the server tracks openings of this share: it then sends
  /// `firstOpenedAt`, as null until the buyer opens it.
  final bool tracksOpening;

  /// Whether this share may be shown again at [now] (the web's
  /// `findActiveBuyerShare` test, before asking the server).
  bool revealableAt(DateTime now) =>
      canReveal && expiresAt != null && expiresAt!.isAfter(now);
}

/// The whole delivery history of one invoice, split as the web shows it.
/// As a list it is the email events (what DLV-2 read before DLV-5), so
/// existing readers are unchanged; the buyer's clicks and openings and the
/// recorded shares are beside them.
class BuyerHistory extends UnmodifiableListView<DeliveryEvent> {
  BuyerHistory({
    List<DeliveryEvent> emails = const [],
    this.providerFailures = const [],
    this.accesses = const [],
    this.shares = const [],
  }) : super(emails);

  /// The email events.
  List<DeliveryEvent> get emails => this;

  /// Provider failures are separate from send attempts and their retry state.
  final List<DeliveryEvent> providerFailures;

  /// Newest first.
  final List<BuyerAccessEvent> accesses;

  /// Newest first, as the server lists them.
  final List<BuyerShareEvent> shares;
}

/// The history answer, strictly: an email event with an unknown status, or
/// an opening or share without a valid ID or time, makes it "failed".
BuyerHistory parseBuyerHistory(Object? body) {
  if (body is! List) throw const MalformedDelivery();
  final emails = <DeliveryEvent>[];
  final providerFailures = <DeliveryEvent>[];
  final accesses = <BuyerAccessEvent>[];
  final shares = <BuyerShareEvent>[];
  for (final json in body) {
    if (json is! Map) throw const MalformedDelivery();
    final status = json['status'];
    if (status == 'failed' && json['channel'] == 'provider') {
      providerFailures.add(parseDeliveryEvent(json));
      continue;
    }
    if (status != 'accessed' && status != 'created' && status != 'received') {
      emails.add(parseDeliveryEvent(json));
      continue;
    }
    final id = json['id'];
    final channel = json['channel'];
    final occurred = json['occurredAt'];
    final at = occurred is String ? DateTime.tryParse(occurred) : null;
    if (id is! int || id <= 0 || channel is! String || at == null) {
      throw const MalformedDelivery();
    }
    final first = json['firstOpenedAt'];
    final firstAt = first is String ? DateTime.tryParse(first) : null;
    if (status != 'created') {
      final format = json['format'];
      accesses.add(
        BuyerAccessEvent(
          id: id,
          channel: channel,
          occurredAt: at,
          emailReceived: status == 'received',
          format: format is String ? format : null,
          firstOpenedAt: firstAt,
        ),
      );
    } else {
      final expires = json['expiresAt'];
      shares.add(
        BuyerShareEvent(
          id: id,
          channel: channel,
          occurredAt: at,
          expiresAt: expires is String ? DateTime.tryParse(expires) : null,
          canReveal: json['canReveal'] == true,
          firstOpenedAt: firstAt,
          tracksOpening: json.containsKey('firstOpenedAt'),
        ),
      );
    }
  }
  accesses.sort((a, b) {
    final byTime = b.occurredAt.compareTo(a.occurredAt);
    return byTime != 0 ? byTime : b.id.compareTo(a.id);
  });
  return BuyerHistory(
    emails: emails,
    providerFailures: providerFailures,
    accesses: accesses,
    shares: shares,
  );
}

/// The answer of `sendToBuyer` when the server accepted the request: `sent`
/// (SMTP accepted) or `pending` (the outcome is not recorded yet). A failed
/// attempt is a 4xx.
DeliveryStatus parseSendResult(Object? body) {
  if (body is! Map) throw const MalformedDelivery();
  return switch (body['status']) {
    'sent' => DeliveryStatus.smtpAccepted,
    'pending' => DeliveryStatus.pending,
    'failed' => DeliveryStatus.failed,
    _ => throw const MalformedDelivery(),
  };
}

class BuyerDeliveryRepository {
  BuyerDeliveryRepository(this._dio);

  final Dio _dio;

  /// Fresh every time (`no-store`): an attempt's outcome changes.
  /// Email attempts, buyer openings (DLV-5) and recorded shares.
  Future<BuyerHistory> history(int invoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.buyerDeliveryHistory}/$invoiceId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseBuyerHistory(response.data);
  }

  /// One send, with the `operation_record` UUID as key; never resent here.
  Future<DeliveryStatus> send(Map<String, Object?> payload, String key) async {
    final response = await sendWrite(
      WriteOperation.invoiceEmail,
      (options) => _dio.post<Object?>(
        ApiConstants.buyerEmail,
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parseSendResult(response.data);
  }
}

@riverpod
BuyerDeliveryRepository buyerDeliveryRepository(Ref ref) =>
    BuyerDeliveryRepository(ref.watch(dioProvider));
