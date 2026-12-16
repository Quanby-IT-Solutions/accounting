import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/admin/presentation/system_admin_widgets.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/filter_bottom_sheet.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// What a list row shows of a record.
typedef SystemRow = ({
  String title,
  String? subtitle,
  String? thirdLine,
  String? status,
  String? amount,
});

/// The one list of the system administration pages (RON-368): search, an
/// optional status and company filter, and the server's pages of 25. A row
/// opens the record's details.
class SystemDirectory extends StatelessWidget {
  const SystemDirectory({
    super.key,
    required this.list,
    required this.description,
    required this.searchLabel,
    required this.searchHint,
    required this.emptyMessage,
    required this.recordTitle,
    required this.row,
    required this.details,
    this.companyId,
    this.statuses = const [],
  });

  /// The path after `/system-admin/`.
  final String list;
  final String description;
  final String searchLabel;
  final String searchHint;
  final String emptyMessage;

  /// The app bar of a record's details.
  final String recordTitle;
  final SystemRow Function(Json item) row;
  final List<Widget> Function(BuildContext context, Json item) details;

  /// Shows one company only until it is cleared.
  final String? companyId;

  /// The server's status words, when the list can be filtered by them.
  final List<String> statuses;

  @override
  Widget build(BuildContext context) =>
      SystemAdminGate(builder: (_) => _Directory(this));
}

class _Directory extends ConsumerStatefulWidget {
  const _Directory(this.config);

  final SystemDirectory config;

  @override
  ConsumerState<_Directory> createState() => _DirectoryState();
}

class _DirectoryState extends ConsumerState<_Directory> {
  final _text = TextEditingController();
  final _scroll = ScrollController();
  Timer? _typing;
  String _search = '';
  String? _status;
  late String? _companyId = widget.config.companyId;
  int _page = 1;

  SystemQuery get _query => (
    list: widget.config.list,
    search: _search,
    companyId: _companyId,
    status: _status,
    page: _page,
  );

  @override
  void dispose() {
    _typing?.cancel();
    _text.dispose();
    _scroll.dispose();
    super.dispose();
  }

  /// The web's pause before a search is sent.
  void _typed(String _) {
    _typing?.cancel();
    _typing = Timer(const Duration(milliseconds: 300), _applySearch);
  }

  void _applySearch() {
    _typing?.cancel();
    final next = _text.text.trim();
    if (!mounted || next == _search) return;
    setState(() {
      _search = next;
      _page = 1;
    });
  }

  void _filter(VoidCallback change) => setState(() {
    change();
    _page = 1;
  });

  void _open(int page) {
    setState(() => _page = page);
    if (_scroll.hasClients) _scroll.jumpTo(0);
  }

  Future<void> _refresh() async {
    ref.invalidate(systemRecordsProvider(_query));
    try {
      await ref.read(systemRecordsProvider(_query).future);
    } catch (_) {
      // The list shows the failure.
    }
  }

  Future<void> _chooseStatus() async {
    final chosen = await showListFilterSheet<String>(
      context,
      title: 'Invoice status',
      selected: _status,
      options: [
        (null, 'All statuses'),
        for (final status in widget.config.statuses)
          (status, systemLabel(status)),
      ],
    );
    if (chosen != null && mounted) _filter(() => _status = chosen.value);
  }

  void _show(Json item) {
    final config = widget.config;
    final query = _query;
    Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(config.recordTitle)),
          body: SafeArea(
            child: SystemAdminGate(
              builder: (_) => _Record(
                query: query,
                id: '${item['id']}',
                details: config.details,
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final config = widget.config;
    final theme = Theme.of(context);
    final records = ref.watch(systemRecordsProvider(_query));
    final total = records.isLoading || records.hasError
        ? null
        : records.value?.total;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ListFilterBar(
          search: ListSearchField(
            controller: _text,
            labelText: config.searchLabel,
            hintText: config.searchHint,
            maxLength: systemSearchLength,
            onChanged: _typed,
            onSubmitted: (_) => _applySearch(),
            onCleared: _applySearch,
          ),
          filters: [
            if (config.statuses.isNotEmpty)
              ListFilterChip(
                label: 'Status',
                value: _status == null ? null : systemLabel(_status),
                onTap: _chooseStatus,
              ),
          ],
          activeChips: [
            if (_companyId != null)
              ActiveFilterChip(
                label: 'One company only',
                onRemove: () => _filter(() => _companyId = null),
              ),
          ],
          countText: total == null ? null : '${formatCount(total)} total',
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              controller: _scroll,
              // A short list can be pulled to refresh too.
              physics: const AlwaysScrollableScrollPhysics(),
              padding: AppLayout.scrollPadding(
                context,
                const EdgeInsets.fromLTRB(
                  AppSpacing.s16,
                  AppSpacing.s8,
                  AppSpacing.s16,
                  AppSpacing.s32,
                ),
              ),
              children: [
                Text(config.description, style: AppTypography.helper(theme)),
                const SizedBox(height: AppSpacing.s16),
                ...records.when(
                  skipLoadingOnRefresh: false,
                  loading: () => const [StateView(ViewState.loading)],
                  error: (error, _) => [_failed(error)],
                  data: _rows,
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _failed(Object error) {
    final state = viewStateForError(error);
    return StateView(
      state,
      title: state == ViewState.failed
          ? 'We couldn’t load these records.'
          : null,
      onRetry: _refresh,
    );
  }

  List<Widget> _rows(SystemRecords records) {
    final total = records.total;
    final first = (_page - 1) * systemPageSize + 1;
    final last = math.min(_page * systemPageSize, total);
    return [
      if (records.items.isEmpty)
        AppEmptyState(
          kind: _search.isEmpty ? EmptyKind.noData : EmptyKind.noMatch,
          message: _search.isEmpty
              ? widget.config.emptyMessage
              : 'Nothing matches “$_search”.',
        )
      else
        GroupedListCard(
          children: [
            for (final item in records.items)
              _RecordRow(widget.config.row(item), onTap: () => _show(item)),
          ],
        ),
      if (total > systemPageSize || _page > 1) ...[
        const SizedBox(height: AppSpacing.s16),
        Text(
          first > last
              ? '${formatCount(total)} total'
              : '${formatCount(first)}–${formatCount(last)} of '
                    '${formatCount(total)}',
          style: AppTypography.helper(Theme.of(context)),
        ),
        const SizedBox(height: AppSpacing.s8),
        Wrap(
          spacing: AppSpacing.s8,
          runSpacing: AppSpacing.s8,
          children: [
            AdminAction(
              label: 'Previous',
              icon: Icons.chevron_left,
              onPressed: _page <= 1 ? null : () => _open(_page - 1),
            ),
            AdminAction(
              label: 'Next',
              icon: Icons.chevron_right,
              onPressed: _page * systemPageSize >= total
                  ? null
                  : () => _open(_page + 1),
            ),
          ],
        ),
      ],
    ];
  }
}

class _RecordRow extends StatelessWidget {
  const _RecordRow(this.row, {required this.onTap});

  final SystemRow row;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final status = row.status;
    final amount = row.amount;
    return EntityRowTile(
      initials: AppAvatar.initialsOf(row.title),
      title: row.title,
      subtitle: row.subtitle,
      subtitleLines: 2,
      thirdLine: row.thirdLine,
      amount: amount,
      status: status == null ? null : systemLabel(status),
      statusTone: status == null ? null : systemStatusTone(status),
      semanticsLabel: [
        row.title,
        ?row.subtitle,
        ?row.thirdLine,
        if (amount != null) formatMoney(amount),
        if (status != null) systemLabel(status),
      ].join(', '),
      onTap: onTap,
    );
  }
}

/// A record's details. It reads the list's own page, so it holds no copy:
/// when the list is dropped, so is the record.
class _Record extends ConsumerWidget {
  const _Record({required this.query, required this.id, required this.details});

  final SystemQuery query;
  final String id;
  final List<Widget> Function(BuildContext context, Json item) details;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final records = ref.watch(systemRecordsProvider(query));
    return records.when(
      loading: () => const StateView(ViewState.loading),
      error: (error, _) => StateView(
        viewStateForError(error),
        onRetry: () => ref.invalidate(systemRecordsProvider(query)),
      ),
      data: (data) {
        final item = data.items.where((item) => '${item['id']}' == id);
        return ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s16,
              AppSpacing.s16,
              AppSpacing.s32,
            ),
          ),
          children: item.isEmpty
              ? const [
                  AppEmptyState(
                    kind: EmptyKind.noData,
                    message: 'This record is no longer in the list.',
                  ),
                ]
              : details(context, item.first),
        );
      },
    );
  }
}

/// The top of a record: its name and one line under it.
class SystemRecordHeading extends StatelessWidget {
  const SystemRecordHeading(this.title, {super.key, this.description});

  final String title;
  final String? description;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final line = description;
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Semantics(
            header: true,
            child: Text(title, style: AppTypography.subScreenTitle(theme)),
          ),
          if (line != null && line.isNotEmpty) ...[
            const SizedBox(height: AppSpacing.s4),
            Text(line, style: AppTypography.helper(theme)),
          ],
        ],
      ),
    );
  }
}

/// A record's facts, each with the web's dash when there is no value.
class SystemFacts extends StatelessWidget {
  const SystemFacts(this.facts, {super.key, this.status, this.title});

  /// The status fact's label and the server's word, shown first as a pill.
  final (String, String)? status;
  final List<(String, String)> facts;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final muted = AppTypography.helper(Theme.of(context));
    final state = status;
    return GroupedListCard(
      title: title,
      children: [
        if (state != null)
          _padded(
            Semantics(
              container: true,
              label: '${state.$1}, ${systemLabel(state.$2)}',
              excludeSemantics: true,
              child: Row(
                children: [
                  Expanded(child: Text(state.$1, style: muted)),
                  const SizedBox(width: AppSpacing.s12),
                  Flexible(
                    child: StatusPill(
                      systemLabel(state.$2),
                      tone: systemStatusTone(state.$2),
                    ),
                  ),
                ],
              ),
            ),
          ),
        for (final (label, value) in facts)
          _padded(FactRow(label, value, labelStyle: muted)),
      ],
    );
  }

  Widget _padded(Widget child) => Padding(
    padding: const EdgeInsets.symmetric(
      horizontal: AppSpacing.s16,
      vertical: AppSpacing.s12,
    ),
    child: child,
  );
}
