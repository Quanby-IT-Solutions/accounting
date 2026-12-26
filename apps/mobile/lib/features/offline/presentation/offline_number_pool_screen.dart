/// RON-456: Offline invoice number pool screen.
///
/// Lets an authorized user inspect and reserve blocks of 20 official invoice
/// numbers for an issuing device in the selected branch, and review historical
/// reserved invoice number blocks.
library;

import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/offline/presentation/offline_issue_actions.dart';
import 'package:mobile/features/offline/data/offline_numbers.dart';
import 'package:mobile/features/offline/data/offline_reconciliation.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Route for Invoices -> Offline Number Pool (RON-456).
const offlineNumberPoolPath = '/more/offline-number-pool';

const _reservationDocTypes = <(String, String)>[
  ('sales_invoice', 'Sales invoice'),
  ('service_invoice', 'Service invoice'),
  ('commercial_invoice', 'Commercial invoice'),
];

final _deviceIdPattern = RegExp(r'^[A-Za-z0-9_-]{4,64}$');

String offlinePoolDocumentTypeLabel(String code) => switch (code) {
  'sales_invoice' => 'Sales invoice',
  'service_invoice' => 'Service invoice',
  'commercial_invoice' => 'Commercial invoice',
  'void_adjustment' => 'Void adjustment',
  'cancelled_sale' => 'Cancelled sale',
  'credit_memo' => 'Credit memo',
  'refund_adjustment' => 'Refund adjustment',
  'correction' => 'Correction',
  'debit_memo' => 'Debit memo',
  'offline_sync_adjustment' => 'Offline sync adjustment',
  _ => code.replaceAll('_', ' '),
};

String _reservationErrorMessage(Object error) {
  if (error is DioException) {
    final status = error.response?.statusCode;
    final reason = reservationReasonOf(error);
    if (status == 409) {
      if (reason == null) {
        return 'Offline number reservations are turned off on the server.';
      }
      if (reason == 'OPEN_RESERVATION_EXISTS' ||
          reason == 'UNUSED_NUMBERS_REMAIN') {
        return 'This device still has unused numbers for this document type.';
      }
      if (reason == 'NO_BRANCH_SERIES' || reason == 'SERIES_EXHAUSTED') {
        return 'No available invoice number series is configured for this branch and document type.';
      }
      final body = error.response?.data;
      if (body is Map && body['message'] is String) {
        return body['message'] as String;
      }
      return 'Could not reserve numbers right now ($reason).';
    }
    if (status == 403) {
      return 'Your account does not have permission to reserve offline numbers.';
    }
    if (status == 400 || status == 404) {
      final body = error.response?.data;
      if (body is Map && body['message'] is String) {
        return body['message'] as String;
      }
      return 'Check the issuing device ID, branch, and document type, then try again.';
    }
    return 'Could not reach the server. Connect to the internet to load or reserve numbers.';
  }
  return 'Could not load offline number reservations.';
}

/// Offline invoice number pool (RON-456):
/// - Inspect and reserve 20 official invoice numbers per issuing device/branch
/// - Review historical reserved invoice number blocks
/// - Jump to Offline invoice reconciliation
class OfflineNumberPoolScreen extends ConsumerStatefulWidget {
  const OfflineNumberPoolScreen({super.key});

  @override
  ConsumerState<OfflineNumberPoolScreen> createState() =>
      _OfflineNumberPoolScreenState();
}

class _OfflineNumberPoolScreenState
    extends ConsumerState<OfflineNumberPoolScreen> {
  final _deviceController = TextEditingController();
  String _ownDeviceId = '';
  String _loadedDeviceId = '';
  String _documentType = offlineNumberDefaultType;
  List<ReservedBlock> _reservations = const [];
  bool _loadingReservations = false;
  bool _reserving = false;
  String? _reservationError;
  String? _reservationNotice;

  /// RON-471: the reservations shown come from this phone's saved block
  /// because the server couldn't be reached.
  bool _showingLocalReservations = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(_bootstrap());
    });
  }

  @override
  void dispose() {
    _deviceController.dispose();
    super.dispose();
  }

  Future<void> _bootstrap() async {
    try {
      final id = await ref.read(offlineNumberStoreProvider).deviceId();
      if (!mounted) return;
      _ownDeviceId = id;
      if (_deviceController.text.trim().isEmpty) {
        _deviceController.text = id;
      }
      setState(() {});
      await _loadReservations();
    } catch (_) {
      // Leave device input editable if local store cannot be read.
    }
  }

  String get _currentDeviceId => _deviceController.text.trim();

  bool get _hasValidDeviceId => _deviceIdPattern.hasMatch(_currentDeviceId);

  bool _hasUnusedForSelectedType(int? branchId) => _reservations.any(
    (b) =>
        b.deviceId == _currentDeviceId &&
        b.documentType == _documentType &&
        (branchId == null || b.branchId == branchId) &&
        b.open,
  );

  Future<void> _loadReservations() async {
    final deviceId = _currentDeviceId;
    if (!_deviceIdPattern.hasMatch(deviceId)) {
      setState(() {
        _reservationError =
            'Enter a valid device ID (4–64 letters, numbers, hyphens, or underscores).';
        _reservationNotice = null;
      });
      return;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || workspace.branchId == null) {
      setState(() {
        _reservations = const [];
        _loadedDeviceId = deviceId;
        _reservationError =
            'Select a specific branch workspace to load or reserve numbers.';
        _reservationNotice = null;
      });
      return;
    }
    setState(() {
      _loadingReservations = true;
      _reservationError = null;
      _reservationNotice = null;
    });
    try {
      final blocks = await ref
          .read(offlineNumberRepositoryProvider)
          .list(deviceId);
      if (!mounted) return;
      if (deviceId == _ownDeviceId) {
        await ref
            .read(offlineNumberStoreProvider)
            .merge(CacheContext.of(workspace), blocks);
        if (mounted) {
          ref
            ..invalidate(offlineNumberStockProvider)
            ..invalidate(offlineIssueStateProvider);
        }
      }
      if (!mounted) return;
      setState(() {
        _reservations = blocks;
        _loadedDeviceId = deviceId;
        _loadingReservations = false;
        _showingLocalReservations = false;
      });
    } catch (error) {
      // RON-471: offline, show this phone's saved reserved block (and its
      // unused count) instead of "No reservations loaded for this device
      // yet." Only for this phone's own device ID, and only when the server
      // couldn't be reached at all.
      var local = const <ReservedBlock>[];
      final unreachable =
          error is DioException &&
          error.response == null &&
          error.type != DioExceptionType.badResponse;
      if (unreachable && deviceId == _ownDeviceId) {
        try {
          local = await ref
              .read(offlineNumberStoreProvider)
              .localBlocks(CacheContext.of(workspace));
        } catch (_) {}
      }
      if (!mounted) return;
      setState(() {
        _loadingReservations = false;
        _reservationError = _reservationErrorMessage(error);
        if (local.isNotEmpty) {
          _reservations = local;
          _loadedDeviceId = deviceId;
          _showingLocalReservations = true;
        }
      });
    }
  }

  Future<void> _reserveNumbers() async {
    final deviceId = _currentDeviceId;
    if (!_deviceIdPattern.hasMatch(deviceId)) {
      setState(() {
        _reservationError =
            'Enter a valid device ID (4–64 letters, numbers, hyphens, or underscores).';
        _reservationNotice = null;
      });
      return;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    if (workspace == null || workspace.branchId == null) {
      setState(() {
        _reservationError =
            'Select a specific branch workspace before reserving numbers.';
        _reservationNotice = null;
      });
      return;
    }
    setState(() {
      _reserving = true;
      _reservationError = null;
      _reservationNotice = null;
    });
    try {
      final block = await ref
          .read(offlineNumberRepositoryProvider)
          .reserve(
            requestId: newIdempotencyKey(),
            deviceId: deviceId,
            documentType: _documentType,
          );
      if (!mounted) return;
      if (deviceId == _ownDeviceId) {
        await ref.read(offlineNumberStoreProvider).merge(
          CacheContext.of(workspace),
          [block],
        );
        if (mounted) {
          ref
            ..invalidate(offlineNumberStockProvider)
            ..invalidate(offlineIssueStateProvider);
        }
      }
      if (!mounted) return;
      final updated = [
        for (final existing in _reservations)
          if (existing.id != block.id) existing,
        block,
      ];
      setState(() {
        _reservations = updated;
        _loadedDeviceId = deviceId;
        _reserving = false;
        _reservationNotice =
            'Reserved ${block.numbers.length} numbers (${block.rangeLabel}) '
            'for $deviceId.';
      });
      ref.invalidate(offlineNumberBlocksProvider);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _reserving = false;
        _reservationError = _reservationErrorMessage(error);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider).value;
    final workspace = ref.watch(currentWorkspaceProvider);
    if (access == null || workspace == null) {
      return const StateView(ViewState.loading);
    }
    final canReserve = access.can(Capability.invoiceDraftWrite);
    final canViewHistory = access.can(Capability.downtimeNumbersView);
    if (!canReserve && !canViewHistory) {
      return const StateView(
        ViewState.denied,
        message: 'Your account can’t access the offline invoice number pool.',
      );
    }
    final theme = Theme.of(context);
    final branchId = workspace.branchId;
    final branchName = branchId == null
        ? 'All branches'
        : (workspace.branchName.isNotEmpty
              ? workspace.branchName
              : 'Branch $branchId');
    final hasUnused = _hasUnusedForSelectedType(branchId);
    final blocksAsync = ref.watch(offlineNumberBlocksProvider);

    return RefreshIndicator(
      color: BrandColors.accentInk(theme.colorScheme),
      onRefresh: () async {
        ref.invalidate(offlineNumberBlocksProvider);
        if (_hasValidDeviceId && branchId != null) {
          await _loadReservations();
        }
      },
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          // Header
          Wrap(
            spacing: AppSpacing.s12,
            runSpacing: AppSpacing.s8,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Offline invoice number pool',
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    'Review invoice number ranges and check the reservations '
                    'for an issuing device.',
                    style: AppTypography.helper(theme),
                  ),
                ],
              ),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, AppSizes.controlSmall),
                ),
                onPressed: () => context.push(reconciliationPath),
                child: const Text('Open offline invoice reconciliation'),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s16),

          // RON-471 (Step 19): in "All branches" the reservation card is
          // hidden, because invoiceDraftWrite needs a specific branch, so
          // the prompt to select a branch is shown here instead.
          if (branchId == null && !canReserve) ...[
            const OfflineNote(
              'Select a specific branch workspace to load or reserve '
              'official numbers.',
              icon: Icons.account_tree_outlined,
            ),
            const SizedBox(height: AppSpacing.s16),
          ],

          // Card 1: Offline number reservations
          if (canReserve) ...[
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Offline number reservations',
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              const SizedBox(height: AppSpacing.s4),
                              Text(
                                'Set aside 20 official numbers at a time for '
                                'an issuing device in one branch.',
                                style: AppTypography.helper(theme),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: AppSpacing.s8),
                        StatusPill(branchName, tone: StatusTone.tag),
                      ],
                    ),
                    if (branchId == null) ...[
                      const SizedBox(height: AppSpacing.s12),
                      const OfflineNote(
                        'Select a specific branch workspace to load or reserve '
                        'official numbers.',
                        icon: Icons.account_tree_outlined,
                      ),
                    ],
                    const SizedBox(height: AppSpacing.s16),
                    LayoutBuilder(
                      builder: (context, constraints) {
                        final wide = constraints.maxWidth >= 640;
                        final controls = _buildReservationControls(
                          theme: theme,
                          branchId: branchId,
                          hasUnused: hasUnused,
                        );
                        final summary = _buildDeviceReservationsPanel(
                          theme: theme,
                          branchName: branchName,
                        );
                        if (wide) {
                          return Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(flex: 5, child: controls),
                              const SizedBox(width: AppSpacing.s16),
                              Expanded(flex: 7, child: summary),
                            ],
                          );
                        }
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            controls,
                            const SizedBox(height: AppSpacing.s16),
                            summary,
                          ],
                        );
                      },
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
          ],

          // Card 2: Historical reserved invoice numbers
          if (canViewHistory)
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      spacing: AppSpacing.s12,
                      runSpacing: AppSpacing.s8,
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'Historical reserved invoice numbers',
                              style: theme.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.s4),
                            Text(
                              'Review reserved blocks and their recorded usage. '
                              'New web drafts use local OFF draft references '
                              'and receive their official invoice numbers when '
                              'posted online.',
                              style: AppTypography.helper(theme),
                            ),
                          ],
                        ),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(48, AppSizes.controlSmall),
                          ),
                          onPressed: blocksAsync.isLoading
                              ? null
                              : () =>
                                    ref.invalidate(offlineNumberBlocksProvider),
                          child: const Text('Refresh history'),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.s12),
                    blocksAsync.when(
                      loading: () => const LinearProgressIndicator(),
                      error: (_, _) => const OfflineNote(
                        'Reserved block history could not be loaded. Stored '
                        'blocks remain preserved.',
                        icon: Icons.error_outline,
                        tone: OfflineTone.danger,
                      ),
                      data: (blocks) {
                        final list = blocks ?? const <OfflineNumberBlock>[];
                        if (list.isEmpty) {
                          return Text(
                            'No historical reserved blocks are recorded for '
                            'this company.',
                            style: AppTypography.helper(theme),
                          );
                        }
                        return SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: DataTable(
                            headingRowHeight: 40,
                            dataRowMinHeight: 40,
                            dataRowMaxHeight: 48,
                            columnSpacing: 20,
                            columns: const [
                              DataColumn(label: Text('Block')),
                              DataColumn(label: Text('Device')),
                              DataColumn(label: Text('Branch')),
                              DataColumn(label: Text('Document type')),
                              DataColumn(label: Text('Reserved range')),
                              DataColumn(label: Text('Recorded cursor')),
                              DataColumn(label: Text('Recorded unused')),
                            ],
                            rows: [
                              for (final block in list)
                                DataRow(
                                  cells: [
                                    DataCell(Text('${block.id}')),
                                    DataCell(Text(block.deviceId)),
                                    DataCell(Text(block.branchCode)),
                                    DataCell(
                                      Text(
                                        offlinePoolDocumentTypeLabel(
                                          block.documentType,
                                        ).toLowerCase(),
                                      ),
                                    ),
                                    DataCell(
                                      Text('${block.startNo}–${block.endNo}'),
                                    ),
                                    DataCell(Text('${block.nextNo}')),
                                    DataCell(Text('${block.unused}')),
                                  ],
                                ),
                            ],
                          ),
                        );
                      },
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildReservationControls({
    required ThemeData theme,
    required int? branchId,
    required bool hasUnused,
  }) {
    final canPressReserve =
        !_reserving &&
        !_loadingReservations &&
        branchId != null &&
        _hasValidDeviceId &&
        !hasUnused;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('Issuing device ID', style: theme.textTheme.labelLarge),
        const SizedBox(height: AppSpacing.s8),
        TextField(
          key: const ValueKey('pool-device-id'),
          controller: _deviceController,
          decoration: const InputDecoration(
            hintText: 'e.g. demo-counter-02',
            border: OutlineInputBorder(),
            isDense: true,
          ),
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'Use the device ID and account that will issue the invoices.',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s12),
        OutlinedButton.icon(
          key: const ValueKey('pool-load-reservations'),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size(48, AppSizes.controlSmall),
          ),
          onPressed: _loadingReservations || branchId == null
              ? null
              : () => unawaited(_loadReservations()),
          icon: const Icon(Icons.search),
          label: Text(_loadingReservations ? 'Loading…' : 'Load reservations'),
        ),
        const SizedBox(height: AppSpacing.s16),
        Text('Document type', style: theme.textTheme.labelLarge),
        const SizedBox(height: AppSpacing.s8),
        DropdownButtonFormField<String>(
          key: const ValueKey('pool-document-type'),
          initialValue: _documentType,
          decoration: const InputDecoration(
            border: OutlineInputBorder(),
            isDense: true,
          ),
          items: [
            for (final (code, label) in _reservationDocTypes)
              DropdownMenuItem(value: code, child: Text(label)),
          ],
          onChanged: (value) {
            if (value == null) return;
            setState(() => _documentType = value);
          },
        ),
        const SizedBox(height: AppSpacing.s12),
        FilledButton(
          key: const ValueKey('pool-reserve-20'),
          style: FilledButton.styleFrom(
            minimumSize: const Size(48, AppSizes.controlSmall),
          ),
          onPressed: canPressReserve
              ? () => unawaited(_reserveNumbers())
              : null,
          child: Text(_reserving ? 'Reserving…' : 'Reserve 20 numbers'),
        ),
        if (hasUnused) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            'This device still has unused numbers for this document type.',
            key: const ValueKey('pool-unused-notice'),
            style: AppTypography.helper(theme),
          ),
        ],
        if (_reservationError != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(
            _reservationError!,
            icon: Icons.error_outline,
            tone: OfflineTone.danger,
          ),
        ],
        if (_reservationNotice != null) ...[
          const SizedBox(height: AppSpacing.s12),
          OfflineNote(
            _reservationNotice!,
            icon: Icons.check_circle_outline,
            tone: OfflineTone.ready,
          ),
        ],
      ],
    );
  }

  Widget _buildDeviceReservationsPanel({
    required ThemeData theme,
    required String branchName,
  }) {
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerLowest,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // RON-473: the heading sits above the device ID, so it always has
          // the full width and never breaks mid-word beside the long ID.
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Device reservations',
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              if (_loadedDeviceId.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s4),
                Text(_loadedDeviceId, style: AppTypography.helper(theme)),
              ],
            ],
          ),
          const SizedBox(height: AppSpacing.s12),
          if (_loadingReservations)
            const LinearProgressIndicator()
          else if (_reservations.isEmpty)
            Text(
              'No reservations loaded for this device yet.',
              style: AppTypography.helper(theme),
            )
          else ...[
            if (_showingLocalReservations) ...[
              Text(
                'Saved on this phone. Connect to the internet to load the '
                'latest reservations.',
                style: AppTypography.helper(theme),
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            for (final (index, block) in _reservations.indexed) ...[
              if (index > 0) const SizedBox(height: AppSpacing.s12),
              _ReservationBlockCard(block: block, branchName: branchName),
            ],
          ],
        ],
      ),
    );
  }
}

class _ReservationBlockCard extends StatelessWidget {
  const _ReservationBlockCard({required this.block, required this.branchName});

  final ReservedBlock block;
  final String branchName;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final total = block.numbers.length;
    final unused = block.unusedCount;
    final ratio = total == 0 ? 0.0 : (unused / total).clamp(0.0, 1.0);
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      offlinePoolDocumentTypeLabel(block.documentType),
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    Text(branchName, style: AppTypography.helper(theme)),
                  ],
                ),
              ),
              Text(
                '$unused of $total unused',
                style: theme.textTheme.labelMedium?.copyWith(
                  fontWeight: FontWeight.w600,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s12),
          Container(
            padding: const EdgeInsets.all(AppSpacing.s8),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Reserved range', style: AppTypography.helper(theme)),
                const SizedBox(height: AppSpacing.s4),
                Text(
                  block.rangeLabel,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.s8),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(value: ratio, minHeight: 6),
          ),
        ],
      ),
    );
  }
}
