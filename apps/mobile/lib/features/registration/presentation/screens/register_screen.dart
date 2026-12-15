import 'package:mobile/core/theme/app_styles.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/features/registration/data/registration_repository.dart';
import 'package:mobile/features/registration/presentation/providers/registration_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Creates an account from the app (ACC-4, M02).
///
/// The password rules are shown as hints only: the server decides, and its
/// rejection is shown in its own words.
class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _hidePassword = true;
  RegistrationFailure? _failure;

  /// Google's sheet is open or its token is being checked.
  bool _googleBusy = false;
  String? _googleError;

  Future<void> _handleGoogle() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _failure = null;
      _googleError = null;
      _googleBusy = true;
    });
    final message = await continueWithGoogle(ref);
    if (!mounted) return;
    setState(() {
      _googleBusy = false;
      _googleError = message;
    });
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool get _complete =>
      _name.text.trim().isNotEmpty &&
      _email.text.trim().isNotEmpty &&
      _password.text.isNotEmpty &&
      _confirm.text == _password.text;

  Future<void> _submit() async {
    if (!_complete || ref.read(registrationProvider)) return;
    FocusScope.of(context).unfocus();
    setState(() => _failure = null);
    try {
      final outcome = await ref
          .read(registrationProvider.notifier)
          .submit(
            name: _name.text.trim(),
            email: _email.text.trim(),
            password: _password.text,
          );
      if (outcome == RegistrationOutcome.signInNeeded && mounted) {
        context.go(AppRoutes.login);
      }
    } on RegistrationFailure catch (failure) {
      if (mounted) setState(() => _failure = failure);
    }
  }

  void _goToSignIn({bool keepEmail = false}) {
    final email = _email.text.trim();
    if (keepEmail && email.isNotEmpty) {
      ref.read(signInPrefillProvider.notifier).set(email, created: false);
    }
    context.go(AppRoutes.login);
  }

  @override
  Widget build(BuildContext context) {
    final saving = ref.watch(registrationProvider);
    final busy = saving || _googleBusy;
    final googleAvailable = ref.watch(googleIdTokenSourceProvider) != null;
    final googleError = _googleError;
    final theme = Theme.of(context);
    final failure = _failure;
    final mismatch =
        _confirm.text.isNotEmpty && _confirm.text != _password.text;
    final offerSignIn =
        failure?.reason == RegistrationFailureReason.emailTaken ||
        failure?.reason == RegistrationFailureReason.unconfirmed;
    void edited(String _) => setState(() {});
    void toggle() => setState(() => _hidePassword = !_hidePassword);

    return PopScope(
      // Back returns to sign-in, and waits while the account is being created.
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !saving) _goToSignIn();
      },
      // UIUX-P5: the sign-in template (Wise's sign-up steps): the heading
      // and one sentence, the fields 16 apart, the rules under the password.
      child: AuthShell(
        appBar: authBar(
          leading: BackButton(onPressed: saving ? null : _goToSignIn),
        ),
        children: [
          const AuthHeading(
            'Create your account',
            subtitle: 'You’ll sign in with this email and password.',
          ),
          const SizedBox(height: AppSpacing.s32),
          AuthCard(
            children: [
              AuthField(
                controller: _name,
                label: 'Name',
                enabled: !saving,
                capitalization: TextCapitalization.words,
                autofillHints: const [AutofillHints.name],
                onChanged: edited,
              ),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                controller: _email,
                label: 'Email',
                enabled: !saving,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                onChanged: edited,
              ),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                controller: _password,
                label: 'Password',
                enabled: !saving,
                hidden: _hidePassword,
                onToggleHidden: toggle,
                toggleNoun: 'password',
                autofillHints: const [AutofillHints.newPassword],
                onChanged: edited,
              ),
              // The rules sit under the field they describe.
              const SizedBox(height: AppSpacing.s8),
              PasswordChecklist(password: _password.text),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                controller: _confirm,
                label: 'Confirm password',
                enabled: !saving,
                hidden: _hidePassword,
                autofillHints: const [AutofillHints.newPassword],
                action: TextInputAction.done,
                onChanged: edited,
                onSubmitted: (_) => _submit(),
                errorText: mismatch ? 'The passwords do not match.' : null,
              ),
              if (failure != null) ...[
                const SizedBox(height: AppSpacing.s16),
                AuthError(registrationFailureMessage(failure)),
                if (offerSignIn)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: TextButton(
                      style: authLinkStyle,
                      onPressed: saving
                          ? null
                          : () => _goToSignIn(keepEmail: true),
                      child: const Text('Go to sign in'),
                    ),
                  ),
              ],
            ],
          ),
          const SizedBox(height: AppSpacing.s24),
          AppButton(
            onPressed: _complete && !busy ? _submit : null,
            isLoading: saving,
            child: const Text('Create account'),
          ),
          // The web's register page offers Google too.
          if (googleAvailable) ...[
            const SizedBox(height: AppSpacing.s16),
            const OrDivider(),
            const SizedBox(height: AppSpacing.s16),
            GoogleSignInButton(
              onPressed: busy ? null : _handleGoogle,
              isLoading: _googleBusy,
            ),
            if (googleError != null) ...[
              const SizedBox(height: AppSpacing.s16),
              AuthError(googleError),
            ],
          ],
          const SizedBox(height: AppSpacing.s8),
          // STR-3: the notice beside the data the form collects.
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'By creating an account you agree to the',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const LegalLink(LegalPage.terms),
              Text(
                'and',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              const LegalLink(LegalPage.privacyPolicy),
            ],
          ),
          const SizedBox(height: AppSpacing.s8),
          // The mirror of sign-in's "New here?": the same way back as the
          // arrow.
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Already have an account?',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
              TextButton(
                style: authLinkStyle,
                onPressed: saving ? null : _goToSignIn,
                child: const Text('Sign in'),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
