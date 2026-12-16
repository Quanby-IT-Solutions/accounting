import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'resume_revalidation.g.dart';

/// Where the resume check stands (WSP-4).
enum RevalidationPhase {
  /// Nothing to check: writes are allowed (as far as grants allow).
  idle,

  /// The session and workspace are being checked again; screens show what
  /// they had, refreshing, and writes are paused.
  checking,

  /// The check got no usable answer (offline or a server failure): screens
  /// stay read-only with [RevalidationState.failure], and nothing is sent or
  /// replayed until a check succeeds.
  unconfirmed,
}

class RevalidationState {
  const RevalidationState(this.phase, {this.failure});

  final RevalidationPhase phase;

  /// Why the last check could not finish ([ViewState.offline] or
  /// [ViewState.failed]); set only when [phase] is
  /// [RevalidationPhase.unconfirmed].
  final ViewState? failure;

  /// Writes may be sent: no check is running or pending.
  bool get writesAllowed => phase == RevalidationPhase.idle;

  static const idle = RevalidationState(RevalidationPhase.idle);
  static const checking = RevalidationState(RevalidationPhase.checking);
}

/// The clock the resume check measures time away with (tests move it).
@Riverpod(keepAlive: true)
DateTime Function() revalidationClock(Ref ref) => DateTime.now;

/// Rechecks the session and workspace when the app comes back to the
/// foreground (WSP-4, risky flows RF-1 Session and RF-2 Workspace switch).
///
/// Away for more than [threshold]:
/// 1. writes are paused (the UI disables them and
///    [ContextGenerationInterceptor] refuses any that are sent), and screens
///    keep what they show, marked refreshing;
/// 2. `get-session`: an empty answer runs the FND-3 revocation path;
/// 3. the workspace is checked (`/branch-workspaces`) and bound again under
///    a new context generation, so every open view reloads; a workspace that
///    is gone is purged and chosen again;
/// 4. `route-access` and the session facts are read for it (FND-4), and only
///    then are writes allowed again.
///
/// No answer (offline, timeout, server failure) leaves the app signed in and
/// read-only, showing what it had with the offline or failed state; nothing
/// is replayed, and the check runs again on Retry or on the next resume.
/// A shorter absence only re-reads the grants in place (FND-4).
@Riverpod(keepAlive: true)
class ResumeRevalidation extends _$ResumeRevalidation {
  /// Away for longer than this means the session and workspace are checked
  /// again before any write.
  static const threshold = Duration(seconds: 60);

  DateTime? _hiddenAt;

  /// Bumped per check; an older check's result is dropped.
  int _run = 0;

  ContextGenerationInterceptor get _context =>
      ref.read(contextGenerationInterceptorProvider);

  @override
  RevalidationState build() {
    // A sign-in or sign-out starts from nothing to check.
    ref.watch(isAuthenticatedProvider);
    _run++;
    _context.writesPaused = false;
    return RevalidationState.idle;
  }

  /// The app left the foreground.
  void backgrounded() => _hiddenAt ??= ref.read(revalidationClockProvider)();

  /// The app is back in the foreground.
  Future<void> resumed() async {
    final hiddenAt = _hiddenAt;
    _hiddenAt = null;
    if (ref.read(authStateProvider).value == null) return;
    final away = hiddenAt == null
        ? Duration.zero
        : ref.read(revalidationClockProvider)().difference(hiddenAt);
    if (away > threshold || state.phase != RevalidationPhase.idle) {
      return revalidate();
    }
    // A short absence: re-read the grants in place (FND-4).
    ref.invalidate(accessProvider);
  }

  /// Runs the check now (also the Retry after an unconfirmed one).
  Future<void> revalidate() async {
    if (ref.read(authStateProvider).value == null) return;
    final run = ++_run;
    _context.writesPaused = true;
    state = RevalidationState.checking;
    try {
      final active = await ref
          .read(authStateProvider.notifier)
          .revalidateSession();
      if (run != _run) return;
      if (active) {
        await ref.read(workspaceControllerProvider.notifier).revalidate();
        if (run != _run) return;
        await ref.read(accessProvider.future);
        if (run != _run) return;
      }
      _context.writesPaused = false;
      state = RevalidationState.idle;
    } catch (error) {
      if (run != _run) return;
      // Writes stay paused: nothing may act on unconfirmed access.
      state = RevalidationState(
        RevalidationPhase.unconfirmed,
        failure: viewStateForError(error) == ViewState.offline
            ? ViewState.offline
            : ViewState.failed,
      );
    }
  }
}

/// Whether the app is in the foreground, as [ResumeRevalidationScope] last
/// heard it. The realtime connection is closed while it is not (RON-336).
final appForegroundProvider = NotifierProvider<AppForeground, bool>(
  AppForeground.new,
);

class AppForeground extends Notifier<bool> {
  @override
  bool build() => true;

  void set(bool foreground) => state = foreground;
}

/// Feeds the app's foreground and background changes to
/// [ResumeRevalidation]. Mounted once, above the router.
class ResumeRevalidationScope extends ConsumerStatefulWidget {
  const ResumeRevalidationScope({super.key, required this.child});

  final Widget child;

  @override
  ConsumerState<ResumeRevalidationScope> createState() =>
      _ResumeRevalidationScopeState();
}

class _ResumeRevalidationScopeState
    extends ConsumerState<ResumeRevalidationScope> {
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    ResumeRevalidation notifier() =>
        ref.read(resumeRevalidationProvider.notifier);
    void foreground(bool value) =>
        ref.read(appForegroundProvider.notifier).set(value);
    void left() {
      foreground(false);
      notifier().backgrounded();
    }

    _lifecycle = AppLifecycleListener(
      onHide: left,
      onPause: left,
      onResume: () {
        foreground(true);
        notifier().resumed();
      },
    );
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
