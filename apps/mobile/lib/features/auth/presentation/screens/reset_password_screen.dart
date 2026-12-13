import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/auth/data/password_recovery_repository.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/password_recovery_message.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Finishes a password reset from the emailed link (ACC-3).
///
/// [email] and [token] come from the link. The email is shown so the person
/// knows which account they are resetting; neither proves anything until the
/// server accepts the token.
class ResetPasswordScreen extends ConsumerStatefulWidget {
  const ResetPasswordScreen({
    super.key,
    required this.email,
    required this.token,
  });

  final String email;
  final String token;

  @override
  ConsumerState<ResetPasswordScreen> createState() =>
      _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends ConsumerState<ResetPasswordScreen> {
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _hidden = true;
  bool _saving = false;
  bool _done = false;
  PasswordRecoveryFailure? _failure;

  @override
  void dispose() {
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool get _matches => _next.text == _confirm.text;

  bool get _canSubmit => !_saving && isPasswordValid(_next.text) && _matches;

  Future<void> _submit() async {
    if (!_canSubmit) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _failure = null;
    });
    try {
      await ref
          .read(passwordRecoveryRepositoryProvider)
          .completeReset(
            email: widget.email,
            token: widget.token,
            newPassword: _next.text,
          );
      if (!mounted) return;
      _next.clear();
      _confirm.clear();
      setState(() => _done = true);
    } on PasswordRecoveryFailure catch (failure) {
      if (mounted) setState(() => _failure = failure);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  /// A reset ends the account's sessions, so a signed-in phone asks the server
  /// first. The router then shows sign-in, or home for a session that stands.
  Future<void> _leave() async {
    final router = GoRouter.of(context);
    await ref.read(authStateProvider.notifier).renewIfDue();
    router.go('/login');
  }

  Widget _passwordField(
    TextEditingController controller,
    String label, {
    TextInputAction action = TextInputAction.next,
    String? errorText,
  }) => TextField(
    controller: controller,
    obscureText: _hidden,
    enabled: !_saving,
    autofillHints: const [AutofillHints.newPassword],
    textInputAction: action,
    onChanged: (_) => setState(() {}),
    onSubmitted: action == TextInputAction.done ? (_) => _submit() : null,
    decoration: InputDecoration(
      labelText: label,
      errorText: errorText,
      border: const OutlineInputBorder(),
      suffixIcon: IconButton(
        tooltip: _hidden ? 'Show passwords' : 'Hide passwords',
        icon: Icon(_hidden ? Icons.visibility_off : Icons.visibility),
        onPressed: () => setState(() => _hidden = !_hidden),
      ),
    ),
  );

  List<Widget> _requestNewLink() => [
    AppButton(
      onPressed: () => context.go('/forgot-password', extra: widget.email),
      child: const Text('Request a new link'),
    ),
    const SizedBox(height: 8),
    TextButton(
      style: authLinkStyle,
      onPressed: _leave,
      child: const Text('Back to sign in'),
    ),
  ];

  List<Widget> _form(ThemeData theme) {
    final failure = _failure;
    final mismatch = _confirm.text.isNotEmpty && !_matches;
    return [
      AuthCard(
        children: [
          Text(
            'Set a new password for ${widget.email}.',
            style: theme.textTheme.bodyLarge,
          ),
          const SizedBox(height: 16),
          _passwordField(_next, 'New password'),
          const SizedBox(height: 12),
          PasswordChecklist(password: _next.text),
          const SizedBox(height: 16),
          _passwordField(
            _confirm,
            'Confirm new password',
            action: TextInputAction.done,
            errorText: mismatch ? 'The passwords do not match.' : null,
          ),
          if (failure != null) ...[
            const SizedBox(height: 12),
            AuthError(resetCompletionFailureMessage(failure)),
          ],
        ],
      ),
      const SizedBox(height: 16),
      AppButton(
        onPressed: _canSubmit ? _submit : null,
        isLoading: _saving,
        child: const Text('Save new password'),
      ),
      const SizedBox(height: 8),
      TextButton(
        style: authLinkStyle,
        onPressed: _saving ? null : _leave,
        child: const Text('Back to sign in'),
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final List<Widget> children;
    if (_done) {
      children = [
        Semantics(
          liveRegion: true,
          child: Text(
            'Your password has been reset. Sign in with the new password.',
            style: theme.textTheme.titleMedium,
          ),
        ),
        const SizedBox(height: 24),
        AppButton(onPressed: _leave, child: const Text('Continue')),
      ];
    } else if (widget.email.isEmpty || widget.token.isEmpty) {
      children = [
        Text(
          'This reset link is incomplete. Request a new one.',
          style: theme.textTheme.bodyLarge,
        ),
        const SizedBox(height: 24),
        ..._requestNewLink(),
      ];
    } else if (_failure?.reason == PasswordRecoveryFailureReason.linkInvalid) {
      children = [
        Semantics(
          liveRegion: true,
          child: Text(
            resetCompletionFailureMessage(_failure!),
            style: theme.textTheme.bodyLarge,
          ),
        ),
        const SizedBox(height: 24),
        ..._requestNewLink(),
      ];
    } else {
      children = _form(theme);
    }

    return AuthShell(
      appBar: const AppCompactHeader.sub(
        title: 'Reset password',
        implyLeading: false,
      ),
      children: children,
    );
  }
}
