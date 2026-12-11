import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'buyer_delivery.g.dart';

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
    'SMTP accepted',
    'The mail server accepted the email. That is not proof it reached the '
        'buyer’s inbox.',
  ),
  failed('failed', 'Failed', 'The email was not sent.'),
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
  });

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
  return DeliveryEvent(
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
  Future<List<DeliveryEvent>> history(int invoiceId) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.buyerDeliveryHistory}/$invoiceId',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    final body = response.data;
    if (body is! List) throw const MalformedDelivery();
    return body.map(parseDeliveryEvent).toList();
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
