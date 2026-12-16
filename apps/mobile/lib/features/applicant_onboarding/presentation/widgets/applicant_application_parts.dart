import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_corrections.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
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

/// The reviewer's request for changes: what they marked, then their note in
/// their own words (it is the application's data, shown as the web shows it).
class ApplicantReviewNote extends StatelessWidget {
  const ApplicantReviewNote({
    super.key,
    required this.note,
    this.corrections = const [],
  });

  final String? note;

  /// In form order (RON-395).
  final List<ApplicantCorrection> corrections;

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
            for (final correction in corrections) ...[
              const SizedBox(height: AppSpacing.s4),
              Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: applicantCorrectionLabel(correction),
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    if (correction.remark case final remark?)
                      TextSpan(text: ': $remark'),
                  ],
                ),
                style: theme.textTheme.bodyMedium?.copyWith(color: ink),
              ),
            ],
            if (note case final note?) ...[
              const SizedBox(height: AppSpacing.s4),
              Text(
                note,
                style: theme.textTheme.bodyMedium?.copyWith(color: ink),
              ),
            ],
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

/// The business details by group (RON-374), in the form and in the review.
/// The contact group starts with the account email.
const applicantDetailGroups = [
  (title: 'Your business', fields: ['legalName', 'tradeName', 'address']),
  (
    title: 'Tax registration',
    fields: ['tin', 'branchCode', 'rdo', 'taxpayerSize'],
  ),
  (title: applicantContactGroup, fields: ['contactName', 'position', 'phone']),
];

const applicantContactGroup = 'Contact';

ApplicantField applicantFieldById(String id) =>
    applicantBusinessFields.firstWhere((field) => field.id == id);

/// A short group label over one hairline card.
class ApplicantGroup extends StatelessWidget {
  const ApplicantGroup({
    super.key,
    required this.title,
    required this.child,
    this.trailing,
  });

  final String title;
  final Widget child;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel(title, trailing: trailing),
        // Material, not a plain box: rows inside paint their ink on it.
        Material(
          color: AppSurfaces.cardFill(colors),
          shape: AppSurfaces.cardShape(colors),
          clipBehavior: Clip.antiAlias,
          child: child,
        ),
      ],
    );
  }
}

/// Where the upload of one document category stands (RON-374).
enum ApplicantDocumentState {
  missing('Missing', StatusTone.neutral),
  uploading('Uploading', StatusTone.outlined),

  /// The upload's answer was lost: neither uploaded nor failed (P08).
  unconfirmed('Not confirmed', StatusTone.outlined),
  uploaded('Uploaded', StatusTone.strong),
  failed('Upload failed', StatusTone.danger);

  const ApplicantDocumentState(this.label, this.tone);

  final String label;
  final StatusTone tone;
}

/// One document category: its status, its files with Remove, why the last
/// upload failed, and Add.
class ApplicantDocumentRow extends StatelessWidget {
  const ApplicantDocumentRow({
    super.key,
    required this.kind,
    required this.state,
    required this.documents,
    this.correction,
    this.error,
    this.onAdd,
    this.onRemove,
  });

  final ApplicantDocumentKind kind;
  final ApplicantDocumentState state;
  final List<ApplicantDocument> documents;

  /// The reviewer asked for another copy (RON-395).
  final ApplicantCorrection? correction;

  /// Why the last upload failed and what to do next.
  final String? error;

  /// Null: Add is disabled (busy, or the category or application is full).
  final VoidCallback? onAdd;

  /// Null: Remove is disabled.
  final ValueChanged<ApplicantDocument>? onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final remove = onRemove;
    final problem = error;
    // An optional document is not missing.
    final label = state == ApplicantDocumentState.missing && !kind.required
        ? 'Not added'
        : state.label;
    return Padding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.s16,
        AppSpacing.s16,
        AppSpacing.s8,
        AppSpacing.s4,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Padding(
            padding: const EdgeInsetsDirectional.only(end: AppSpacing.s8),
            child: Text(kind.title, style: AppTypography.rowTitle(theme)),
          ),
          const SizedBox(height: AppSpacing.s8),
          StatusPill(label, tone: state.tone),
          if (correction case final correction?)
            Padding(
              padding: const EdgeInsetsDirectional.only(
                top: AppSpacing.s8,
                end: AppSpacing.s8,
              ),
              child: ApplicantCorrectionMark(correction),
            ),
          if (problem != null) ...[
            const SizedBox(height: AppSpacing.s8),
            Padding(
              padding: const EdgeInsetsDirectional.only(end: AppSpacing.s8),
              child: Semantics(
                container: true,
                liveRegion: true,
                child: Text(problem, style: theme.textTheme.bodyMedium),
              ),
            ),
          ],
          for (final document in documents)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s4),
              child: Row(
                children: [
                  ExcludeSemantics(
                    child: Icon(
                      Icons.description_outlined,
                      size: 20,
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: Text(
                      document.name,
                      style: theme.textTheme.bodyMedium,
                    ),
                  ),
                  IconButton(
                    tooltip: 'Remove ${document.name}',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: remove == null ? null : () => remove(document),
                  ),
                ],
              ),
            ),
          TextButton.icon(
            style: TextButton.styleFrom(
              padding: const EdgeInsetsDirectional.only(end: AppSpacing.s16),
            ),
            onPressed: onAdd,
            icon: const Icon(Icons.add, size: 20),
            label: Text(
              'Add a file',
              semanticsLabel: 'Add a file, ${kind.title}',
            ),
          ),
          if (documents.length >= applicantDocumentMaxPerKind)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: Text(
                'This category has 3 files.',
                style: AppTypography.helper(theme),
              ),
            ),
        ],
      ),
    );
  }
}

/// What the application says, read-only: the details by group, then the
/// documents, as the web's `BusinessReview` (the account email and every
/// filled field). When [editable], each group has its own Edit; [twoColumns]
/// puts the groups side by side.
class ApplicantReview extends StatelessWidget {
  const ApplicantReview({
    super.key,
    required this.application,
    this.editable = false,
    this.onEditDetails,
    this.onEditDocuments,
    this.twoColumns = false,
  });

  final ApplicantApplication application;

  /// Shows the Edit actions; a null callback then disables them.
  final bool editable;
  final VoidCallback? onEditDetails;
  final VoidCallback? onEditDocuments;
  final bool twoColumns;

  Widget _group(String title, List<Widget> rows, VoidCallback? onEdit) =>
      ApplicantGroup(
        title: title,
        trailing: editable
            ? TextButton(
                onPressed: onEdit,
                child: Text('Edit', semanticsLabel: 'Edit, $title'),
              )
            : null,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (index, row) in rows.indexed) ...[
              if (index > 0) const Divider(indent: AppSpacing.s16),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.s16,
                  vertical: AppSpacing.s12,
                ),
                child: row,
              ),
            ],
          ],
        ),
      );

  List<Widget> _groups(BuildContext context) {
    final theme = Theme.of(context);
    final details = application.details;
    final categories = applicantCategoriesOf(details);
    final notes = applicantText(details, applicantNotesField.id);
    final groups = <Widget>[];
    for (final group in applicantDetailGroups) {
      final rows = [
        if (group.title == applicantContactGroup)
          FactRow('Account email', application.email),
        for (final field in group.fields.map(applicantFieldById))
          if (applicantText(details, field.id).isNotEmpty)
            FactRow(field.label, applicantText(details, field.id)),
      ];
      if (rows.isNotEmpty) {
        groups.add(_group(group.title, rows, onEditDetails));
      }
    }
    if (categories.isNotEmpty || notes.isNotEmpty) {
      groups.add(
        _group('About your business', [
          if (categories.isNotEmpty)
            FactRow('Business categories', categories.join(', ')),
          if (notes.isNotEmpty) FactRow(applicantNotesField.label, notes),
        ], onEditDetails),
      );
    }
    groups.add(
      _group('Documents', [
        for (final kind in ApplicantDocumentKind.values)
          if (application.documentsOf(kind).isNotEmpty)
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(kind.title, style: AppTypography.helper(theme)),
                for (final file in application.documentsOf(kind))
                  Padding(
                    padding: const EdgeInsets.only(top: AppSpacing.s4),
                    child: Text(file.name, style: theme.textTheme.bodyMedium),
                  ),
              ],
            ),
        if (application.documents.isEmpty)
          Text('No documents uploaded.', style: AppTypography.helper(theme)),
      ], onEditDocuments),
    );
    return groups;
  }

  static Widget _column(List<Widget> items) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      for (final (index, item) in items.indexed) ...[
        if (index > 0) const SizedBox(height: AppSpacing.s16),
        item,
      ],
    ],
  );

  /// Read, and focused, to its end before the next column.
  static Widget _side(List<Widget> items) => Expanded(
    child: FocusTraversalGroup(
      child: Semantics(
        container: true,
        explicitChildNodes: true,
        child: _column(items),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final groups = _groups(context);
    if (!twoColumns) return _column(groups);
    final half = groups.length ~/ 2;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _side(groups.sublist(0, half)),
        const SizedBox(width: AppSpacing.s16),
        _side(groups.sublist(half)),
      ],
    );
  }
}
