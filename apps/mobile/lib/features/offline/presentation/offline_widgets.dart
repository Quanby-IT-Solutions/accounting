import 'package:flutter/material.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/amount_text.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/chunked_list.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/list_footer.dart';

/// A label and value read together by a screen reader. Nothing is shown for
/// a missing value.
class OfflineFact extends StatelessWidget {
  const OfflineFact(this.label, this.value, {super.key, this.status = false});

  final String label;
  final String? value;

  /// Shows the value as a status pill (a word and an icon).
  final bool status;

  @override
  Widget build(BuildContext context) {
    final value = this.value;
    if (value == null || value.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.s4),
      child: FactRow(
        label,
        value,
        status: status,
        labelStyle: AppTypography.helper(Theme.of(context)),
      ),
    );
  }
}

/// The facts that have a value, one per row of one hairline card.
class OfflineFactsCard extends StatelessWidget {
  const OfflineFactsCard(this.facts, {super.key});

  final List<(String, String?)> facts;

  @override
  Widget build(BuildContext context) => GroupedListCard(
    children: [
      for (final (label, value) in facts)
        if (value != null && value.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s8,
            ),
            child: OfflineFact(label, value),
          ),
    ],
  );
}

/// The label above a group (UIUX-P5: 14 / 600, muted, sentence case),
/// announced as a header.
class OfflineSectionTitle extends StatelessWidget {
  const OfflineSectionTitle(this.title, {super.key});

  final String title;

  @override
  Widget build(BuildContext context) => AppGroupLabel(title);
}

/// A full-array list as one grouped card, revealed 25 rows at a time
/// (client chunking); [resetKey] starts again from the first chunk.
class OfflineChunkedCard<T> extends StatefulWidget {
  const OfflineChunkedCard({
    super.key,
    required this.items,
    required this.rowBuilder,
    this.resetKey,
  });

  final List<T> items;
  final Widget Function(T item) rowBuilder;
  final Object? resetKey;

  @override
  State<OfflineChunkedCard<T>> createState() => _OfflineChunkedCardState<T>();
}

class _OfflineChunkedCardState<T> extends State<OfflineChunkedCard<T>> {
  final _chunks = ChunkedList<T>();

  @override
  Widget build(BuildContext context) {
    _chunks.update(widget.items, resetKey: widget.resetKey);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        GroupedListCard(
          children: [
            for (final item in _chunks.visible) widget.rowBuilder(item),
          ],
        ),
        if (_chunks.hasMore)
          ListFooter(
            state: ListFooterState.hasMore,
            onLoadMore: () => setState(_chunks.showMore),
          ),
      ],
    );
  }
}

/// What a note or a status header is about; picks its icon tint only. The
/// words always say it (never colour alone).
enum OfflineTone { neutral, ready, caution, danger }

StatusHue _hueOf(OfflineTone tone) => switch (tone) {
  OfflineTone.neutral => StatusHue.neutral,
  OfflineTone.ready => StatusHue.positive,
  OfflineTone.caution => StatusHue.caution,
  OfflineTone.danger => StatusHue.danger,
};

/// A calm note (UIUX-P5): an icon and words on a soft wash. For reasons,
/// reminders and unknown outcomes; never a red wall of text.
class OfflineNote extends StatelessWidget {
  const OfflineNote(
    this.message, {
    super.key,
    this.title,
    this.icon = Icons.info_outline,
    this.tone = OfflineTone.neutral,
    this.live = false,
  });

  final String message;

  /// A bold first line ("Offline draft – not issued").
  final String? title;
  final IconData icon;
  final OfflineTone tone;

  /// Announced when it appears (a refusal, an unknown outcome).
  final bool live;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(theme.colorScheme, _hueOf(tone));
    final heading = title;
    return Semantics(
      container: true,
      liveRegion: live,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ExcludeSemantics(child: Icon(icon, size: 20, color: ink)),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (heading != null) ...[
                    Text(
                      heading,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: ink,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.s4),
                  ],
                  Text(
                    message,
                    style: theme.textTheme.bodyMedium?.copyWith(color: ink),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The state of something in an icon and words (UIUX-P5; the sync and
/// offline indicators of Square, Shopify POS and Linear): a round tinted
/// icon, the state as the title, one or two muted lines, and at most one
/// action under them, inside one hairline card.
class OfflineStatusCard extends StatelessWidget {
  const OfflineStatusCard({
    super.key,
    required this.icon,
    required this.title,
    this.tone = OfflineTone.neutral,
    this.lines = const [],
    this.action,
    this.footer,
    this.live = false,
    this.tinted = false,
    this.link,
  });

  final IconData icon;
  final String title;
  final OfflineTone tone;
  final List<String> lines;
  final Widget? action;

  /// Fills the card with the tone's wash (RON-380).
  final bool tinted;

  /// A quiet link beside the words, or under them at large text.
  final Widget? link;

  /// Under the action: quick actions and their shared reason.
  final Widget? footer;
  final bool live;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(theme.colorScheme, _hueOf(tone));
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          liveRegion: live,
          child: Text(
            title,
            style: AppTypography.rowTitle(
              theme,
            ).copyWith(fontWeight: FontWeight.w700, color: tinted ? ink : null),
          ),
        ),
        for (final line in lines) ...[
          const SizedBox(height: AppSpacing.s4),
          Text(
            line,
            style: tinted
                ? AppTypography.helper(theme).copyWith(color: ink)
                : AppTypography.helper(theme),
          ),
        ],
      ],
    );
    final badge = ExcludeSemantics(
      child: Container(
        width: AppSizes.avatar + AppSpacing.s8,
        height: AppSizes.avatar + AppSpacing.s8,
        decoration: BoxDecoration(
          color: tinted ? ink : fill,
          shape: BoxShape.circle,
        ),
        child: Icon(icon, size: 24, color: tinted ? fill : ink),
      ),
    );
    return Material(
      color: tinted ? fill : AppSurfaces.cardFill(theme.colorScheme),
      shape: AppSurfaces.cardShape(theme.colorScheme),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (stacked) ...[
              badge.alignedStart,
              const SizedBox(height: AppSpacing.s12),
              words,
              if (link != null) link!.alignedStart,
            ] else
              Row(
                children: [
                  badge,
                  const SizedBox(width: AppSpacing.s16),
                  Expanded(child: words),
                  ?link,
                ],
              ),
            if (action != null) ...[
              const SizedBox(height: AppSpacing.s16),
              action!,
            ],
            if (footer != null) ...[
              const SizedBox(height: AppSpacing.s16),
              Divider(
                height: 1,
                thickness: 1,
                color: theme.colorScheme.outlineVariant,
              ),
              const SizedBox(height: AppSpacing.s16),
              footer!,
            ],
          ],
        ),
      ),
    );
  }
}

extension on Widget {
  Widget get alignedStart =>
      Align(alignment: AlignmentDirectional.centerStart, child: this);
}

/// Counts side by side, one small card each (RON-380); one row each at large
/// text. Each reads as "Waiting, 3": the colour never says it alone.
class OfflineCountCards extends StatelessWidget {
  const OfflineCountCards(this.counts, {super.key});

  final List<({String label, int count, OfflineTone tone})> counts;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final stacked = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    Widget card(({String label, int count, OfflineTone tone}) entry) {
      final plain = entry.count == 0 || entry.tone == OfflineTone.neutral;
      final figure = Text(
        '${entry.count}',
        style: AppTypography.moneyKpi(theme).copyWith(
          color: plain
              ? null
              : BrandColors.status(theme.colorScheme, _hueOf(entry.tone)).$2,
        ),
      );
      final label = Text(entry.label, style: AppTypography.helper(theme));
      return Semantics(
        container: true,
        label: '${entry.label}, ${entry.count}',
        excludeSemantics: true,
        child: Container(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.s12,
            vertical: AppSpacing.s8,
          ),
          decoration: AppSurfaces.card(theme.colorScheme),
          child: stacked
              ? Row(
                  children: [
                    Expanded(child: label),
                    figure,
                  ],
                )
              : Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [figure, label],
                ),
        ),
      );
    }

    const gap = SizedBox.square(dimension: AppSpacing.s8);
    return Flex(
      direction: stacked ? Axis.vertical : Axis.horizontal,
      crossAxisAlignment: stacked
          ? CrossAxisAlignment.stretch
          : CrossAxisAlignment.center,
      mainAxisSize: stacked ? MainAxisSize.min : MainAxisSize.max,
      children: [
        for (final (index, entry) in counts.indexed) ...[
          if (index > 0) gap,
          if (stacked) card(entry) else Expanded(child: card(entry)),
        ],
      ],
    );
  }
}

/// One figure of an [OfflineMetricGrid]: the server's decimal string.
typedef OfflineMetric = ({String label, String value});

/// Totals as a flat grid inside one hairline card (UIUX-P5; the report
/// summaries of Square and Stripe): two columns, one at large text or on a
/// narrow screen. Each cell reads as "label, amount". Server strings only.
class OfflineMetricGrid extends StatelessWidget {
  const OfflineMetricGrid(this.metrics, {super.key});

  final List<OfflineMetric> metrics;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final hairline = BorderSide(color: colors.outlineVariant);
    Widget cell(OfflineMetric metric, {required bool lead}) => Semantics(
      container: true,
      label: '${metric.label}, ${formatMoney(metric.value)}',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(metric.label, style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s4),
            AmountText(
              metric.value,
              style: lead
                  ? AppTypography.moneyRow(theme).copyWith(fontSize: 22)
                  : null,
            ),
          ],
        ),
      ),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final one =
            box.maxWidth < 320 ||
            MediaQuery.textScalerOf(context).scale(1) > 1.5;
        final rows = <Widget>[
          // The first figure is the one the report is about: a full row.
          if (metrics.isNotEmpty) cell(metrics.first, lead: true),
        ];
        final rest = metrics.skip(1).toList();
        final step = one ? 1 : 2;
        for (var i = 0; i < rest.length; i += step) {
          rows.add(
            DecoratedBox(
              decoration: BoxDecoration(border: Border(top: hairline)),
              child: one
                  ? cell(rest[i], lead: false)
                  : IntrinsicHeight(
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Expanded(child: cell(rest[i], lead: false)),
                          Expanded(
                            child: i + 1 < rest.length
                                ? DecoratedBox(
                                    decoration: BoxDecoration(
                                      border: Border(left: hairline),
                                    ),
                                    child: cell(rest[i + 1], lead: false),
                                  )
                                : const SizedBox.shrink(),
                          ),
                        ],
                      ),
                    ),
            ),
          );
        }
        return Material(
          color: AppSurfaces.cardFill(colors),
          shape: AppSurfaces.cardShape(colors),
          clipBehavior: Clip.antiAlias,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: rows,
          ),
        );
      },
    );
  }
}

/// The tappable period field of a history or report (Manila dates), read
/// as one button.
class OfflinePeriodField extends StatelessWidget {
  const OfflinePeriodField({
    super.key,
    required this.label,
    required this.semanticsName,
    required this.value,
    required this.onTap,
    this.errorText,
  });

  final String label;

  /// "History period" in "History period, Dec 1 – Dec 13. Change".
  final String semanticsName;
  final String value;
  final VoidCallback onTap;
  final String? errorText;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label: '$semanticsName, $value. Change',
    excludeSemantics: true,
    child: InkWell(
      onTap: onTap,
      borderRadius: AppRadii.fieldRadius,
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          errorText: errorText,
          errorMaxLines: 3,
          suffixIcon: const Icon(Icons.date_range),
        ),
        child: Text(value),
      ),
    ),
  );
}

/// Share and Print for a server PDF: the filled 48 dp share action first,
/// Print beside it; stacked at large text.
class OfflinePdfActions extends StatelessWidget {
  const OfflinePdfActions({
    super.key,
    required this.onShare,
    required this.onPrint,
  });

  final VoidCallback onShare;
  final VoidCallback onPrint;

  @override
  Widget build(BuildContext context) {
    final share = FilledButton.tonalIcon(
      style: FilledButton.styleFrom(
        minimumSize: const Size(48, AppSizes.controlSmall),
      ),
      onPressed: onShare,
      icon: const Icon(Icons.ios_share),
      label: const Text('Share or save'),
    );
    final print = OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(48, AppSizes.controlSmall),
      ),
      onPressed: onPrint,
      icon: const Icon(Icons.print_outlined),
      label: const Text('Print'),
    );
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          share,
          const SizedBox(height: AppSpacing.s8),
          print,
        ],
      );
    }
    return Row(
      children: [
        Expanded(child: share),
        const SizedBox(width: AppSpacing.s8),
        Expanded(child: print),
      ],
    );
  }
}
