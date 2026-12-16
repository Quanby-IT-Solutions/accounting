import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/onboarding_review.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/admin/presentation/system_overview_screen.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_detail_screen.dart';
import 'package:mobile/features/offline/presentation/offline_widgets.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// The review queue inside the shell (Setup → Onboarding Applications), for a
/// platform administrator the server lets review. A dedicated reviewer has
/// no workspace and uses `/onboarding-review` instead.
const onboardingApplicationsPath = '/more/onboarding-applications';

/// The web's rule: a dedicated reviewer, or `canReviewOnboarding`.
class ReviewerGate extends ConsumerWidget {
  const ReviewerGate({
    super.key,
    required this.builder,
    this.denied = const StateView(ViewState.denied),
  });

  final WidgetBuilder builder;

  /// What any other account sees.
  final Widget denied;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      ref.watch(currentUserProvider)?.isOnboardingAdmin == true
      ? builder(context)
      : AdminGate(
          allowed: (facts) => facts.canReviewOnboarding,
          denied: denied,
          builder: builder,
        );
}

StatusTone _tone(ApplicantStatus status) => switch (status) {
  ApplicantStatus.draft => StatusTone.neutral,
  ApplicantStatus.submitted => StatusTone.outlined,
  ApplicantStatus.changesRequested => StatusTone.accent,
  ApplicantStatus.approved => StatusTone.info,
};

/// RON-321: the applications, newest page first, as the server pages them.
class OnboardingApplicationsScreen extends StatelessWidget {
  const OnboardingApplicationsScreen({
    super.key,
    this.basePath = onboardingApplicationsPath,
    this.signOut = false,
  });

  final String basePath;

  /// Offered to a dedicated reviewer, who has no other screen.
  final bool signOut;

  @override
  Widget build(BuildContext context) => ReviewerGate(
    builder: (_) => _Queue(basePath: basePath, signOut: signOut),
  );
}

class _Queue extends ConsumerStatefulWidget {
  const _Queue({required this.basePath, required this.signOut});

  final String basePath;
  final bool signOut;

  @override
  ConsumerState<_Queue> createState() => _QueueState();
}

class _QueueState extends ConsumerState<_Queue> {
  final _cursors = <String?>[null];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cursor = _cursors.last;
    final queue = ref.watch(reviewQueueProvider(cursor));
    final next = queue.value?.nextCursor;

    return RefreshIndicator(
      onRefresh: () => ref.refresh(reviewQueueProvider(cursor).future),
      child: ListView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.fromLTRB(16, 16, 16, 32),
        ),
        children: [
          if (widget.signOut) const SystemAdminEntry(), // RON-368
          Text(
            'Review submitted documents, request corrections, or approve '
            'access to an accounting workspace.',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              AdminAction(
                label: 'Refresh',
                icon: Icons.refresh,
                onPressed: queue.isLoading
                    ? null
                    : () => ref.invalidate(reviewQueueProvider(cursor)),
              ),
              // RON-367: the branch requests, for the same reviewers.
              AdminAction(
                label: 'Branch requests',
                icon: Icons.storefront_outlined,
                onPressed: () => context.go('${widget.basePath}/branches'),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.s12),
          ...queue.when(
            skipLoadingOnRefresh: false,
            loading: () => [const StateView(ViewState.loading)],
            error: (error, _) => [
              StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(reviewQueueProvider(cursor)),
              ),
            ],
            data: (data) => [
              if (data.items.isEmpty)
                const AppEmptyState(
                  kind: EmptyKind.noData,
                  message: 'No applications to review yet.',
                )
              else
                GroupedListCard(
                  children: [
                    for (final entry in data.items)
                      _QueueRow(
                        entry: entry,
                        onTap: () => context.go(
                          '${widget.basePath}/'
                          '${Uri.encodeComponent(entry.userId)}',
                        ),
                      ),
                  ],
                ),
            ],
          ),
          if (_cursors.length > 1 || next != null) ...[
            const SizedBox(height: AppSpacing.s12),
            Wrap(
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                AdminAction(
                  label: 'Previous',
                  icon: Icons.chevron_left,
                  onPressed: _cursors.length == 1
                      ? null
                      : () => setState(_cursors.removeLast),
                ),
                AdminAction(
                  label: 'Next',
                  icon: Icons.chevron_right,
                  onPressed: next == null
                      ? null
                      : () => setState(() => _cursors.add(next)),
                ),
              ],
            ),
          ],
          if (widget.signOut) ...[
            const SizedBox(height: AppSpacing.s32),
            OutlinedButton(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.control),
              ),
              onPressed: () => signOutWithDraftCheck(context, ref),
              child: const Text('Sign out'),
            ),
          ],
        ],
      ),
    );
  }
}

class _QueueRow extends StatelessWidget {
  const _QueueRow({required this.entry, required this.onTap});

  final ReviewEntry entry;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final submitted = entry.submittedAt;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(entry.title, style: AppTypography.rowTitle(theme)),
            Text(entry.email, style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s8),
            StatusPill(
              reviewStatusLabels[entry.status]!,
              tone: _tone(entry.status),
            ),
            if (submitted != null) ...[
              const SizedBox(height: AppSpacing.s4),
              Text(
                '${formatManilaInstant(submitted)} (Manila)',
                style: AppTypography.helper(theme),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// One application: its details, private documents and the decision.
class ApplicationReviewScreen extends StatelessWidget {
  const ApplicationReviewScreen({
    super.key,
    required this.userId,
    this.basePath = onboardingApplicationsPath,
  });

  final String userId;
  final String basePath;

  @override
  Widget build(BuildContext context) => ReviewerGate(
    builder: (_) => _Review(userId: userId, basePath: basePath),
  );
}

class _Review extends ConsumerStatefulWidget {
  const _Review({required this.userId, required this.basePath});

  final String userId;
  final String basePath;

  @override
  ConsumerState<_Review> createState() => _ReviewState();
}

class _ReviewState extends ConsumerState<_Review> {
  final _writes = AdminWrites();
  final _note = TextEditingController();
  String? _notice;
  bool _failed = false;
  bool _busy = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _reload() => ref.invalidate(reviewApplicationProvider(widget.userId));

  Future<void> _decide(ApplicantApplication application, bool approve) async {
    if (approve) {
      final confirmed = await confirmAdminAction(
        context,
        title: 'Approve application?',
        message:
            'This approves ${application.details['legalName'] ?? application.name} '
            'and creates its workspace.',
        action: 'Approve and create workspace',
      );
      if (!confirmed || !mounted) return;
    }
    final note = _note.text.trim();
    final body = <String, Object?>{
      'version': application.version,
      'decision': approve ? 'approve' : 'request_changes',
      if (note.isNotEmpty) 'note': note,
    };
    setState(() {
      _busy = true;
      _notice = null;
    });
    final repository = ref.read(onboardingReviewRepositoryProvider);
    final outcome = await _writes.send(
      WriteOperation.onboardingDecide,
      {'userId': widget.userId, ...body},
      (options) => repository.decide(widget.userId, body, options),
    );
    if (!mounted) return;
    final done = outcome == AdminWriteOutcome.done;
    setState(() {
      _busy = false;
      _failed = !done;
      _notice = done
          ? approve
                ? 'Application approved and workspace created.'
                : 'Corrections requested.'
          : outcome == AdminWriteOutcome.unknown
          ? 'The decision could not be confirmed. Refresh the application '
                'before trying again.'
          : adminFailureMessage(
              outcome,
              conflict:
                  'This application changed. Refresh it before deciding '
                  'again.',
            );
    });
    if (done) {
      _note.clear();
      ref.invalidate(reviewQueueProvider);
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final review = ref.watch(reviewApplicationProvider(widget.userId));
    final paused = adminPausedReason(ref);
    final notice = _notice;

    return ListView(
      padding: AppLayout.scrollPadding(
        context,
        const EdgeInsets.fromLTRB(16, 16, 16, 32),
      ),
      children: [
        if (notice != null) ...[
          AdminNotice(notice, failed: _failed),
          if (_failed) ...[
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: AdminAction(
                label: 'Refresh application',
                icon: Icons.refresh,
                onPressed: () {
                  setState(() => _notice = null);
                  _reload();
                },
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
          ],
        ],
        if (paused != null) AdminNotice(paused, failed: true),
        ...review.when(
          skipLoadingOnRefresh: false,
          loading: () => [const StateView(ViewState.loading)],
          error: (error, _) => [
            StateView(viewStateForError(error), onRetry: _reload),
          ],
          data: (application) => _body(theme, application, paused != null),
        ),
      ],
    );
  }

  List<Widget> _body(
    ThemeData theme,
    ApplicantApplication application,
    bool paused,
  ) {
    final legalName = applicantText(application.details, 'legalName');
    final note = application.reviewNote;
    final locked = _busy || paused;
    return [
      Text(
        legalName.isEmpty ? application.name : legalName,
        style: AppTypography.sectionTitle(theme),
      ),
      const SizedBox(height: AppSpacing.s8),
      Align(
        alignment: AlignmentDirectional.centerStart,
        child: StatusPill(
          reviewStatusLabels[application.status]!,
          tone: _tone(application.status),
        ),
      ),
      const SizedBox(height: AppSpacing.s8),
      Text(application.email, style: AppTypography.helper(theme)),
      const SizedBox(height: AppSpacing.s12),
      for (final entry in reviewDetailLabels.entries)
        if (_detail(application, entry.key) case final value
            when value.isNotEmpty)
          FactRow(entry.value, value),
      const SizedBox(height: AppSpacing.s24),
      if (application.status == ApplicantStatus.changesRequested)
        Text(
          'Documents will be available when the applicant resubmits.',
          style: AppTypography.helper(theme),
        )
      else
        GroupedListCard(
          title: 'Private documents',
          children: [
            for (final document in application.documents)
              ListTile(
                leading: const Icon(Icons.description_outlined),
                title: Text(reviewDocumentLabels[document.kind]!),
                subtitle: Text(document.name),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.go(
                  '${widget.basePath}/'
                  '${Uri.encodeComponent(widget.userId)}'
                  '/documents/${Uri.encodeComponent(document.id)}',
                ),
              ),
          ],
        ),
      if (note != null) ...[
        const SizedBox(height: AppSpacing.s16),
        OfflineFactsCard([('Previous review note', note)]),
      ],
      if (application.status == ApplicantStatus.submitted) ...[
        const SizedBox(height: AppSpacing.s24),
        TextField(
          controller: _note,
          enabled: !locked,
          maxLength: 1000,
          minLines: 3,
          maxLines: 8,
          decoration: const InputDecoration(
            labelText: 'Note to the applicant',
            hintText: 'Describe the corrections needed',
          ),
          onChanged: (_) => setState(() {}),
        ),
        const SizedBox(height: AppSpacing.s8),
        FilledButton(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
          ),
          onPressed: locked ? null : () => _decide(application, true),
          child: Text(
            _busy ? 'Recording decision…' : 'Approve and create workspace',
            textAlign: TextAlign.center,
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        OutlinedButton(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(AppSizes.control),
          ),
          onPressed: locked || _note.text.trim().isEmpty
              ? null
              : () => _decide(application, false),
          child: const Text('Request corrections'),
        ),
      ],
    ];
  }

  static String _detail(ApplicantApplication application, String key) =>
      key == 'categories'
      ? applicantCategoriesOf(application.details).join(', ')
      : applicantText(application.details, key);
}

/// One private document, shown from memory: a PDF as its pages, with share
/// and print (the web's download), an image as itself.
class ApplicantDocumentScreen extends StatelessWidget {
  const ApplicantDocumentScreen({
    super.key,
    required this.userId,
    required this.documentId,
  });

  final String userId;
  final String documentId;

  @override
  Widget build(BuildContext context) => ReviewerGate(
    builder: (_) => _Document(userId: userId, documentId: documentId),
  );
}

class _Document extends ConsumerWidget {
  const _Document({required this.userId, required this.documentId});

  final String userId;
  final String documentId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final application = ref.watch(reviewApplicationProvider(userId));
    final key = (userId: userId, documentId: documentId);
    final data = application.value;
    if (data == null) {
      return application.hasError
          ? StateView(
              viewStateForError(application.error),
              onRetry: () => ref.invalidate(reviewApplicationProvider(userId)),
            )
          : const StateView(ViewState.loading);
    }
    final document = data.documents
        .where((d) => d.id == documentId)
        .firstOrNull;
    // The web offers no download while corrections are pending.
    if (document == null || data.status == ApplicantStatus.changesRequested) {
      return const StateView(
        ViewState.empty,
        title: 'Document not found',
        message: 'This document isn’t in the application.',
      );
    }
    return ref
        .watch(reviewDocumentProvider(key))
        .when(
          loading: () => const StateView(ViewState.loading),
          error: (error, _) => StateView(
            viewStateForError(error),
            onRetry: () => ref.invalidate(reviewDocumentProvider(key)),
          ),
          data: (bytes) {
            if (document.mimeType == ApplicantDocumentType.pdf.mime) {
              final pdf = ref.read(pdfPlatformProvider);
              return Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(AppSpacing.s16),
                    child: OfflinePdfActions(
                      onShare: () => pdf.share(bytes, document.name),
                      onPrint: () => pdf.print(bytes, document.name),
                    ),
                  ),
                  Expanded(child: PdfPages(bytes: bytes)),
                ],
              );
            }
            return InteractiveViewer(
              maxScale: 6,
              child: Center(
                child: Image.memory(
                  bytes,
                  semanticLabel: reviewDocumentLabels[document.kind],
                  errorBuilder: (_, _, _) => const StateView(
                    ViewState.failed,
                    message: 'This image could not be shown.',
                  ),
                ),
              ),
            );
          },
        );
  }
}
