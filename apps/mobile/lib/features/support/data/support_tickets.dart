import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// Support tickets (SUP-1): the web's Support page
/// (`apps/web/features/support/components/support-tickets.tsx`) over the
/// same server routes (`apps/backend/src/modules/v1/support/`). Editing the
/// support contacts is platform administration (RON-322).

/// A ticket id as the server writes it: a positive bigint, as a string.
final _ticketId = RegExp(r'^[1-9]\d{0,18}$');

/// The most a subject and a description may hold (the server's limits).
const supportSubjectMax = 160;
const supportBodyMax = 4000;

/// One support ticket, as the server lists it.
class SupportTicket {
  const SupportTicket({
    required this.id,
    required this.subject,
    required this.body,
    required this.status,
    required this.createdAt,
    required this.firstResponseAt,
    required this.openedByCurrentUser,
  });

  final String id;
  final String subject;
  final String body;

  /// `open` or `resolved`; any other word is shown as the server wrote it.
  final String status;
  final DateTime createdAt;

  /// When an administrator acknowledged it, if one did.
  final DateTime? firstResponseAt;
  final bool openedByCurrentUser;

  bool get open => status == 'open';
}

/// The support contacts (only a platform administrator edits them).
class SupportContacts {
  const SupportContacts({
    required this.channels,
    required this.hours,
    required this.escalation,
  });

  final String channels;
  final String hours;
  final String escalation;

  bool get isEmpty =>
      channels.trim().isEmpty &&
      hours.trim().isEmpty &&
      escalation.trim().isEmpty;
}

/// One page of tickets and what the server says this account may do.
class SupportPage {
  const SupportPage({
    required this.tickets,
    required this.nextCursor,
    required this.contacts,
    required this.canSubmit,
    required this.canResolve,
    this.canEditContacts = false,
  });

  final List<SupportTicket> tickets;

  /// The `beforeId` of the next (older) page, or null on the last one.
  final String? nextCursor;
  final SupportContacts contacts;

  /// The server's rule: not a viewer, and company write authority.
  final bool canSubmit;

  /// The server's rule: not a viewer, and a company administrator. Such an
  /// account sees the whole company's tickets; others see their own.
  final bool canResolve;

  /// The server's rule: a platform administrator (RON-322).
  final bool canEditContacts;
}

String _string(Object? value) {
  if (value is String) return value;
  throw const FormatException('Expected a string');
}

DateTime _instant(Object? value) {
  final parsed = DateTime.tryParse(_string(value));
  if (parsed == null) throw const FormatException('Expected an instant');
  return parsed;
}

String _id(Object? value) {
  final id = _string(value);
  if (!_ticketId.hasMatch(id)) throw const FormatException('Bad ticket id');
  return id;
}

/// The server's list answer, checked field by field; anything else throws.
SupportPage parseSupportPage(Object? json) {
  if (json is! Map) throw const FormatException('Expected an object');
  final rows = json['tickets'];
  final contacts = json['contacts'];
  if (rows is! List || contacts is! Map) {
    throw const FormatException('Expected tickets and contacts');
  }
  final cursor = json['nextCursor'];
  return SupportPage(
    tickets: [
      for (final row in rows)
        if (row is Map)
          SupportTicket(
            id: _id(row['id']),
            subject: _string(row['subject']),
            body: _string(row['body']),
            status: _string(row['status']),
            createdAt: _instant(row['createdAt']),
            firstResponseAt: row['firstResponseAt'] == null
                ? null
                : _instant(row['firstResponseAt']),
            openedByCurrentUser: row['openedByCurrentUser'] == true,
          )
        else
          throw const FormatException('Expected a ticket'),
    ],
    nextCursor: cursor == null ? null : _id(cursor),
    contacts: SupportContacts(
      channels: contacts['channels'] is String
          ? contacts['channels'] as String
          : '',
      hours: contacts['hours'] is String ? contacts['hours'] as String : '',
      escalation: contacts['escalation'] is String
          ? contacts['escalation'] as String
          : '',
    ),
    canSubmit: json['canSubmit'] == true,
    canResolve: json['canResolve'] == true,
    canEditContacts: json['canEditContacts'] == true,
  );
}

/// Why the subject or description can't be sent (checked before anything
/// is saved or sent), or null.
String? supportTicketProblem(String subject, String body) {
  final s = subject.trim();
  final b = body.trim();
  if (s.isEmpty || b.isEmpty) return 'Enter a subject and a description.';
  if (s.length > supportSubjectMax) {
    return 'The subject can be at most $supportSubjectMax characters.';
  }
  if (b.length > supportBodyMax) {
    return 'The description can be at most $supportBodyMax characters.';
  }
  return null;
}

/// How a support or service notice write ended. Each has one fixed message;
/// no server text is ever shown (P14).
enum SupportWriteOutcome {
  /// The server answered and the change took effect.
  done,

  /// The server refused the fields (400).
  invalid,

  /// The server refused this account (403).
  denied,

  /// The ticket or notice is not there, or no longer open (404).
  gone,

  /// Access is being checked again after the app came back (WSP-4).
  paused,

  /// No connection at all: the request never left the phone.
  offline,

  /// The answer was lost: the change may or may not have taken effect.
  unknown,

  /// Kept on the phone to send when the connection returns.
  queued,

  /// Anything else.
  failed,
}

/// [error] as a [SupportWriteOutcome], by status and type only.
SupportWriteOutcome supportWriteOutcomeFor(Object error) {
  if (error is! DioException) return SupportWriteOutcome.failed;
  if (error.error is QueuedOffline) return SupportWriteOutcome.queued;
  if (error.error is WritesPaused) return SupportWriteOutcome.paused;
  switch (error.type) {
    // Never connected: nothing reached the server.
    case DioExceptionType.connectionTimeout:
      return SupportWriteOutcome.offline;
    // As `responseLost`: the request may have reached the server.
    case DioExceptionType.connectionError:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.unknown:
      return error.response == null
          ? SupportWriteOutcome.unknown
          : SupportWriteOutcome.failed;
    case DioExceptionType.badResponse:
      return switch (error.response?.statusCode) {
        400 => SupportWriteOutcome.invalid,
        403 => SupportWriteOutcome.denied,
        404 => SupportWriteOutcome.gone,
        _ => SupportWriteOutcome.failed,
      };
    case DioExceptionType.cancel:
    case DioExceptionType.badCertificate:
      return SupportWriteOutcome.failed;
  }
}

class SupportTicketsRepository {
  SupportTicketsRepository(this._dio);

  final Dio _dio;

  static String get _path => ApiConstants.supportTickets;

  /// One page, newest first: the latest, or the one before [beforeId].
  /// Fresh from the server, never cached.
  Future<SupportPage> list({String? beforeId}) async {
    final response = await _dio.get<Object?>(
      _path,
      queryParameters: {'beforeId': ?beforeId},
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseSupportPage(response.data);
  }

  /// Opens a ticket (`POST /support-tickets`, `{subject, body}`) under [key],
  /// the `operation_record` UUID. Not replay-safe: never resent here.
  Future<String> open({
    required String subject,
    required String body,
    required String key,
  }) async {
    final response = await sendWrite(
      WriteOperation.supportTicketOpen,
      (options) => _dio.post<Object?>(
        _path,
        data: {'subject': subject, 'body': body},
        options: options,
      ),
      key: key,
    );
    final data = response.data;
    return data is Map ? _id(data['id']) : throw const FormatException('id');
  }

  /// Acknowledges another user's open ticket
  /// (`PATCH /support-tickets/{id}/acknowledge`).
  Future<void> acknowledge(String id, {required String key}) => sendWrite(
    WriteOperation.supportTicketAcknowledge,
    (options) =>
        _dio.patch<Object?>('$_path/${_id(id)}/acknowledge', options: options),
    key: key,
  );

  /// Resolves an open ticket (`PATCH /support-tickets/{id}/resolve`).
  Future<void> resolve(String id, {required String key}) => sendWrite(
    WriteOperation.supportTicketResolve,
    (options) =>
        _dio.patch<Object?>('$_path/${_id(id)}/resolve', options: options),
    key: key,
  );
}

final supportTicketsRepositoryProvider = Provider<SupportTicketsRepository>(
  (ref) => SupportTicketsRepository(ref.watch(dioProvider)),
);
