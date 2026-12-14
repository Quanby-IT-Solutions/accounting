import 'package:flutter/material.dart';

import '../../core/theme/app_styles.dart';

/// A muted label above a settings group (UIUX-P5): sentence case, 14 / 600,
/// announced as a header. Same look as `AppGroupLabel`, inset to the edge
/// of a [SettingsGroup].
class SectionHeader extends StatelessWidget {
  final String title;

  const SectionHeader({super.key, required this.title});

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.s20,
      AppSpacing.s16,
      AppSpacing.s20,
      AppSpacing.s8,
    ),
    child: Semantics(
      header: true,
      child: Text(title, style: AppTypography.groupLabel(Theme.of(context))),
    ),
  );
}
