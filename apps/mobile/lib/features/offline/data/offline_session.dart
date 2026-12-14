/// The last session, workspace and access the server confirmed, so the app can
/// open with no network (owner decision, 2026-12-14: same as web). Kept in the
/// Keychain/Keystore without the session token, for one API and user, until
/// the session expires or 24 hours pass. Used only when the server gave no
/// answer; a 401, 403 or empty session never reads it.
library;

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

/// No usable answer: no connection, a timeout or a server failure.
bool noServerAnswer(DioException error) {
  final status = error.response?.statusCode;
  if (status != null) return status >= 500;
  return const {
    DioExceptionType.connectionError,
    DioExceptionType.connectionTimeout,
    DioExceptionType.sendTimeout,
    DioExceptionType.receiveTimeout,
  }.contains(error.type);
}

class KeptSession {
  const KeptSession({required this.session, this.workspace, this.facts});

  final SessionModel session;
  final Workspace? workspace;
  final AccessFacts? facts;
}

class OfflineSessionStore {
  OfflineSessionStore(this._storage, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now;

  /// Null keeps nothing (see [offlineStorageProvider]).
  final SecureStorageService? _storage;
  final DateTime Function() _clock;

  static const key = 'offline_session.v1';
  static const lease = Duration(hours: 24);

  /// What the app shows now came from the phone, not the server.
  bool usingKept = false;

  Future<void> save({
    required SessionModel session,
    required Workspace workspace,
    required AccessFacts facts,
  }) async {
    try {
      final now = _clock().toUtc();
      var until = now.add(lease);
      final expires = session.session.expiresAt?.toUtc();
      if (expires != null && expires.isBefore(until)) until = expires;
      await _storage?.writeValue(
        key,
        jsonEncode({
          'env': ApiConstants.baseUrl,
          'until': until.toIso8601String(),
          'session': session
              .copyWith(session: session.session.copyWith(token: ''))
              .toJson(),
          'workspace': {
            'userId': workspace.userId,
            'companyId': workspace.companyId,
            'companyName': workspace.companyName,
            'branchId': workspace.branchId,
            'branchName': workspace.branchName,
            'canSwitchCompany': workspace.canSwitchCompany,
            'canSwitchBranch': workspace.canSwitchBranch,
          },
          'facts': {
            'allowedRoutes': facts.allowedRoutes.toList(),
            'isReadOnlyWorkspace': facts.isReadOnlyWorkspace,
            'isFirmAdmin': facts.isFirmAdmin,
            'isAdmin': facts.isAdmin,
            'workspaceRole': facts.workspaceRole,
            'isClientWorkspace': facts.isClientWorkspace,
            'concreteBranch': facts.concreteBranch,
          },
        }),
      );
    } catch (_) {
      // No secure storage: the app just won't open offline.
    }
  }

  /// The kept session of this API, still in its lease, or null. With [userId]
  /// it must be that user's.
  Future<KeptSession?> read({String? userId}) async {
    try {
      final storage = _storage;
      if (storage == null) return null;
      final text = await storage.readValue(key);
      if (text == null) return null;
      final map = jsonDecode(text) as Map<String, dynamic>;
      if (map['env'] != ApiConstants.baseUrl) return null;
      if (!DateTime.parse(map['until'] as String).isAfter(_clock().toUtc())) {
        await clear();
        return null;
      }
      final session = SessionModel.fromJson(
        map['session'] as Map<String, dynamic>,
      );
      if (userId != null && session.user.id != userId) return null;
      final w = map['workspace'] as Map<String, dynamic>;
      final f = map['facts'] as Map<String, dynamic>;
      if (w['userId'] != session.user.id) return null;
      return KeptSession(
        session: session,
        workspace: Workspace(
          userId: w['userId'] as String,
          companyId: w['companyId'] as String,
          companyName: w['companyName'] as String,
          branchId: w['branchId'] as int?,
          branchName: w['branchName'] as String,
          canSwitchCompany: w['canSwitchCompany'] as bool,
          canSwitchBranch: w['canSwitchBranch'] as bool,
          generation: 0,
        ),
        facts: AccessFacts(
          allowedRoutes: (f['allowedRoutes'] as List).cast<String>().toSet(),
          isReadOnlyWorkspace: f['isReadOnlyWorkspace'] as bool,
          isFirmAdmin: f['isFirmAdmin'] as bool,
          isAdmin: f['isAdmin'] as bool,
          workspaceRole: f['workspaceRole'] as String?,
          isClientWorkspace: f['isClientWorkspace'] as bool,
          hasWorkspace: true,
          concreteBranch: f['concreteBranch'] as bool,
        ),
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> clear() async {
    usingKept = false;
    try {
      await _storage?.deleteValue(key);
    } catch (_) {
      // Nothing was kept.
    }
  }
}

/// Where offline work is kept. main.dart provides the Keychain/Keystore; null
/// (unit tests, which have no plugin) keeps nothing.
final offlineStorageProvider = Provider<SecureStorageService?>((ref) => null);

final offlineSessionStoreProvider = Provider<OfflineSessionStore>(
  (ref) => OfflineSessionStore(ref.watch(offlineStorageProvider)),
);
