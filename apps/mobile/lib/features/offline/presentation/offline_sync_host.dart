/// Keeps offline work going without the user (owner decision, 2026-12-14):
/// while online it prepares the phone and saves what offline screens need;
/// when the connection returns it sends what is waiting. Mounted once above
/// the router. It adds no lifecycle listener: a resume is heard through
/// [resumeRevalidationProvider] (WSP-4).
library;

import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:mobile/features/offline/data/offline_issue.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_preparation.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/pos_terminals_provider.dart';
import 'package:mobile/features/setup/presentation/providers/tax_settings_provider.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/offline/data/offline_session.dart';
import 'package:mobile/features/offline/data/offline_sync.dart';
import 'package:mobile/features/offline/data/number_limit.dart';
import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/connection_monitor.dart';

class OfflineSyncHost extends ConsumerStatefulWidget {
  const OfflineSyncHost({super.key, required this.child});

  final Widget child;

  /// How often an unreachable server is asked again.
  static const retryEvery = Duration(seconds: 30);

  @override
  ConsumerState<OfflineSyncHost> createState() => _OfflineSyncHostState();
}

class _OfflineSyncHostState extends ConsumerState<OfflineSyncHost> {
  Timer? _timer;
  Timer? _renewal;
  bool _busy = false;
  bool _again = false;

  /// The workspace whose lists were saved, and the one holding a fresh
  /// lease: done once per connection, and again when the lease runs low.
  String? _prepared;
  String? _leased;

  /// Renewed while this much of the lease is left.
  static const _renewBefore = Duration(hours: 12);

  @override
  void initState() {
    super.initState();
    connectionMonitor.addListener(_onConnection);
    ref.listenManual(currentWorkspaceProvider, (_, next) {
      if (next != null) _schedule();
    }, fireImmediately: true);
    ref.listenManual(resumeRevalidationProvider, (previous, next) {
      if (next.writesAllowed && previous?.writesAllowed == false) {
        _leased = null;
        _schedule();
      }
    });
    scheduleMicrotask(() => _status(AutoPreparation.on));
    _renewal = Timer.periodic(const Duration(minutes: 30), (_) => _renew());
    _onConnection();
  }

  void _status(AutoPreparation value) {
    if (mounted) ref.read(autoPreparationProvider.notifier).set(value);
  }

  /// A lease that ran out or soon will is taken again, and a failed one
  /// retried.
  Future<void> _renew() async {
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null) return;
    try {
      final lease = await ref
          .read(preparedSnapshotStoreProvider)
          .check(CacheContext.of(workspace));
      final until = lease.snapshot?.leaseExpiresAt;
      if (until == null ||
          until.isBefore(ref.read(offlineClockProvider)().add(_renewBefore))) {
        _leased = null;
      }
    } catch (_) {
      _leased = null;
    }
    if (mounted && _leased == null) _schedule();
  }

  @override
  void dispose() {
    connectionMonitor.removeListener(_onConnection);
    _timer?.cancel();
    _renewal?.cancel();
    super.dispose();
  }

  bool get _kept => ref.read(offlineSessionStoreProvider).usingKept;

  void _onConnection() {
    if (connectionMonitor.value == false) {
      _prepared = null;
      _leased = null;
      _timer ??= Timer.periodic(OfflineSyncHost.retryEvery, (_) => _probe());
    } else if (connectionMonitor.value == true && _timer != null) {
      _schedule();
    }
  }

  /// Outside the current build: the listeners can fire during one.
  void _schedule() => scheduleMicrotask(() {
    if (mounted) unawaited(_flush());
  });

  /// Nothing else asks the server while the app sits offline.
  Future<void> _probe() async {
    try {
      await ref.read(authStateProvider.notifier).revalidateSession();
      if (mounted) await _flush();
    } catch (_) {
      // Still no answer.
    }
  }

  Future<void> _flush() async {
    if (_busy) {
      _again = true;
      return;
    }
    _busy = true;
    try {
      do {
        _again = false;
        await _run();
      } while (_again && mounted);
    } catch (_) {
      // Best effort: the queue screen still sends on request.
    } finally {
      _busy = false;
      if (mounted && !_kept && connectionMonitor.value != false) {
        _timer?.cancel();
        _timer = null;
      }
    }
  }

  Future<void> _run() async {
    Workspace? workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || connectionMonitor.value == false) return;
    final revalidation = ref.read(resumeRevalidationProvider);
    if (revalidation.phase == RevalidationPhase.checking) return;
    if (revalidation.phase == RevalidationPhase.unconfirmed) {
      await ref.read(resumeRevalidationProvider.notifier).revalidate();
      if (!mounted || !ref.read(resumeRevalidationProvider).writesAllowed) {
        return;
      }
      workspace = ref.read<Workspace?>(currentWorkspaceProvider);
      if (workspace == null) return;
    }
    if (_kept) {
      // Opened from the phone: confirm with the server before sending.
      final active = await ref
          .read(authStateProvider.notifier)
          .revalidateSession();
      if (!active || !mounted) return;
      ref.invalidate(accessProvider);
    }
    final access = await ref.read(accessProvider.future);
    if (access == null || !mounted || _kept) {
      // Still on kept answers: the server is not reachable yet.
      return;
    }
    await _prepare(workspace, access);
    if (!mounted) return;
    await ref.read(queuedWriteSyncProvider.notifier).run();
    if (!mounted || !mayCaptureOffline(access, workspace)) return;
    // The numbers left, for creating and posting offline.
    ref.invalidate(numberingRefreshProvider);
    await _hold(numberingRefreshProvider.future);
  }

  Future<void> _prepare(Workspace workspace, Access access) async {
    final key =
        '${workspace.userId}|${workspace.companyId}|${workspace.branchHeader}';
    final first = _prepared != key;
    if (first) {
      _prepared = key;
      // Leaving a workspace purges its saved lists, so coming back saves them
      // again.
      _leased = null;
      // The lists offline forms open from.
      if (access.grant(GrantRoutes.customers)) {
        await _hold(customersProvider.future);
      }
      if (access.grant(GrantRoutes.productsServices)) {
        await _hold(catalogProvider.future);
      }
      if (access.grant(GrantRoutes.taxConfiguration)) {
        await _hold(taxSettingsProvider.future);
      }
      if (access.grant(GrantRoutes.posTerminals)) {
        await _hold(terminalRegistryProvider.future);
      }
      if (access.grant(GrantRoutes.companyProfile)) {
        await _hold(companyProfileProvider.future);
      }
    }
    if (!mounted || !mayCaptureOffline(access, workspace)) return;
    if (_leased != key && workspace.branchId == null) {
      // All branches: the refresh keeps the lease, the branches and the lists.
      ref.invalidate(offlineCustomersRefreshProvider);
      await _hold(offlineCustomersRefreshProvider.future);
      if (!mounted) return;
      final lease = await ref
          .read(preparedSnapshotStoreProvider)
          .check(CacheContext.of(workspace));
      if (!mounted) return;
      final kept = lease.snapshot != null;
      if (kept) _leased = key;
      _status(kept ? AutoPreparation.on : AutoPreparation.failed);
    } else if (_leased != key) {
      final preparation = ref.listenManual(
        offlinePreparationProvider,
        (_, _) {},
      );
      final OfflinePrepareFailure? failure;
      try {
        await ref.read(offlinePreparationProvider.notifier).prepare();
        if (!mounted) return;
        failure = ref.read(offlinePreparationProvider).failure;
      } finally {
        preparation.close();
      }
      if (failure == null) {
        _leased = key;
        _status(AutoPreparation.on);
        ref.invalidate(offlineCustomersRefreshProvider);
        await _hold(offlineCustomersRefreshProvider.future);
      } else {
        _status(AutoPreparation.failed);
      }
      if (!mounted) return;
    }
    final sync = ref.listenManual(offlineSyncProvider, (_, _) {});
    try {
      await ref.read(offlineSyncProvider.notifier).run();
      if (mounted) {
        ref
          ..invalidate(offlineDraftsProvider)
          // RON-344 / RON-457: invoices issued on this phone synced meanwhile.
          ..invalidate(offlineIssuedInvoicesProvider);
      }
    } finally {
      sync.close();
    }
    // RON-343 / RON-457: after the sync, refresh reserved numbers for this
    // workspace so used numbers free the server's block for a new one.
    if (!mounted) return;
    await ref
        .read(offlineNumberServiceProvider)
        .refillWorkspace(workspace, access);
    if (mounted) ref.invalidate(offlineNumberStockProvider);
  }

  /// Reads an auto-disposed provider, keeping it alive until it answers.
  Future<void> _hold<T>(ProviderListenable<Future<T>> provider) async {
    if (!mounted) return;
    final subscription = ref.listenManual(provider, (_, _) {});
    try {
      await subscription.read();
    } catch (_) {
      // Offline or refused: what is kept stays.
    } finally {
      subscription.close();
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
