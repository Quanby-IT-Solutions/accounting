import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';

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

/// The in-flow error banner at the top of a form (spec 2.7; UIUX-P5): an
/// alert icon and the words on the danger wash, a live region, and Show
/// (48 dp) that jumps to the first error.
class FormErrorBanner extends StatelessWidget {
  const FormErrorBanner({super.key, required this.message, this.onShow});

  final String message;

  /// Scrolls to and focuses the first field in error; hides Show when null.
  final VoidCallback? onShow;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (wash, ink) = BrandColors.status(theme.colorScheme, StatusHue.danger);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        constraints: const BoxConstraints(minHeight: AppSizes.control),
        padding: EdgeInsets.fromLTRB(
          AppSpacing.s16,
          AppSpacing.s4,
          onShow == null ? AppSpacing.s16 : AppSpacing.s4,
          AppSpacing.s4,
        ),
        decoration: BoxDecoration(
          color: wash,
          borderRadius: AppRadii.fieldRadius,
        ),
        child: Row(
          children: [
            ExcludeSemantics(
              child: Icon(Icons.error_outline, size: 20, color: ink),
            ),
            const SizedBox(width: AppSpacing.s12),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: AppSpacing.s8),
                child: Text(
                  message,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: ink,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
            if (onShow != null)
              TextButton(
                style: TextButton.styleFrom(
                  minimumSize: const Size(48, 48),
                  foregroundColor: ink,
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
