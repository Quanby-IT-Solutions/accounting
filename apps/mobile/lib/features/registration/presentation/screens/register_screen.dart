import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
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

  Widget _field({
    required TextEditingController controller,
    required String label,
    required List<String> autofillHints,
    required bool enabled,
    TextInputType? keyboardType,
    TextCapitalization capitalization = TextCapitalization.none,
    bool obscure = false,
    bool last = false,
    Widget? suffixIcon,
    String? errorText,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: TextField(
        controller: controller,
        enabled: enabled,
        obscureText: obscure,
        keyboardType: keyboardType,
        textCapitalization: capitalization,
        autocorrect: false,
        autofillHints: autofillHints,
        textInputAction: last ? TextInputAction.done : TextInputAction.next,
        onChanged: (_) => setState(() {}),
        onSubmitted: last ? (_) => _submit() : null,
        decoration: InputDecoration(
          labelText: label,
          errorText: errorText,
          border: const OutlineInputBorder(),
          suffixIcon: suffixIcon,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final saving = ref.watch(registrationProvider);
    final failure = _failure;
    final mismatch =
        _confirm.text.isNotEmpty && _confirm.text != _password.text;
    final offerSignIn =
        failure?.reason == RegistrationFailureReason.emailTaken ||
        failure?.reason == RegistrationFailureReason.unconfirmed;

    return PopScope(
      // Back returns to sign-in, and waits while the account is being created.
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !saving) _goToSignIn();
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Create account'),
          leading: BackButton(onPressed: saving ? null : _goToSignIn),
        ),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: AutofillGroup(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _field(
                    controller: _name,
                    label: 'Name',
                    enabled: !saving,
                    capitalization: TextCapitalization.words,
                    autofillHints: const [AutofillHints.name],
                  ),
                  _field(
                    controller: _email,
                    label: 'Email',
                    enabled: !saving,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.email],
                  ),
                  _field(
                    controller: _password,
                    label: 'Password',
                    enabled: !saving,
                    obscure: _hidePassword,
                    autofillHints: const [AutofillHints.newPassword],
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
                  for (final check in passwordChecks(_password.text))
                    Semantics(
                      label: '${check.label}: ${check.met ? 'met' : 'not met'}',
                      excludeSemantics: true,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 2),
                        child: Row(
                          children: [
                            Icon(
                              check.met
                                  ? Icons.check_circle
                                  : Icons.radio_button_unchecked,
                              size: 18,
                              color: check.met
                                  ? theme.colorScheme.primary
                                  : theme.colorScheme.outline,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                check.label,
                                style: theme.textTheme.bodySmall,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  const SizedBox(height: 16),
                  _field(
                    controller: _confirm,
                    label: 'Confirm password',
                    enabled: !saving,
                    obscure: _hidePassword,
                    last: true,
                    autofillHints: const [AutofillHints.newPassword],
                    errorText: mismatch ? 'The passwords do not match.' : null,
                  ),
                  if (failure != null) ...[
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        registrationFailureMessage(failure),
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.error,
                        ),
                      ),
                    ),
                    if (offerSignIn)
                      TextButton(
                        onPressed: saving
                            ? null
                            : () => _goToSignIn(keepEmail: true),
                        child: const Text('Go to sign in'),
                      ),
                    const SizedBox(height: 16),
                  ],
                  AppButton(
                    onPressed: _complete && !saving ? _submit : null,
                    isLoading: saving,
                    child: const Text('Create account'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
