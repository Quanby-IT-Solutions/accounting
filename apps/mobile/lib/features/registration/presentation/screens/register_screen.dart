import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/core/legal/legal_links.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/features/registration/data/registration_repository.dart';
import 'package:mobile/features/registration/presentation/providers/registration_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

/// Creates an account from the app (ACC-4, M02).
///
/// The password rules are shown as hints only: the server decides, and its
/// rejection is shown in its own words, under the field it names.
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

  /// The server's words for each field, until that field is edited.
  Map<String, String> _fieldErrors = const {};
  final _fieldKeys = {
    for (final field in registrationFields) field: GlobalKey(),
  };
  final _focus = {for (final field in registrationFields) field: FocusNode()};

  /// Google's sheet is open or its token is being checked.
  bool _googleBusy = false;
  String? _googleError;

  Future<void> _handleGoogle() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _failure = null;
      _fieldErrors = const {};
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
    for (final node in _focus.values) {
      node.dispose();
    }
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
    setState(() {
      _failure = null;
      _fieldErrors = const {};
      _googleError = null;
    });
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
      if (!mounted) return;
      setState(() {
        _failure = failure;
        _fieldErrors = failure.fieldMessages;
      });
      _showFirstFieldError();
    }
  }

  void _showFirstFieldError() {
    for (final field in registrationFields) {
      if (!_fieldErrors.containsKey(field)) continue;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final target = _fieldKeys[field]?.currentContext;
        if (target != null) revealFirstError(target, focus: _focus[field]);
      });
      return;
    }
  }

  void _edited(String field) => setState(() {
    if (_fieldErrors.containsKey(field)) {
      _fieldErrors = {..._fieldErrors}..remove(field);
    }
  });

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
    final installed = ref.watch(installedAppProvider);
    final theme = Theme.of(context);
    final muted = theme.colorScheme.onSurfaceVariant;
    final failure = _failure;
    // A refusal that names fields is shown under them; only the rest is here.
    final formError = failure == null
        ? null
        : failure.fieldMessages.isEmpty
        ? registrationFailureMessage(failure)
        : failure.formMessage;
    final mismatch =
        _confirm.text.isNotEmpty && _confirm.text != _password.text;
    final offerSignIn =
        failure?.reason == RegistrationFailureReason.emailTaken ||
        failure?.reason == RegistrationFailureReason.unconfirmed;
    void toggle() => setState(() => _hidePassword = !_hidePassword);

    // The one main action: in the card, and pinned over the keyboard while
    // it is up, unless that would leave no room for the field being typed.
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final pinned =
        keyboard > 0 &&
        MediaQuery.sizeOf(context).height - keyboard >=
            SectionedFormLayout.compactHeight;
    final action = AppButton(
      onPressed: _complete && !busy ? _submit : null,
      isLoading: saving,
      child: const Text('Create account'),
    );

    return PopScope(
      // Back returns to sign-in, and waits while the account is being created.
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !saving) _goToSignIn();
      },
      // RON-373: the pair of sign-in (mockup 01): the logo, one card with the
      // heading, the fields and the action, and the quiet links under it.
      child: AuthShell(
        showAssistant: true,
        appBar: authBar(
          leading: BackButton(onPressed: saving ? null : _goToSignIn),
          // Beside the back arrow, on the bar's row.
          actions: [
            IconButton(
              tooltip: publicInfoTitle,
              icon: const Icon(LucideIcons.circleQuestionMark),
              onPressed: () => context.push(PublicInfoRoutes.hub),
            ),
            const SizedBox(width: AppSpacing.s8),
          ],
        ),
        footer: pinned
            ? StickyActionBar(
                // As wide as the card above it.
                child: ContentWidth.bar(
                  maxWidth: authMaxWidth + AppSpacing.s16,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s8,
                    ),
                    child: action,
                  ),
                ),
              )
            : null,
        children: [
          const Center(child: BrandLogo()),
          const SizedBox(height: AppSpacing.s16),
          AuthCard(
            framed: true,
            children: [
              const AuthHeading(
                'Create your account',
                subtitle: 'You’ll sign in with this email and password.',
              ),
              const SizedBox(height: AppSpacing.s24),
              AuthField(
                key: _fieldKeys['name'],
                controller: _name,
                focusNode: _focus['name'],
                label: 'Full name',
                hint: 'Enter your full name',
                enabled: !saving,
                capitalization: TextCapitalization.words,
                autofillHints: const [AutofillHints.name],
                onChanged: (_) => _edited('name'),
                errorText: _fieldErrors['name'],
              ),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                key: _fieldKeys['email'],
                controller: _email,
                focusNode: _focus['email'],
                label: 'Email address',
                hint: 'you@company.com',
                enabled: !saving,
                keyboardType: TextInputType.emailAddress,
                autofillHints: const [AutofillHints.email],
                onChanged: (_) => _edited('email'),
                errorText: _fieldErrors['email'],
              ),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                key: _fieldKeys['password'],
                controller: _password,
                focusNode: _focus['password'],
                label: 'Password',
                hint: 'Create a password',
                enabled: !saving,
                hidden: _hidePassword,
                onToggleHidden: toggle,
                toggleNoun: 'password',
                autofillHints: const [AutofillHints.newPassword],
                onChanged: (_) => _edited('password'),
                errorText: _fieldErrors['password'],
                // The server may name several rules at once.
                errorMaxLines: 12,
              ),
              // The rules sit under the field they describe.
              const SizedBox(height: AppSpacing.s8),
              PasswordChecklist(password: _password.text),
              const SizedBox(height: AppSpacing.s16),
              AuthField(
                controller: _confirm,
                label: 'Confirm password',
                hint: 'Re-enter your password',
                enabled: !saving,
                hidden: _hidePassword,
                // Its own name, so a screen reader tells the two apart.
                onToggleHidden: toggle,
                toggleNoun: 'confirm password',
                autofillHints: const [AutofillHints.newPassword],
                action: TextInputAction.done,
                onChanged: (_) => setState(() {}),
                onSubmitted: (_) => _submit(),
                errorText: mismatch ? 'The passwords do not match.' : null,
              ),
              if (formError != null) ...[
                const SizedBox(height: AppSpacing.s16),
                AuthError(formError),
              ],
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
              if (!pinned) ...[const SizedBox(height: AppSpacing.s24), action],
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
            ],
          ),
          const SizedBox(height: AppSpacing.s16),
          // The mirror of sign-in's "New here?": the same way back as the
          // arrow.
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'Already have an account?',
                style: theme.textTheme.bodyMedium?.copyWith(color: muted),
              ),
              TextButton(
                style: authLinkStyle,
                onPressed: saving ? null : _goToSignIn,
                child: const Text('Sign in'),
              ),
            ],
          ),
          // STR-3: the notice beside the data the form collects. Its two links
          // are the screen's Privacy and Terms, so they are not repeated.
          Wrap(
            alignment: WrapAlignment.center,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                'By creating an account you agree to the',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodySmall?.copyWith(color: muted),
              ),
              const LegalLink(LegalPage.terms),
              Text(
                'and',
                style: theme.textTheme.bodySmall?.copyWith(color: muted),
              ),
              const LegalLink(LegalPage.privacyPolicy),
            ],
          ),
          if (installed != null)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.s8),
              child: Text(
                'Version ${installed.label}',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodySmall?.copyWith(color: muted),
              ),
            ),
        ],
      ),
    );
  }
}
