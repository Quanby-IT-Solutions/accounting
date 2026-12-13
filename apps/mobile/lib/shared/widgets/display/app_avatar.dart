import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

/// A round, softly tinted avatar (UIUX-P5): a person's or company's
/// initials, or an icon. Decoration only: the row beside it carries the
/// name, so screen readers skip it.
class AppAvatar extends StatelessWidget {
  const AppAvatar({super.key, this.name, this.icon, this.size = 40})
    : assert(name != null || icon != null);

  /// The initials are taken from this ("North Trading Demo" gives "NT").
  final String? name;
  final IconData? icon;
  final double size;

  /// Up to two initials of [name]; "?" when it has no letter or digit.
  static String initialsOf(String name) {
    final words = name
        .trim()
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty && RegExp(r'[A-Za-z0-9]').hasMatch(w[0]))
        .toList();
    if (words.isEmpty) return '?';
    final first = words.first[0];
    final last = words.length > 1 ? words.last[0] : '';
    return '$first$last'.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.avatar(theme.colorScheme);
    final label = name;
    return ExcludeSemantics(
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: fill, shape: BoxShape.circle),
        child: icon != null
            ? Icon(icon, size: size * 0.5, color: ink)
            : Text(
                initialsOf(label!),
                textScaler: TextScaler.noScaling,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontSize: size * 0.36,
                  fontWeight: FontWeight.w700,
                  color: ink,
                ),
              ),
      ),
    );
  }
}

/// A muted label above a group of rows or a card (UIUX-P5): 14 / 600,
/// sentence case, announced as a header, with an optional trailing action.
class AppGroupLabel extends StatelessWidget {
  const AppGroupLabel(this.text, {super.key, this.trailing});

  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.s4,
      AppSpacing.s8,
      AppSpacing.s4,
      AppSpacing.s8,
    ),
    child: Row(
      children: [
        Expanded(
          child: Semantics(
            header: true,
            child: Text(
              text,
              style: AppTypography.groupLabel(Theme.of(context)),
            ),
          ),
        ),
        ?trailing,
      ],
    ),
  );
}
