import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/utils/password_recovery_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Requests a password reset email (ACC-3).
///
/// An accepted request always shows [resetRequestedMessage]: the app never
/// says whether the account exists.
class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key, this.initialEmail});

  /// What was typed on the sign-in or reset screen. A prefill only.
  final String? initialEmail;

  @override
  ConsumerState<ForgotPasswordScreen> createState() =>
      _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  late final _email = TextEditingController(text: widget.initialEmail);
  bool _sending = false;
  bool _sent = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  bool get _canSubmit =>
      !_sending &&
      RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(_email.text.trim());

  Future<void> _submit() async {
    if (!_canSubmit) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await ref
          .read(passwordRecoveryRepositoryProvider)
          .requestReset(_email.text.trim());
      if (mounted) setState(() => _sent = true);
    } on PasswordRecoveryFailure catch (failure) {
      if (mounted) {
        setState(() => _error = resetRequestFailureMessage(failure));
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _back() => context.canPop() ? context.pop() : context.go('/login');

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Forgot password'),
        leading: BackButton(onPressed: _back),
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: _sent
                ? [
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        resetRequestedMessage,
                        style: theme.textTheme.titleMedium,
                      ),
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'The link works once and expires after 15 minutes. '
                      'Open it on this phone.',
                    ),
                    const SizedBox(height: 24),
                    AppButton(
                      onPressed: _back,
                      child: const Text('Back to sign in'),
                    ),
                  ]
                : [
                    Text(
                      'Enter your account email and we will send a link to '
                      'set a new password.',
                      style: theme.textTheme.bodyLarge,
                    ),
                    const SizedBox(height: 24),
                    TextField(
                      controller: _email,
                      enabled: !_sending,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: const [AutofillHints.email],
                      autocorrect: false,
                      textInputAction: TextInputAction.done,
                      onChanged: (_) => setState(() {}),
                      onSubmitted: (_) => _submit(),
                      decoration: const InputDecoration(
                        labelText: 'Email',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 16),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          _error!,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.error,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    AppButton(
                      onPressed: _canSubmit ? _submit : null,
                      isLoading: _sending,
                      child: const Text('Send reset link'),
                    ),
                  ],
          ),
        ),
      ),
    );
  }
}
