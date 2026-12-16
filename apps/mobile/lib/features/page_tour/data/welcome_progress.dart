import 'dart:convert';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The two screens after a finished setup, in order.
enum WelcomeStage { congratulations, terms }

/// What this phone remembers about a user's welcome and page tour (RON-370),
/// the web's `welcome-progress.ts`. Nothing here grants access.
class WelcomeProgress {
  const WelcomeProgress({
    this.stage,
    this.companyId,
    this.terms,
    this.tourSeen = false,
  });

  factory WelcomeProgress.fromJson(Map<String, Object?> json) {
    final terms = json['terms'];
    return WelcomeProgress(
      stage: WelcomeStage.values.asNameMap()[json['stage']],
      companyId: json['companyId'] as String?,
      terms: terms is Map ? terms.cast<String, Object?>() : null,
      tourSeen: json['tourSeen'] == true,
    );
  }

  /// Waiting to be shown, for the company whose setup was just finished.
  final WelcomeStage? stage;
  final String? companyId;

  /// `version`, `companyId` and `agreedAt` of the terms last agreed to.
  final Map<String, Object?>? terms;
  final bool tourSeen;

  /// The stage to show now in [company], if any.
  WelcomeStage? stageFor(String company) =>
      companyId == null || companyId == company ? stage : null;

  Map<String, Object?> toJson() => {
    'stage': ?stage?.name,
    'companyId': ?companyId,
    'terms': ?terms,
    if (tourSeen) 'tourSeen': true,
  };
}

/// Where [WelcomeProgress] is kept: a preference of this phone, by server and
/// user, like the remembered branch (`BranchPreferenceStore`). It holds flags
/// and a company ID only. It is not in the workspace cache (WSP-2), because
/// sign-out empties that and the user would get the tour again.
///
/// Listeners hear of every change.
class WelcomeProgressStore extends ChangeNotifier {
  WelcomeProgressStore(SharedPreferences prefs)
    : _get = prefs.getString,
      _set = prefs.setString;

  /// Kept for this run only: used where no device storage is provided.
  WelcomeProgressStore.memory() : this._map(<String, String>{});

  WelcomeProgressStore._map(Map<String, String> values)
    : _get = ((key) => values[key]),
      _set = ((key, value) async {
        values[key] = value;
        return true;
      });

  final String? Function(String key) _get;
  final Future<bool> Function(String key, String value) _set;

  static String keyFor(String userId) =>
      'workspace.welcome.v1|${ApiConstants.baseUrl}|$userId';

  WelcomeProgress read(String userId) {
    try {
      final stored = jsonDecode(_get(keyFor(userId)) ?? 'null');
      return stored is Map
          ? WelcomeProgress.fromJson(stored.cast<String, Object?>())
          : const WelcomeProgress();
    } catch (_) {
      return const WelcomeProgress();
    }
  }

  void _write(String userId, WelcomeProgress progress) {
    _set(keyFor(userId), jsonEncode(progress.toJson())).ignore();
    notifyListeners();
  }

  /// Setup was finished in [companyId]: the welcome comes next.
  void queue(String userId, String companyId) {
    final now = read(userId);
    _write(
      userId,
      WelcomeProgress(
        stage: WelcomeStage.congratulations,
        companyId: companyId,
        terms: now.terms,
        tourSeen: now.tourSeen,
      ),
    );
  }

  /// The congratulations were read; the terms wait until agreed to.
  void showTerms(String userId) {
    final now = read(userId);
    _write(
      userId,
      WelcomeProgress(
        stage: WelcomeStage.terms,
        companyId: now.companyId,
        terms: now.terms,
        tourSeen: now.tourSeen,
      ),
    );
  }

  void agree(
    String userId, {
    required String version,
    required String companyId,
  }) {
    final now = read(userId);
    _write(
      userId,
      WelcomeProgress(
        companyId: now.companyId,
        terms: {
          'version': version,
          'companyId': companyId,
          'agreedAt': DateTime.now().toUtc().toIso8601String(),
        },
        tourSeen: now.tourSeen,
      ),
    );
  }

  void tourSeen(String userId) {
    final now = read(userId);
    _write(
      userId,
      WelcomeProgress(
        stage: now.stage,
        companyId: now.companyId,
        terms: now.terms,
        tourSeen: true,
      ),
    );
  }
}

final welcomeProgressStoreProvider = Provider<WelcomeProgressStore>((ref) {
  WelcomeProgressStore store;
  try {
    store = WelcomeProgressStore(ref.watch(sharedPreferencesProvider));
  } catch (_) {
    // No device storage in this scope (unit tests): remember for this run.
    store = WelcomeProgressStore.memory();
  }
  return store;
});

/// Call once the server has taken "finish onboarding".
void queueWelcome(WidgetRef ref) {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  ref
      .read(welcomeProgressStoreProvider)
      .queue(workspace.userId, workspace.companyId);
}

/// Whether the tour may open by itself. Off under a test binding, which
/// drives the screens itself (the web checks `navigator.webdriver`).
final pageTourAutoStartProvider = Provider<bool>(
  (ref) => WidgetsBinding.instance is WidgetsFlutterBinding,
);

const _newAccount = Duration(days: 30);
const _tourStartPages = {'/dashboard', '/invoices'};

/// The tour opens by itself once, for a new account that lands on one of the
/// first pages.
bool shouldStartTour({
  required WelcomeProgress progress,
  required String location,
  required DateTime? accountCreatedAt,
  DateTime? now,
}) =>
    !progress.tourSeen &&
    _tourStartPages.contains(location) &&
    accountCreatedAt != null &&
    (now ?? DateTime.now()).difference(accountCreatedAt) < _newAccount;
