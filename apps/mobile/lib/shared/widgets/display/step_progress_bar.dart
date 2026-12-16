import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Where the user is in a short task (RON-382, mockup 02): one segment per
/// step, filled up to the current one, over "STEP 1 OF 2". Screen readers
/// hear one line, "Step 1 of 2".
class StepProgressBar extends StatelessWidget {
  const StepProgressBar({
    super.key,
    required this.step,
    required this.total,
    this.label,
  }) : assert(total > 0),
       assert(step >= 1 && step <= total);

  /// The current step, from 1.
  final int step;
  final int total;

  /// The step's name, shown after the count ("Company details").
  final String? label;

  static const double _thickness = 4;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final name = label;
    final text = [
      'Step $step of $total',
      if (name != null && name.isNotEmpty) name,
    ].join(' · ');
    return Semantics(
      container: true,
      label: text,
      excludeSemantics: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              for (var i = 1; i <= total; i++) ...[
                if (i > 1) const SizedBox(width: AppSpacing.s8),
                Expanded(
                  child: AnimatedContainer(
                    key: ValueKey('step-$i'),
                    duration: AppMotion.of(context, AppMotion.durationStandard),
                    curve: AppMotion.standard,
                    height: _thickness,
                    decoration: BoxDecoration(
                      color: i <= step ? colors.primary : colors.outlineVariant,
                      borderRadius: BorderRadius.circular(AppRadii.circle),
                    ),
                  ),
                ),
              ],
            ],
          ),
          const SizedBox(height: AppSpacing.s12),
          Text(text.toUpperCase(), style: AppTypography.kicker(theme)),
        ],
      ),
    );
  }
}
