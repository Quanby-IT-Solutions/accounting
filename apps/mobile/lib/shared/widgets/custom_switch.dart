import 'package:flutter/material.dart';

import '../../core/theme/app_styles.dart';

/// A compact on/off switch (UIUX-P5): a 52 x 32 pill inside a 48 dp
/// target, announced as a switch. The knob's side says the state, so it is
/// never colour alone; nothing moves under reduced motion.
class CustomSwitch extends StatelessWidget {
  final bool value;
  final ValueChanged<bool> onChanged;

  const CustomSwitch({super.key, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final duration = AppMotion.of(context, AppMotion.durationFast);

    return Semantics(
      toggled: value,
      onTap: () => onChanged(!value),
      excludeSemantics: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => onChanged(!value),
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minWidth: AppSpacing.s48,
            minHeight: AppSpacing.s48,
          ),
          child: Center(
            widthFactor: 1,
            heightFactor: 1,
            child: AnimatedContainer(
              duration: duration,
              curve: AppMotion.standard,
              width: 52,
              height: 32,
              padding: const EdgeInsets.all(AppSpacing.s4),
              alignment: value
                  ? AlignmentDirectional.centerEnd
                  : AlignmentDirectional.centerStart,
              decoration: BoxDecoration(
                borderRadius: AppRadii.pillRadius,
                color: value ? colors.primary : colors.surfaceContainerHighest,
                border: Border.all(
                  color: value ? colors.primary : colors.outline,
                ),
              ),
              child: Container(
                width: 22,
                height: 22,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: value ? colors.onPrimary : colors.outline,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
