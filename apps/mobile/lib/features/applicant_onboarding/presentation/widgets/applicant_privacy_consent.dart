import 'package:flutter/material.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/public_info/data/public_info_content.dart';
import 'package:mobile/features/public_info/presentation/public_info_widgets.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

/// The web's words (`marketing-onboarding-consent.tsx`).
const applicantPolicyScroll = 'Scroll to the end to continue.';
const applicantPolicyEnd = 'You’ve reached the end.';
const applicantPolicyAgree = 'I’ve read and agree';
const applicantConsentUnreadHint =
    'Open the privacy policy and scroll to the end to check this box.';
const applicantConsentReadHint = 'Check the box to submit your application.';
const applicantConsentAgreedHint =
    'Thank you. You can now submit your application.';

/// The web's consent checkbox, required before submitting (RON-397). It can
/// be checked only after the policy was scrolled to its end: until then a tap
/// opens the policy. A separate 48 dp link opens it too, so tapping the words
/// never also ticks the box.
class ApplicantPrivacyConsent extends StatelessWidget {
  const ApplicantPrivacyConsent({
    super.key,
    required this.agreed,
    required this.read,
    required this.onAgreedChange,
    required this.onRead,
    this.error,
  });

  final bool agreed;

  /// The applicant has reached the end of the policy.
  final bool read;

  /// Null: the form is locked.
  final ValueChanged<bool>? onAgreedChange;
  final VoidCallback onRead;
  final String? error;

  Future<void> _open(BuildContext context) async {
    final accepted = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => ApplicantPolicyReader(
          policy: MarketingContent.instance.privacy,
          read: read,
          onReachEnd: onRead,
        ),
      ),
    );
    if (accepted == true && context.mounted) onAgreedChange?.call(true);
  }

  @override
  Widget build(BuildContext context) {
    final change = onAgreedChange;
    final problem = error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          controlAffinity: ListTileControlAffinity.leading,
          value: agreed,
          onChanged: change == null
              ? null
              : (checked) => read ? change(checked == true) : _open(context),
          title: const Text(
            '$applicantConsentBefore$applicantConsentLink'
            '$applicantConsentAfter',
          ),
          subtitle: Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s4),
            child: Text(
              agreed
                  ? applicantConsentAgreedHint
                  : read
                  ? applicantConsentReadHint
                  : applicantConsentUnreadHint,
            ),
          ),
        ),
        if (problem != null) AuthError(problem),
        TextButton(
          style: authLinkStyle,
          onPressed: change == null ? null : () => _open(context),
          child: Text(MarketingContent.instance.privacy.title),
        ),
      ],
    );
  }
}

/// The whole policy over the form. Pops true only for "I’ve read and agree",
/// which is on once the end was on the screen.
class ApplicantPolicyReader extends StatefulWidget {
  const ApplicantPolicyReader({
    super.key,
    required this.policy,
    required this.read,
    required this.onReachEnd,
  });

  final LegalCopy policy;

  /// Already read to the end earlier.
  final bool read;

  /// Called once, when the end is first on the screen.
  final VoidCallback onReachEnd;

  @override
  State<ApplicantPolicyReader> createState() => _ApplicantPolicyReaderState();
}

class _ApplicantPolicyReaderState extends State<ApplicantPolicyReader> {
  late bool _read = widget.read;

  /// Also told of the first layout, so a policy that fits counts as read.
  bool _measure(ScrollMetrics metrics) {
    // The space under the last line is not text.
    if (!_read && metrics.extentAfter <= AppSpacing.s24) {
      setState(() => _read = true);
      widget.onReachEnd();
    }
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final policy = widget.policy;
    return CentredPage(
      child: Scaffold(
        appBar: AppCompactHeader.sub(
          title: policy.title,
          leading: CloseButton(onPressed: () => Navigator.pop(context)),
        ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: NotificationListener<ScrollMetricsNotification>(
                onNotification: (change) => _measure(change.metrics),
                child: NotificationListener<ScrollNotification>(
                  onNotification: (change) => _measure(change.metrics),
                  child: Scrollbar(
                    // Built whole, so its end is where it really is.
                    child: SingleChildScrollView(
                      primary: true,
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.s16,
                        AppSpacing.s8,
                        AppSpacing.s16,
                        AppSpacing.s24,
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            policy.updated,
                            style: AppTypography.helper(theme),
                          ),
                          for (final section in policy.sections)
                            ..._section(theme, section),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            StickyActionBar(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Semantics(
                    liveRegion: true,
                    container: true,
                    child: Text(
                      _read ? applicantPolicyEnd : applicantPolicyScroll,
                      style: AppTypography.helper(theme),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  FilledButton(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(AppSizes.control),
                    ),
                    onPressed: _read
                        ? () => Navigator.pop(context, true)
                        : null,
                    child: const Text(
                      applicantPolicyAgree,
                      textAlign: TextAlign.center,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _section(ThemeData theme, LegalSection section) => [
    const SizedBox(height: AppSpacing.s24),
    Semantics(
      header: true,
      child: Text(section.title, style: AppTypography.sectionTitle(theme)),
    ),
    for (final paragraph in section.paragraphs) ...[
      const SizedBox(height: AppSpacing.s8),
      LinkedText(infoInline(paragraph)),
    ],
    for (final item in section.items) ...[
      const SizedBox(height: AppSpacing.s8),
      Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(child: Text('•', style: theme.textTheme.bodyMedium)),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: LinkedText(infoInline(item))),
        ],
      ),
    ],
  ];
}
