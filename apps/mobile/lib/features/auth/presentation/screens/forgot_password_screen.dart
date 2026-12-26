import 'package:mobile/core/theme/app_styles.dart';
import 'package:flutter/material.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/presentation/utils/password_recovery_message.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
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
    final error = _error;
    // UIUX-P5: the sign-in template. Only the back arrow in the bar, the
    // heading and one sentence, the field, one action.
    return AuthShell(
      showAssistant: true,
      appBar: authBar(leading: BackButton(onPressed: _back)),
      children: _sent
          ? [
              const AuthStatus(
                icon: Icons.mark_email_read_outlined,
                title: 'Check your email',
                message: resetRequestedMessage,
                detail:
                    'The link works once and expires after 15 minutes. '
                    'Open it on this phone.',
              ),
              const SizedBox(height: AppSpacing.s32),
              AppButton(onPressed: _back, child: const Text('Back to sign in')),
            ]
          : [
              const AuthHeading(
                'Forgot password',
                subtitle:
                    'Enter your account email and we will send a link to '
                    'set a new password.',
              ),
              const SizedBox(height: AppSpacing.s32),
              AuthCard(
                children: [
                  AuthField(
                    controller: _email,
                    label: 'Email',
                    hint: 'you@company.com',
                    enabled: !_sending,
                    keyboardType: TextInputType.emailAddress,
                    autofillHints: const [AutofillHints.email],
                    action: TextInputAction.done,
                    onChanged: (_) => setState(() {}),
                    onSubmitted: (_) => _submit(),
                  ),
                  if (error != null) ...[
                    const SizedBox(height: AppSpacing.s16),
                    AuthError(error),
                  ],
                ],
              ),
              const SizedBox(height: AppSpacing.s24),
              AppButton(
                onPressed: _canSubmit ? _submit : null,
                isLoading: _sending,
                child: const Text('Send reset link'),
              ),
              const SizedBox(height: AppSpacing.s8),
              TextButton(
                style: authLinkStyle,
                onPressed: _back,
                child: const Text('Back to sign in'),
              ),
              TextButton(
                style: authLinkStyle,
                onPressed: () => context.push(PublicInfoRoutes.contact),
                child: const Text('Contact support'),
              ),
            ],
    );
  }
}
