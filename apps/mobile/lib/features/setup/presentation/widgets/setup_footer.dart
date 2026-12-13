import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The actions a setup form pins under its scroll view (give it to
/// ActionFooterLayout): the live save state, then Save (56 dp) with an
/// optional Discard beside it.
class SetupFooter extends StatelessWidget {
  const SetupFooter({
    super.key,
    required this.status,
    required this.primaryLabel,
    required this.onPrimary,
    this.dirty = false,
    this.neverSaved = false,
    this.secondaryLabel,
    this.onSecondary,
  });

  /// Nothing is saved yet, so the status line shows no check.
  final bool neverSaved;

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
        SetupStatusLine(status: status, dirty: dirty, neverSaved: neverSaved),
        const SizedBox(height: AppSpacing.s8),
        Row(
          children: [
            if (secondary != null) ...[
              Expanded(
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppSizes.control),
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
                  minimumSize: const Size.fromHeight(AppSizes.control),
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
  const SetupStatusLine({
    super.key,
    required this.status,
    this.dirty = false,
    this.neverSaved = false,
  });

  final String status;
  final bool dirty;

  /// Nothing is saved yet: no check beside the words.
  final bool neverSaved;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // The words say the state; the dot and check only repeat it.
    final color = dirty
        ? theme.colorScheme.onSurface
        : theme.colorScheme.onSurfaceVariant;
    return Semantics(
      liveRegion: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (dirty || !neverSaved) ...[
            ExcludeSemantics(
              child: Icon(
                dirty ? Icons.circle : Icons.check_circle_outline,
                size: dirty ? 8 : 16,
                color: color,
              ),
            ),
            const SizedBox(width: AppSpacing.s8),
          ],
          Flexible(
            child: Text(
              status,
              style: AppTypography.helper(theme).copyWith(
                color: color,
                fontWeight: dirty ? FontWeight.w600 : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
