import 'package:mobile/core/theme/app_styles.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';

/// The required password change before any protected work (ACC-2, M02).
///
/// The router shows only this screen while the server's
/// `mustChangePassword` is set. The policy from
/// `packages/contracts/src/password-policy.ts` is shown live; the server
/// still decides and its rejections (policy, breach, history, wrong current
/// password) are shown in its own words.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() =>
      _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _hideCurrent = true;
  bool _hideNext = true;
  bool _hideConfirm = true;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool get _matches => _next.text == _confirm.text;

  bool get _canSubmit =>
      !_saving &&
      _current.text.isNotEmpty &&
      isPasswordValid(_next.text) &&
      _confirm.text.isNotEmpty &&
      _matches;

  Future<void> _submit() async {
    if (!_canSubmit) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      // Success re-checks the session; the router continues by itself.
      await ref
          .read(authStateProvider.notifier)
          .completeRequiredPasswordChange(
            currentPassword: _current.text,
            newPassword: _next.text,
          );
    } on PasswordChangeFailure catch (failure) {
      if (!mounted) return;
      setState(() => _error = passwordChangeFailureMessage(failure));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _passwordField({
    required TextEditingController controller,
    required String label,
    required bool hidden,
    required VoidCallback onToggle,
    required List<String> autofillHints,
    TextInputAction action = TextInputAction.next,
    String? errorText,
    String? helperText,
  }) => AuthField(
    controller: controller,
    label: label,
    hidden: hidden,
    onToggleHidden: onToggle,
    enabled: !_saving,
    autofillHints: autofillHints,
    action: action,
    onChanged: (_) => setState(() {}),
    onSubmitted: action == TextInputAction.done ? (_) => _submit() : null,
    errorText: errorText,
    helperText: helperText,
  );

  @override
  Widget build(BuildContext context) {
    final mismatch = _confirm.text.isNotEmpty && !_matches;
    final error = _error;

    // UIUX-P5: the sign-in template. No way back in the bar: the only exit
    // is Sign out, under the one action.
    return Scaffold(
      appBar: authBar(implyLeading: false),
      body: SafeArea(
        child: ActionFooterLayout(
          actions: [
            AppButton(
              onPressed: _canSubmit ? _submit : null,
              isLoading: _saving,
              child: const Text('Save new password'),
            ),
            const SizedBox(height: AppSpacing.s4),
            TextButton(
              style: authLinkStyle,
              onPressed: _saving
                  ? null
                  : () => signOutWithDraftCheck(context, ref),
              child: const Text('Sign out'),
            ),
          ],
          builder: (context, inline) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.s24,
              AppSpacing.s8,
              AppSpacing.s24,
              AppSpacing.s24,
            ),
            child: Align(
              alignment: Alignment.topCenter,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: authMaxWidth),
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const AuthHeading(
                        'Set a new password',
                        subtitle:
                            'Your administrator requires a new password '
                            'before you continue.',
                      ),
                      const SizedBox(height: AppSpacing.s32),
                      _passwordField(
                        controller: _current,
                        label: 'Current password',
                        hidden: _hideCurrent,
                        onToggle: () =>
                            setState(() => _hideCurrent = !_hideCurrent),
                        autofillHints: const [AutofillHints.password],
                        helperText: 'The password you signed in with.',
                      ),
                      const SizedBox(height: AppSpacing.s16),
                      _passwordField(
                        controller: _next,
                        label: 'New password',
                        hidden: _hideNext,
                        onToggle: () => setState(() => _hideNext = !_hideNext),
                        autofillHints: const [AutofillHints.newPassword],
                      ),
                      // The rules sit under the field they describe.
                      const SizedBox(height: AppSpacing.s8),
                      PasswordChecklist(password: _next.text),
                      const SizedBox(height: AppSpacing.s16),
                      _passwordField(
                        controller: _confirm,
                        label: 'Confirm new password',
                        hidden: _hideConfirm,
                        onToggle: () =>
                            setState(() => _hideConfirm = !_hideConfirm),
                        autofillHints: const [AutofillHints.newPassword],
                        action: TextInputAction.done,
                        errorText: mismatch
                            ? 'The passwords do not match.'
                            : null,
                      ),
                      if (error != null) ...[
                        const SizedBox(height: AppSpacing.s16),
                        AuthError(error),
                      ],
                      ...inline,
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
