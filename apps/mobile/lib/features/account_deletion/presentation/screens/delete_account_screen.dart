import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_repository.dart';
import 'package:mobile/features/account_deletion/data/account_deletion_request.dart';
import 'package:mobile/features/account_deletion/presentation/providers/account_deletion_providers.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Path of [DeleteAccountScreen], opened from the Account destination.
const deleteAccountRoute = '/more/account/delete';

/// What the app tells the user before they confirm (ACC-5, PRD D2).
const deleteAccountExplanation = [
  'Your login is closed: it is suspended and you are signed out on every '
      'device. Your company’s administrators are told, and only an '
      'administrator can reactivate it.',
  'Invoice records are kept. Issued invoices and their PDFs, payments, credit '
      'memos and the audit trail stay, with your name on the work you did.',
  'Why: BIR rules require the business that issued an invoice to keep its '
      'records. They can’t be erased with your login.',
  'The data this app keeps on this phone is removed.',
];

/// "Delete my account" (ACC-5): explains what is kept, asks for the user's
/// own email and current password, and confirms once more before sending.
class DeleteAccountScreen extends ConsumerStatefulWidget {
  const DeleteAccountScreen({super.key});

  @override
  ConsumerState<DeleteAccountScreen> createState() =>
      _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends ConsumerState<DeleteAccountScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _hidePassword = true;

  /// From the first tap to the answer: the button and fields are off.
  bool _busy = false;

  /// While the request is in flight (not while the dialog is open).
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final user = ref.read(currentUserProvider);
    if (_busy || user == null) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    final deletion = ref.read(accountDeletionProvider);
    final request = AccountDeletionRequest(
      email: _email.text.trim(),
      password: _password.text,
    );
    try {
      final unsynced = await deletion.unsyncedCount(user.id);
      if (!mounted) return;
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => _ConfirmDialog(unsynced: unsynced),
      );
      if (confirmed != true || !mounted) return;
      setState(() => _sending = true);
      await deletion.request(userId: user.id, request: request);
    } on AccountDeletionFailure catch (failure) {
      if (mounted) setState(() => _error = failure.message);
    } finally {
      if (mounted) setState(() => _busy = _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final access = ref.watch(accessProvider);
    final current = access.value;
    final Widget body;
    if (current == null) {
      body = access.hasError
          ? StateView(
              viewStateForError(access.error),
              onRetry: () => ref.invalidate(accessProvider),
            )
          : const StateView(ViewState.loading);
    } else {
      final availability = actionAvailability(
        current,
        Capability.accountProfileManage,
        revalidation: ref.watch(resumeRevalidationProvider),
      );
      body = availability == ActionAvailability.hidden
          ? const StateView(ViewState.denied)
          : _form(context, availability);
    }
    return Scaffold(
      appBar: const AppCompactHeader.sub(title: 'Delete my account'),
      body: SafeArea(child: body),
    );
  }

  Widget _form(BuildContext context, ActionAvailability availability) {
    final theme = Theme.of(context);
    final email = ref.watch(currentUserProvider)?.email ?? '';
    final canSubmit =
        availability == ActionAvailability.enabled &&
        !_busy &&
        email.isNotEmpty &&
        _email.text.trim() == email &&
        _password.text.isNotEmpty;
    final colors = theme.colorScheme;
    final error = _error;
    // UIUX-P5: what happens first, then what must be true, each as a row
    // that changes icon and words; the destructive action is last.
    return ActionFooterLayout(
      actions: [
        AppButton(
          onPressed: canSubmit ? _submit : null,
          isLoading: _sending,
          isDestructive: true,
          child: const Text('Delete my account'),
        ),
      ],
      builder: (context, inline) => SingleChildScrollView(
        padding: AppLayout.scrollPadding(
          context,
          const EdgeInsets.all(AppSpacing.s16),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // What is kept, before anything can be typed.
            Material(
              color: colors.errorContainer,
              borderRadius: AppRadii.cardRadius,
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    ExcludeSemantics(
                      child: Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: Icon(
                          Icons.warning_amber_rounded,
                          size: 28,
                          color: colors.onErrorContainer,
                        ),
                      ),
                    ),
                    for (final paragraph in deleteAccountExplanation) ...[
                      const SizedBox(height: AppSpacing.s12),
                      Text(
                        paragraph,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: colors.onErrorContainer,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            const AppGroupLabel('Confirm it’s you'),
            FormSection(
              title: 'Your sign-in details',
              description:
                  'To confirm, type your email ($email) and your current '
                  'password.',
              children: [
                TextField(
                  key: const Key('delete-account-email'),
                  controller: _email,
                  enabled: !_busy,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autocorrect: false,
                  enableSuggestions: false,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(labelText: 'Your email'),
                ),
                TextField(
                  key: const Key('delete-account-password'),
                  controller: _password,
                  enabled: !_busy,
                  obscureText: _hidePassword,
                  autofillHints: const [AutofillHints.password],
                  textInputAction: TextInputAction.done,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    labelText: 'Current password',
                    suffixIcon: IconButton(
                      tooltip: _hidePassword
                          ? 'Show password'
                          : 'Hide password',
                      icon: Icon(
                        _hidePassword ? Icons.visibility_off : Icons.visibility,
                      ),
                      onPressed: () =>
                          setState(() => _hidePassword = !_hidePassword),
                    ),
                  ),
                ),
                // What must be true before the button works.
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    RequirementRow(
                      label: 'The email is the one you sign in with',
                      met: email.isNotEmpty && _email.text.trim() == email,
                    ),
                    RequirementRow(
                      label: 'Your current password is entered',
                      met: _password.text.isNotEmpty,
                    ),
                  ],
                ),
              ],
            ),
            if (error != null) ...[
              const SizedBox(height: AppSpacing.s16),
              FormErrorBanner(message: error),
            ],
            if (disabledReason(availability) case final reason?) ...[
              const SizedBox(height: AppSpacing.s16),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  ExcludeSemantics(
                    child: Icon(
                      Icons.lock_outline,
                      size: 20,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: AppSpacing.s8),
                  Expanded(
                    child: Text(reason, style: theme.textTheme.bodyMedium),
                  ),
                ],
              ),
            ],
            ...inline,
          ],
        ),
      ),
    );
  }
}

/// The last step. Warns about work the server has not confirmed (PRD D3):
/// nothing is discarded without this answer.
class _ConfirmDialog extends StatelessWidget {
  const _ConfirmDialog({required this.unsynced});

  /// `null`: it could not be checked.
  final int? unsynced;

  @override
  Widget build(BuildContext context) {
    final warning = switch (unsynced) {
      null =>
        'This phone could not check for work the server has not confirmed. '
            'Any such work will be removed.',
      0 => null,
      1 =>
        '1 change on this phone has not been confirmed by the server. It will '
            'be removed. Check the invoice register first if you are unsure it '
            'was saved.',
      final count =>
        '$count changes on this phone have not been confirmed by the server. '
            'They will be removed. Check the invoice register first if you are '
            'unsure they were saved.',
    };
    return AlertDialog(
      title: const Text('Delete your account?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (warning != null) ...[
            Text(
              warning,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
            const SizedBox(height: 12),
          ],
          const Text('You will be signed out and cannot sign in again.'),
        ],
      ),
      scrollable: true,
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('Cancel'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(context).pop(true),
          child: const Text('Delete account'),
        ),
      ],
    );
  }
}
