import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';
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
  }) {
    return TextField(
      controller: controller,
      obscureText: hidden,
      enabled: !_saving,
      autofillHints: autofillHints,
      textInputAction: action,
      onChanged: (_) => setState(() {}),
      onSubmitted: action == TextInputAction.done ? (_) => _submit() : null,
      decoration: InputDecoration(
        labelText: label,
        errorText: errorText,
        border: const OutlineInputBorder(),
        suffixIcon: IconButton(
          tooltip: hidden ? 'Show $label' : 'Hide $label',
          icon: Icon(hidden ? Icons.visibility_off : Icons.visibility),
          onPressed: onToggle,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final checks = passwordChecks(_next.text);
    final mismatch = _confirm.text.isNotEmpty && !_matches;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Set a new password'),
        automaticallyImplyLeading: false,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: AutofillGroup(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Your administrator requires a new password before you '
                  'continue. Enter the password you signed in with, then '
                  'choose a new one.',
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: 24),
                _passwordField(
                  controller: _current,
                  label: 'Current password',
                  hidden: _hideCurrent,
                  onToggle: () => setState(() => _hideCurrent = !_hideCurrent),
                  autofillHints: const [AutofillHints.password],
                ),
                const SizedBox(height: 16),
                _passwordField(
                  controller: _next,
                  label: 'New password',
                  hidden: _hideNext,
                  onToggle: () => setState(() => _hideNext = !_hideNext),
                  autofillHints: const [AutofillHints.newPassword],
                ),
                const SizedBox(height: 12),
                for (final check in checks)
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
                _passwordField(
                  controller: _confirm,
                  label: 'Confirm new password',
                  hidden: _hideConfirm,
                  onToggle: () => setState(() => _hideConfirm = !_hideConfirm),
                  autofillHints: const [AutofillHints.newPassword],
                  action: TextInputAction.done,
                  errorText: mismatch ? 'The passwords do not match.' : null,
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
                  isLoading: _saving,
                  child: const Text('Save new password'),
                ),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: _saving
                      ? null
                      : () => signOutWithDraftCheck(context, ref),
                  child: const Text('Sign out'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
