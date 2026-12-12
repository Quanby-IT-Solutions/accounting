import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The older forms' line when fields are marked (spec 2.7). Only used when
/// at least one field is truly in error.
const highlightedFieldsMessage = 'Not saved. Check the highlighted field(s).';

/// The banner copy rule (spec 2.7): "highlighted" only when a field is
/// marked; otherwise the server's own reason after "Not saved.".
String formErrorBannerCopy({
  required int fieldErrorCount,
  String? serverMessage,
}) {
  if (fieldErrorCount > 0) return highlightedFieldsMessage;
  final reason = serverMessage?.trim();
  if (reason == null || reason.isEmpty) {
    return 'Not saved. Your entries are kept. Try again.';
  }
  return reason.startsWith('Not saved.') ? reason : 'Not saved. $reason';
}

/// The in-flow error banner at the top of a form (spec 2.7):
/// errorContainer, alert icon, a live region, and Show (48 dp) that jumps
/// to the first error.
class FormErrorBanner extends StatelessWidget {
  const FormErrorBanner({super.key, required this.message, this.onShow});

  final String message;

  /// Scrolls to and focuses the first field in error; hides Show when null.
  final VoidCallback? onShow;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        decoration: BoxDecoration(
          color: colors.errorContainer,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Row(
          children: [
            ExcludeSemantics(
              child: Icon(Icons.error_outline, color: colors.onErrorContainer),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: colors.onErrorContainer,
                ),
              ),
            ),
            if (onShow != null)
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  foregroundColor: colors.onErrorContainer,
                ),
                onPressed: onShow,
                child: const Text('Show'),
              ),
          ],
        ),
      ),
    );
  }
}

/// Scrolls [field] into view under any pinned header (alignment 0.1) and
/// focuses it (spec 2.7, UIUX P4).
Future<void> revealFirstError(BuildContext field, {FocusNode? focus}) async {
  await Scrollable.ensureVisible(
    field,
    alignment: 0.1,
    duration: AppMotion.of(field, AppMotion.durationStandard),
  );
  focus?.requestFocus();
}
