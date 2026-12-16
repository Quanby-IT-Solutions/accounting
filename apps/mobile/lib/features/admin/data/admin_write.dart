/// The writes of the admin screens (RON-320, RON-321, RON-322). They are
/// online only: none is in `queueableWrites`, none is resent on its own, and
/// an unknown answer keeps the intent's key so the same request sent again
/// reaches the server as the same request (P08, P09).
library;

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// How one admin write ended.
enum AdminWriteOutcome {
  done,

  /// 400: the server refused the fields.
  invalid,

  /// 403.
  denied,

  /// 404.
  gone,

  /// 409: what the server holds moved, or does not allow this.
  conflict,

  /// Access is being checked again after the app came back (WSP-4).
  paused,

  /// No connection: nothing left the phone.
  offline,

  /// The answer was lost: it may or may not have taken effect.
  unknown,

  failed,
}

/// [error] as an outcome, by status and type only, never message text.
AdminWriteOutcome adminWriteOutcomeFor(Object error) {
  if (error is! DioException) return AdminWriteOutcome.unknown;
  if (error.error is WritesPaused) return AdminWriteOutcome.paused;
  switch (error.type) {
    case DioExceptionType.connectionTimeout:
      return AdminWriteOutcome.offline;
    case DioExceptionType.connectionError:
    case DioExceptionType.sendTimeout:
    case DioExceptionType.receiveTimeout:
    case DioExceptionType.unknown:
      return AdminWriteOutcome.unknown;
    case DioExceptionType.cancel:
    case DioExceptionType.badCertificate:
      return AdminWriteOutcome.failed;
    case DioExceptionType.badResponse:
      final status = error.response?.statusCode ?? 0;
      return switch (status) {
        400 => AdminWriteOutcome.invalid,
        403 => AdminWriteOutcome.denied,
        404 => AdminWriteOutcome.gone,
        409 => AdminWriteOutcome.conflict,
        408 => AdminWriteOutcome.unknown,
        >= 500 => AdminWriteOutcome.unknown,
        _ => AdminWriteOutcome.failed,
      };
  }
}

/// The fixed sentence for a write that did not succeed (never server text).
/// A screen may give its own words for a refusal ([invalid], [conflict]).
String adminFailureMessage(
  AdminWriteOutcome outcome, {
  String? invalid,
  String? conflict,
}) => switch (outcome) {
  AdminWriteOutcome.invalid => invalid ?? 'Check the details and try again.',
  AdminWriteOutcome.denied => 'Your account can’t do this.',
  AdminWriteOutcome.gone => 'This record is no longer there. Refresh the list.',
  AdminWriteOutcome.conflict =>
    conflict ?? 'This changed since it was loaded. Refresh and try again.',
  AdminWriteOutcome.paused =>
    'Access is being checked again. Try again in a moment.',
  AdminWriteOutcome.offline =>
    'No connection. Check it and try again. Nothing was sent.',
  AdminWriteOutcome.unknown =>
    'No answer from the server: this may or may not have been saved. Check '
        'the list before trying again.',
  AdminWriteOutcome.done ||
  AdminWriteOutcome.failed => 'This couldn’t be saved. Try again.',
};

/// The keys of the write intents whose answer is not known yet, one screen's
/// worth. The same operation and payload keep their key (P09).
class AdminWrites {
  final _keys = <String, String>{};

  Future<AdminWriteOutcome> send(
    WriteOperation operation,
    Object payload,
    Future<void> Function(Options options) request,
  ) async {
    final intent = '${operation.id} ${jsonEncode(payload)}';
    final key = _keys[intent] ??= newIdempotencyKey();
    var outcome = AdminWriteOutcome.done;
    try {
      await sendWrite(operation, request, key: key);
    } catch (error) {
      outcome = adminWriteOutcomeFor(error);
    }
    if (outcome != AdminWriteOutcome.unknown) _keys.remove(intent);
    return outcome;
  }
}
