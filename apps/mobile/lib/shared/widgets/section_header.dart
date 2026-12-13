import 'package:flutter/material.dart';

import '../../core/theme/app_styles.dart';

import 'package:mobile/core/theme/brand_colors.dart';

class SectionHeader extends StatelessWidget {
  final String title;

  const SectionHeader({super.key, required this.title});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.s16,
        vertical: AppSpacing.s8,
      ),
      child: Text(
        title,
        style: theme.textTheme.labelLarge?.copyWith(
          color: BrandColors.accentInk(theme.colorScheme),
          fontWeight: FontWeight.w600,
          letterSpacing: 0.5,
        ),
      ),
    );
  }
}
