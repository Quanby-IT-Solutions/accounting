import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// Who a staff form is about (UIUX-P5): a round avatar with the person's
/// initials, the name as the screen's heading, the email under it, and
/// their state as pills. At large text the avatar goes, so the name keeps
/// the width.
class SetupPersonHeader extends StatelessWidget {
  const SetupPersonHeader({
    super.key,
    required this.name,
    required this.email,
    this.tags = const [],
  });

  final String name;
  final String email;

  /// `StatusPill`s: the role, "Inactive", "Locked".
  final List<Widget> tags;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        if (!large) ...[
          AppAvatar(name: name, size: 56),
          const SizedBox(width: AppSpacing.s16),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Semantics(
                header: true,
                child: Text(name, style: AppTypography.sectionTitle(theme)),
              ),
              if (email.isNotEmpty)
                Text(email, style: AppTypography.helper(theme)),
              if (tags.isNotEmpty) ...[
                const SizedBox(height: AppSpacing.s8),
                Wrap(
                  spacing: AppSpacing.s8,
                  runSpacing: AppSpacing.s8,
                  children: tags,
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
