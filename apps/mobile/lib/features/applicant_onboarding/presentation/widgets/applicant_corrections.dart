import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';

/// The web's words (`marketing-onboarding-corrections.tsx`).
const applicantCorrectionsLead =
    'Our team reviewed your application. Please correct the following, then '
    'submit it again.';
const applicantNoteLead =
    'Our team reviewed your application. Please read the note below, then '
    'submit it again.';
const applicantCorrectionsSaved = 'Your other details and documents are saved.';
const applicantNeedsCorrection = 'Needs correction.';

/// Opens by itself on a returned application (RON-395), so the applicant
/// sees what to correct before the form. True when they chose the button.
Future<bool> showApplicantCorrections(
  BuildContext context, {
  required List<ApplicantCorrection> corrections,
  required String? note,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) {
        final theme = Theme.of(context);
        final (fill, ink) = BrandColors.status(
          theme.colorScheme,
          StatusHue.caution,
        );
        return AlertDialog(
          // The words scroll at large text; the button stays in place.
          scrollable: true,
          icon: ExcludeSemantics(
            child: CircleAvatar(
              radius: AppSizes.avatar / 2,
              backgroundColor: fill,
              child: Icon(Icons.warning_amber_rounded, color: ink),
            ),
          ),
          title: const Text('Your application needs corrections'),
          content: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                corrections.isEmpty
                    ? applicantNoteLead
                    : applicantCorrectionsLead,
              ),
              for (final correction in corrections) ...[
                const SizedBox(height: AppSpacing.s12),
                Text(
                  applicantCorrectionLabel(correction),
                  style: AppTypography.rowTitle(theme),
                ),
                if (correction.remark case final remark?) Text(remark),
              ],
              if (note != null) ...[
                const SizedBox(height: AppSpacing.s16),
                if (corrections.isNotEmpty)
                  Text(
                    'Note from our team',
                    style: AppTypography.rowTitle(theme),
                  ),
                Text(note),
              ],
              const SizedBox(height: AppSpacing.s16),
              Text(
                applicantCorrectionsSaved,
                style: AppTypography.helper(theme),
              ),
            ],
          ),
          actions: [
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(AppSizes.controlSmall),
                ),
                onPressed: () => Navigator.pop(context, true),
                child: Text(
                  corrections.isEmpty
                      ? 'Update my application'
                      : 'Start correcting',
                  textAlign: TextAlign.center,
                ),
              ),
            ),
          ],
        );
      },
    ) ??
    false;

/// "Needs correction." and the remark, beside the field or document it is
/// about: an icon and words on the caution wash.
class ApplicantCorrectionMark extends StatelessWidget {
  ApplicantCorrectionMark(this.correction)
    : super(key: ValueKey('applicant-correction-${correction.item}'));

  final ApplicantCorrection correction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.caution,
    );
    final remark = correction.remark;
    return Container(
      padding: const EdgeInsets.all(AppSpacing.s8),
      decoration: BoxDecoration(
        color: fill,
        borderRadius: AppRadii.smallRadius,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Icon(Icons.warning_amber_rounded, size: 20, color: ink),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(
            child: Text.rich(
              TextSpan(
                children: [
                  const TextSpan(
                    text: applicantNeedsCorrection,
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  if (remark != null) TextSpan(text: ' $remark'),
                ],
              ),
              style: theme.textTheme.bodyMedium?.copyWith(color: ink),
            ),
          ),
        ],
      ),
    );
  }
}

/// The details in the order this form shows them.
final _detailOrder = [
  for (final group in applicantDetailGroups) ...group.fields,
  applicantCategoriesItem,
  applicantNotesField.id,
];

/// Whether [correction] is about the first step; anything else is on
/// Documents, as on the web.
bool isApplicantDetailCorrection(ApplicantCorrection correction) =>
    _detailOrder.contains(correction.item);

/// What to correct in the order the form shows it: business details first,
/// then documents (the web's `sortCorrections`).
List<ApplicantCorrection> applicantCorrectionsInOrder(
  ApplicantApplication application,
) {
  int position(ApplicantCorrection correction) {
    final detail = _detailOrder.indexOf(correction.item);
    if (detail >= 0) return detail;
    final kind = ApplicantDocumentKind.parse(correction.item);
    return _detailOrder.length +
        (kind?.index ?? ApplicantDocumentKind.values.length);
  }

  return [...application.corrections]
    ..sort((a, b) => position(a).compareTo(position(b)));
}

/// The web's `correctionLabel`: the form's own words for the item.
String applicantCorrectionLabel(ApplicantCorrection correction) {
  final item = correction.item;
  if (item == applicantCategoriesItem) return applicantCategoriesLabel;
  for (final field in [...applicantBusinessFields, applicantNotesField]) {
    if (field.id == item) return field.label;
  }
  final kind = ApplicantDocumentKind.parse(item);
  if (kind != null) return kind.title;
  // An item this version doesn't know is still named, as on the web.
  final words = item.replaceAll('-', ' ');
  return words[0].toUpperCase() + words.substring(1);
}
