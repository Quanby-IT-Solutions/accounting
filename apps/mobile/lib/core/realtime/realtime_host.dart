/// Keeps the screens up to date while other people work (RON-336), as the
/// web's `realtime-provider.tsx` does with the backend's `/realtime` gateway.
///
/// One connection per ready workspace, only while the app is in the
/// foreground. It is closed on a switch, a sign-out and in the background,
/// and only events naming the workspace's own company are acted on (P03).
/// Bursts are coalesced, and nothing is read again while a form holds unsaved
/// input. After a gap (a drop, or the background) everything is read once on
/// reconnecting, so a missed change is not left on screen. While connected,
/// everything is also read once a minute, as the web reconciles an event the
/// broker may have missed.
library;

import 'dart:async';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/realtime/live_refresh.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/connection_monitor.dart';
import 'package:mobile/services/realtime/realtime_socket.dart';

class RealtimeHost extends ConsumerStatefulWidget {
  const RealtimeHost({super.key, required this.child});

  final Widget child;

  /// Changes arriving within this are read once.
  static const debounce = Duration(seconds: 1);

  /// The least time between two reads.
  static const cooldown = Duration(seconds: 4);

  /// How often everything is read again while connected, as the web.
  static const reconciliation = Duration(seconds: 60);

  /// Waits between attempts, the last one repeated.
  static const retryDelays = [2, 4, 8, 16, 32, 60];

  @override
  ConsumerState<RealtimeHost> createState() => _RealtimeHostState();
}

class _RealtimeHostState extends ConsumerState<RealtimeHost> {
  RealtimeConnect? _connect;
  RealtimeSession? _session;

  /// The workspace connected for, or being connected for.
  Workspace? _workspace;
  bool _foreground = true;

  /// Bumped per attempt, so an older one's answer is dropped.
  int _run = 0;
  int _attempts = 0;
  Timer? _retry;

  /// The gateway confirmed this user and company.
  bool _ready = false;

  /// Something may have changed while there was no connection.
  bool _missed = false;

  Timer? _timer;
  bool _pending = false;
  bool _identity = false;

  /// Ticks while the gateway has confirmed this connection.
  Timer? _reconcile;

  /// The next read also checks whether the grants changed.
  bool _checkAccess = false;

  @override
  void initState() {
    super.initState();
    _connect = ref.read(realtimeConnectProvider);
    if (_connect == null) return;
    connectionMonitor.addListener(_onConnection);
    ref.listenManual(appForegroundProvider, (_, _) => _sync());
    ref.listenManual(unsavedChangesProvider, (_, next) {
      if (next.isEmpty && _pending) _arm();
    });
    ref.listenManual(
      currentWorkspaceProvider,
      (_, _) => _sync(),
      fireImmediately: true,
    );
  }

  @override
  void dispose() {
    connectionMonitor.removeListener(_onConnection);
    _close();
    _timer?.cancel();
    super.dispose();
  }

  /// Opens, closes or replaces the connection for what is on screen now.
  void _sync() {
    final workspace = ref.read(currentWorkspaceProvider);
    final foreground = ref.read(appForegroundProvider);
    final same =
        workspace != null &&
        _workspace != null &&
        workspace.userId == _workspace!.userId &&
        workspace.companyId == _workspace!.companyId &&
        workspace.generation == _workspace!.generation;
    if (same && foreground == _foreground) return;
    final returning = same && foreground;
    _close();
    if (!same) {
      // A new context loads its own data; nothing pending carries over.
      _missed = false;
      _pending = false;
      _identity = false;
      _checkAccess = false;
      _timer?.cancel();
      _timer = null;
    }
    _workspace = workspace;
    _foreground = foreground;
    if (returning) _missed = true;
    _attempts = 0;
    if (workspace != null && foreground) unawaited(_open());
  }

  void _close() {
    _run++;
    _retry?.cancel();
    _retry = null;
    _reconcile?.cancel();
    _reconcile = null;
    _session?.close();
    _session = null;
    _ready = false;
  }

  Future<void> _open() async {
    final run = ++_run;
    _retry?.cancel();
    _retry = null;
    final api = Uri.parse(ApiConstants.baseUrl);
    String cookie;
    try {
      final cookies = await ref
          .read(cookieJarProvider)
          .loadForRequest(api.resolve('/socket.io/'));
      cookie = cookies.map((c) => '${c.name}=${c.value}').join('; ');
    } catch (_) {
      cookie = '';
    }
    if (!mounted || run != _run) return;
    if (cookie.isEmpty) return _later();
    final session = RealtimeSession(
      onEvent: (name, payload) {
        if (mounted && run == _run) _onEvent(name, payload);
      },
      onClosed: (reason) {
        if (mounted && run == _run) _onClosed(reason);
      },
    );
    _session = session;
    await session.open(_connect!, realtimeUrl(ApiConstants.baseUrl), {
      'cookie': cookie,
    });
  }

  void _later() {
    final delays = RealtimeHost.retryDelays;
    final wait = delays[min(_attempts, delays.length - 1)];
    _attempts++;
    _retry?.cancel();
    _retry = Timer(Duration(seconds: wait), () => unawaited(_open()));
  }

  void _onClosed(RealtimeClose reason) {
    final wasReady = _ready;
    _session = null;
    _ready = false;
    _missed = true;
    _reconcile?.cancel();
    _reconcile = null;
    // The server ends a socket whose session or company changed: read the
    // account again, once (a revoked session then signs out as usual).
    if (wasReady && reason == RealtimeClose.server) {
      ref.invalidate(accessProvider);
    }
    _later();
  }

  /// The server answered again: no need to wait out the backoff.
  void _onConnection() {
    if (connectionMonitor.value != true || _retry == null) return;
    _attempts = 0;
    unawaited(_open());
  }

  void _onEvent(String name, Object? payload) {
    final workspace = _workspace;
    if (workspace == null || payload is! Map) return;
    switch (name) {
      case 'realtime.ready':
        if (payload['companyId'] != workspace.companyId ||
            payload['userId'] != workspace.userId) {
          return;
        }
        _ready = true;
        _attempts = 0;
        _reconcile ??= Timer.periodic(RealtimeHost.reconciliation, (_) {
          _checkAccess = true;
          _schedule(identity: false);
        });
        if (_missed) {
          _missed = false;
          _schedule(identity: false);
        }
      case 'collection.updated':
        if (payload['companyId'] != workspace.companyId) return;
        _schedule(identity: identityModules.contains(payload['moduleKey']));
      case 'notification.created':
        final context = payload['context'];
        if (context is Map && context['companyId'] == workspace.companyId) {
          _schedule(identity: false);
        }
    }
  }

  void _schedule({required bool identity}) {
    _pending = true;
    _identity = _identity || identity;
    _arm();
  }

  void _arm() {
    _timer ??= Timer(RealtimeHost.debounce, _flush);
  }

  void _flush() {
    _timer = null;
    // Kept until the form is saved or closed.
    if (!_pending || ref.read(unsavedChangesProvider).isNotEmpty) return;
    final identity = _identity;
    _pending = false;
    _identity = false;
    final checkAccess = _checkAccess;
    _checkAccess = false;
    refreshLiveData(ref, identity: identity);
    if (checkAccess && !identity) unawaited(_reconcileAccess());
    _timer = Timer(RealtimeHost.cooldown, () {
      _timer = null;
      if (_pending) _arm();
    });
  }

  /// The web reads its session again on each reconciliation. Here the grants
  /// are read aside and applied only when they changed, so the screens that
  /// hang on them are not rebuilt every minute.
  Future<void> _reconcileAccess() async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || !ref.exists(accessProvider)) return;
    final shown = ref.read(accessProvider).value;
    if (shown == null) return;
    try {
      final fresh = await ref.read(accessRepositoryProvider).load(workspace);
      if (!mounted || ref.read(currentWorkspaceProvider) != workspace) return;
      final a = shown.facts;
      final b = fresh.facts;
      if (!setEquals(shown.keys, fresh.keys) ||
          !setEquals(a.allowedRoutes, b.allowedRoutes) ||
          a.isReadOnlyWorkspace != b.isReadOnlyWorkspace ||
          a.administrator != b.administrator ||
          a.isPlatformAdmin != b.isPlatformAdmin ||
          a.canReviewOnboarding != b.canReviewOnboarding) {
        ref.invalidate(accessProvider);
      }
    } catch (_) {
      // No answer: the next tick, event or resume reads again.
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
