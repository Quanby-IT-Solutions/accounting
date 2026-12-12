import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The actions a setup form pins under its scroll view (give it to
/// ActionFooterLayout): the live save state, then Save (52 dp) with an
/// optional Discard beside it.
class SetupFooter extends StatelessWidget {
  const SetupFooter({
    super.key,
    required this.status,
    required this.primaryLabel,
    required this.onPrimary,
    this.dirty = false,
    this.secondaryLabel,
    this.onSecondary,
  });

  final String status;
  final bool dirty;
  final String primaryLabel;
  final VoidCallback? onPrimary;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;

  @override
  Widget build(BuildContext context) {
    final secondary = secondaryLabel;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SetupStatusLine(status: status, dirty: dirty),
        const SizedBox(height: AppSpacing.s8),
        Row(
          children: [
            if (secondary != null) ...[
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(52),
                  ),
                  onPressed: onSecondary,
                  child: Text(secondary, textAlign: TextAlign.center),
                ),
              ),
              const SizedBox(width: AppSpacing.s12),
            ],
            Expanded(
              flex: secondary == null ? 1 : 2,
              child: FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52),
                ),
                onPressed: onPrimary,
                child: Text(primaryLabel, textAlign: TextAlign.center),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// "All changes saved" / "Unsaved changes", announced when it changes.
class SetupStatusLine extends StatelessWidget {
  const SetupStatusLine({super.key, required this.status, this.dirty = false});

  final String status;
  final bool dirty;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Text(
        status,
        style: theme.textTheme.labelLarge?.copyWith(
          color: dirty
              ? theme.colorScheme.onSurface
              : theme.colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}
