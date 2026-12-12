import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// One cell of a [UnifiedKpiCard]: a kicker label, a server value and a
/// one-line helper.
class KpiItem {
  const KpiItem({
    required this.label,
    required this.value,
    this.helper,
    this.semanticsLabel,
  });

  /// Reads the label and value as one node with this text.
  final String? semanticsLabel;

  final String label;

  /// A decimal amount string from the server, shown with [AmountText].
  final String value;
  final String? helper;
}

/// 2xN KPI cells inside one soft card, split by hairlines (spec 2.4).
/// One column when narrower than 320 or text is larger than 150 %.
class UnifiedKpiCard extends StatelessWidget {
  const UnifiedKpiCard({super.key, required this.items});

  final List<KpiItem> items;

  /// Below this width (or above 1.5x text) the grid is one column.
  static const narrowWidth = 320.0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scale = MediaQuery.textScalerOf(context).scale(1);
    return LayoutBuilder(
      builder: (context, box) {
        final columns = box.maxWidth < narrowWidth || scale > 1.5 ? 1 : 2;
        final hairline = BorderSide(color: theme.colorScheme.outlineVariant);
        final rows = <Widget>[];
        for (var i = 0; i < items.length; i += columns) {
          final cells = <Widget>[];
          for (var c = 0; c < columns; c++) {
            final index = i + c;
            cells.add(
              Expanded(
                child: index < items.length
                    ? DecoratedBox(
                        decoration: BoxDecoration(
                          border: Border(
                            left: c > 0 ? hairline : BorderSide.none,
                          ),
                        ),
                        child: _KpiCell(items[index]),
                      )
                    : const SizedBox.shrink(),
              ),
            );
          }
          rows.add(
            DecoratedBox(
              decoration: BoxDecoration(
                border: Border(top: i > 0 ? hairline : BorderSide.none),
              ),
              child: IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: cells,
                ),
              ),
            ),
          );
        }
        return Container(
          decoration: BoxDecoration(
            color: theme.colorScheme.surfaceContainer,
            borderRadius: AppRadii.cardRadius,
          ),
          child: Column(mainAxisSize: MainAxisSize.min, children: rows),
        );
      },
    );
  }
}

class _KpiCell extends StatelessWidget {
  const _KpiCell(this.item);

  final KpiItem item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = item.helper;
    final spoken = item.semanticsLabel;
    Widget figure = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          item.label.toUpperCase(),
          style: AppTypography.kicker(theme),
          semanticsLabel: item.label,
        ),
        const SizedBox(height: AppSpacing.s8),
        AmountText(item.value, style: AppTypography.moneyKpi(theme)),
      ],
    );
    if (spoken != null) {
      figure = Semantics(
        container: true,
        label: spoken,
        excludeSemantics: true,
        child: figure,
      );
    }
    final cell = Semantics(
      container: true,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            figure,
            if (helper != null) ...[
              const SizedBox(height: AppSpacing.s4),
              Text(
                helper,
                style: AppTypography.helper(theme),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ],
        ),
      ),
    );
    return spoken == null ? MergeSemantics(child: cell) : cell;
  }
}
