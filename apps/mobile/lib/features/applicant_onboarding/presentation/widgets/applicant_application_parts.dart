import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// The pill tone of each application status: a word and an icon, never
/// colour alone.
StatusTone applicantStatusTone(ApplicantStatus status) => switch (status) {
  ApplicantStatus.draft => StatusTone.neutral,
  ApplicantStatus.submitted => StatusTone.outlined,
  ApplicantStatus.changesRequested => StatusTone.outlined,
  ApplicantStatus.approved => StatusTone.strong,
};

/// "Status" and the status pill (the web's "Status: Draft").
class ApplicantStatusLine extends StatelessWidget {
  const ApplicantStatusLine({super.key, required this.status});

  final ApplicantStatus status;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    label: 'Status, ${status.label}',
    excludeSemantics: true,
    child: Row(
      children: [
        Text('Status', style: Theme.of(context).textTheme.bodyMedium),
        const SizedBox(width: AppSpacing.s8),
        Flexible(
          child: StatusPill(status.label, tone: applicantStatusTone(status)),
        ),
      ],
    ),
  );
}

/// The reviewer's request for changes, in their own words (it is the
/// application's data, shown as the web shows it).
class ApplicantReviewNote extends StatelessWidget {
  const ApplicantReviewNote({super.key, required this.note});

  final String note;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.caution,
    );
    return Semantics(
      container: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Changes requested by our team',
              style: theme.textTheme.titleSmall?.copyWith(color: ink),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(note, style: theme.textTheme.bodyMedium?.copyWith(color: ink)),
          ],
        ),
      ),
    );
  }
}

/// A change whose answer was lost: neutral, never red. Check again re-reads
/// the application; Try again (only once the re-read found it unchanged)
/// sends the same change with the same key.
class ApplicantUnconfirmedNotice extends StatelessWidget {
  const ApplicantUnconfirmedNotice({
    super.key,
    required this.checking,
    required this.canResend,
    required this.onCheck,
    required this.onResend,
  });

  final bool checking;
  final bool canResend;
  final VoidCallback? onCheck;
  final VoidCallback onResend;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(
      theme.colorScheme,
      StatusHue.neutral,
    );
    final message = checking
        ? 'Checking your saved application…'
        : canResend
        ? 'Your application doesn’t show this change yet. Try again '
              'sends the same change.'
        : 'We couldn’t check your saved application. Check again when '
              'you’re online.';
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'We couldn’t confirm that change',
              style: theme.textTheme.titleSmall?.copyWith(color: ink),
            ),
            const SizedBox(height: AppSpacing.s4),
            Text(
              message,
              style: theme.textTheme.bodyMedium?.copyWith(color: ink),
            ),
            const SizedBox(height: AppSpacing.s8),
            Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                OutlinedButton(
                  onPressed: onCheck,
                  child: const Text('Check again'),
                ),
                if (canResend)
                  FilledButton(
                    onPressed: onResend,
                    child: const Text('Try again'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// One document category: its files and, while the application can be
/// changed, Add and Remove.
class ApplicantDocumentGroup extends StatelessWidget {
  const ApplicantDocumentGroup({
    super.key,
    required this.kind,
    required this.documents,
    this.showRequirement = false,
    this.onAdd,
    this.onRemove,
  });

  final ApplicantDocumentKind kind;
  final List<ApplicantDocument> documents;
  final bool showRequirement;

  /// Null: Add is disabled (busy, or the category or application is full).
  final VoidCallback? onAdd;
  final ValueChanged<ApplicantDocument>? onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final remove = onRemove;
    return GroupedListCard(
      title: kind.title,
      footer: showRequirement
          ? (kind.required ? 'Required' : 'Optional')
          : null,
      dividerIndent: AppSpacing.s16,
      children: [
        for (final document in documents)
          ListTile(
            leading: const AppAvatar(icon: Icons.description_outlined),
            title: Text(document.name),
            trailing: remove == null && !showRequirement
                ? null
                : IconButton(
                    tooltip: 'Remove ${document.name}',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: remove == null ? null : () => remove(document),
                  ),
          ),
        if (showRequirement)
          ListTile(
            leading: const AppAvatar(icon: Icons.add),
            title: const Text('Add a file'),
            subtitle: documents.length >= applicantDocumentMaxPerKind
                ? Text(
                    'This category has 3 files.',
                    style: AppTypography.helper(theme),
                  )
                : null,
            enabled: onAdd != null,
            onTap: onAdd,
          ),
      ],
    );
  }
}

/// The saved details, as the web's `BusinessReview`: the account email and
/// every filled field.
class ApplicantDetailsReview extends StatelessWidget {
  const ApplicantDetailsReview({super.key, required this.application});

  final ApplicantApplication application;

  @override
  Widget build(BuildContext context) {
    final details = application.details;
    final categories = applicantCategoriesOf(details);
    final notes = applicantText(details, applicantNotesField.id);
    final rows = <Widget>[
      FactRow('Account email', application.email),
      for (final field in applicantBusinessFields)
        if (applicantText(details, field.id).isNotEmpty)
          FactRow(field.label, applicantText(details, field.id)),
      if (categories.isNotEmpty)
        FactRow('Business categories', categories.join(', ')),
      if (notes.isNotEmpty) FactRow(applicantNotesField.label, notes),
    ];
    return GroupedListCard(
      title: 'Business details',
      children: [
        for (final row in rows)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s12,
            ),
            child: row,
          ),
      ],
    );
  }
}

/// The saved documents by category, only the categories that have one.
class ApplicantDocumentsReview extends StatelessWidget {
  const ApplicantDocumentsReview({super.key, required this.application});

  final ApplicantApplication application;

  @override
  Widget build(BuildContext context) {
    final kinds = ApplicantDocumentKind.values
        .where((kind) => application.documentsOf(kind).isNotEmpty)
        .toList();
    if (kinds.isEmpty) {
      return Text(
        'No documents uploaded.',
        style: AppTypography.helper(Theme.of(context)),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final kind in kinds) ...[
          if (kind != kinds.first) const SizedBox(height: AppSpacing.s16),
          ApplicantDocumentGroup(
            kind: kind,
            documents: application.documentsOf(kind),
          ),
        ],
      ],
    );
  }
}
