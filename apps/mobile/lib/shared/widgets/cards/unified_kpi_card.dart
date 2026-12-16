import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/amount_text.dart';

/// One cell of a [UnifiedKpiCard]: a sentence-case label, a server value
/// and a one-line helper.
class KpiItem {
  const KpiItem({
    required this.label,
    required this.value,
    this.helper,
    this.detail,
    this.semanticsLabel,
  });

  /// Reads the label and value as one node with this text.
  final String? semanticsLabel;

  final String label;

  /// A decimal amount string from the server, shown with [AmountText].
  final String value;
  final String? helper;

  /// Shown under the value in full, however many lines it takes (RON-423).
  final Widget? detail;
}

/// 2xN metric cells in one hairline card, split by hairlines (UIUX-P5; the
/// flat metric grids of Stripe and Xero): the label first, quiet, then the
/// value at 22. One column when narrower than 320 or text is larger than
/// 150 %.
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
          decoration: AppSurfaces.card(theme.colorScheme),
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
        Text(item.label, style: AppTypography.helper(theme)),
        const SizedBox(height: AppSpacing.s4),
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
                style: AppTypography.helper(theme).copyWith(fontSize: 12),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
            ],
            if (item.detail case final detail?) ...[
              const SizedBox(height: AppSpacing.s4),
              detail,
            ],
          ],
        ),
      ),
    );
    return spoken == null ? MergeSemantics(child: cell) : cell;
  }
}
