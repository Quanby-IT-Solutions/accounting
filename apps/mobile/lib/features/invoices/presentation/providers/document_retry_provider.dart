import 'dart:async';

import 'package:dio/dio.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'document_retry_provider.g.dart';

/// What the screen tells the user about the last retry of one version. Fixed
/// strings only: the server's own words are never shown (P14).
enum RetryNotice {
  requested('Retry requested. The record is saved; its PDF is being prepared.'),
  stillPending(
    'The retry has not finished yet. The server keeps trying on its own; '
    'pull down to check again.',
  ),
  denied('You do not have permission to retry this PDF.'),
  gone('This PDF version is no longer available.'),
  inProgress('A retry is already running. Checking its status.'),
  unconfirmed(
    'We could not confirm the retry. Check the status below, then try again.',
  ),
  reconnecting('Reconnecting. Try again in a moment.'),
  failed('The retry did not complete. Try again.'),
  alreadyChanged('This PDF has changed since. Showing its current status.');

  const RetryNotice(this.message);
  final String message;
}

/// One invoice's retries in progress (INV-3, RF-4).
class DocumentRetryState {
  const DocumentRetryState({
    this.busy = const {},
    this.requested = const {},
    this.notices = const {},
  });

  /// Versions with a retry request in flight: their button is disabled.
  final Set<String> busy;

  /// Versions the server accepted a retry for. They show as "being prepared"
  /// until the server says ready or the follow-up reads give up, because the
  /// archive keeps the earlier failure code until the PDF is ready.
  final Set<String> requested;

  final Map<String, RetryNotice> notices;

  DocumentRetryState copyWith({
    Set<String>? busy,
    Set<String>? requested,
    Map<String, RetryNotice>? notices,
  }) => DocumentRetryState(
    busy: busy ?? this.busy,
    requested: requested ?? this.requested,
    notices: notices ?? this.notices,
  );
}

/// The pauses between the read-only checks that follow an accepted retry.
/// They only read the version list; no check ever sends another retry.
@riverpod
List<Duration> documentRetryFollowUps(Ref ref) => const [
  Duration(seconds: 3),
  Duration(seconds: 6),
  Duration(seconds: 12),
];

/// Retry of a failed saved PDF (INV-3, `invoice.document.retry`).
///
/// - One request per tap; the button stays disabled until the answer arrives.
/// - After an answer that was lost, the next tap first refreshes the version
///   list and sends a retry only if the version is still failed (P08).
/// - A workspace switch rebuilds this from nothing (P03).
@riverpod
class DocumentRetry extends _$DocumentRetry {
  /// Versions whose last attempt ended without an answer.
  final _unconfirmed = <String>{};

  @override
  DocumentRetryState build(int invoiceId) {
    ref.watch(currentWorkspaceProvider);
    return const DocumentRetryState();
  }

  void _set({
    Set<String>? busy,
    Set<String>? requested,
    Map<String, RetryNotice>? notices,
  }) {
    if (!ref.mounted) return;
    state = state.copyWith(busy: busy, requested: requested, notices: notices);
  }

  void _notice(String id, RetryNotice? notice) {
    if (!ref.mounted) return;
    final notices = {...state.notices}..remove(id);
    if (notice != null) notices[id] = notice;
    _set(notices: notices);
  }

  Future<List<SavedDocument>?> _refresh() async {
    try {
      return await ref.refresh(invoiceDocumentsProvider(invoiceId).future);
    } catch (_) {
      return null;
    }
  }

  Future<void> retry(String documentId) async {
    if (state.busy.contains(documentId)) return;
    _set(busy: {...state.busy, documentId});
    _notice(documentId, null);
    try {
      if (_unconfirmed.contains(documentId)) {
        // The answer to the last attempt was lost: look first (P08).
        final versions = await _refresh();
        if (!ref.mounted) return;
        if (versions == null) {
          _notice(documentId, RetryNotice.unconfirmed);
          return;
        }
        _unconfirmed.remove(documentId);
        final current = versions.where((v) => v.id == documentId).firstOrNull;
        if (current == null) {
          _notice(documentId, RetryNotice.gone);
          return;
        }
        if (current.status != DocumentStatus.failed) {
          _notice(documentId, RetryNotice.alreadyChanged);
          return;
        }
      }
      final result = await ref
          .read(invoiceDocumentsRepositoryProvider)
          .retry(documentId);
      if (!ref.mounted) return;
      _unconfirmed.remove(documentId);
      _set(requested: {...state.requested, documentId});
      _notice(documentId, RetryNotice.requested);
      await _refresh();
      if (result == DocumentRetryResult.pending) {
        unawaited(_followUp(documentId));
      } else {
        _clearRequested(documentId);
      }
    } on DioException catch (error) {
      await _failed(documentId, error);
    } on MalformedDocument {
      _unconfirmed.add(documentId);
      _notice(documentId, RetryNotice.unconfirmed);
      await _refresh();
    } finally {
      if (ref.mounted) _set(busy: {...state.busy}..remove(documentId));
    }
  }

  Future<void> _failed(String id, DioException error) async {
    final status = error.response?.statusCode;
    if (error.error is StaleContextResponse) return;
    if (error.error is WritesPaused) {
      _notice(id, RetryNotice.reconnecting);
      return;
    }
    if (status == 403) {
      _notice(id, RetryNotice.denied);
      ref.invalidate(accessProvider);
      return;
    }
    if (status == 404) {
      _notice(id, RetryNotice.gone);
      await _refresh();
      return;
    }
    if (status == 409) {
      _notice(id, RetryNotice.inProgress);
      await _refresh();
      return;
    }
    // No answer, or a gateway that gave up: the retry may have run.
    if (status == null || status == 502 || status == 503 || status == 504) {
      _unconfirmed.add(id);
      _notice(id, RetryNotice.unconfirmed);
    } else {
      _notice(id, RetryNotice.failed);
    }
    await _refresh();
  }

  void _clearRequested(String id) {
    if (ref.mounted) _set(requested: {...state.requested}..remove(id));
  }

  /// Reads only, a few times: the worker may finish after the request did.
  Future<void> _followUp(String id) async {
    for (final pause in ref.read(documentRetryFollowUpsProvider)) {
      await Future<void>.delayed(pause);
      if (!ref.mounted) return;
      final versions = await _refresh();
      if (!ref.mounted) return;
      final current = versions?.where((v) => v.id == id).firstOrNull;
      if (current != null && current.status == DocumentStatus.ready) {
        _clearRequested(id);
        _notice(id, null);
        return;
      }
    }
    if (!ref.mounted) return;
    _clearRequested(id);
    _notice(id, RetryNotice.stillPending);
  }
}
