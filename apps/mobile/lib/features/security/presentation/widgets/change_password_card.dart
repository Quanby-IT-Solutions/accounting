import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/domain/security_failure.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// A voluntary password change (AC1). The server decides; its rejection is
/// shown in its own words. After an answer, or a lost one, the session is
/// re-checked.
class ChangePasswordCard extends ConsumerStatefulWidget {
  const ChangePasswordCard({super.key, required this.enabled});

  /// False while access is being, or could not be, rechecked.
  final bool enabled;

  @override
  ConsumerState<ChangePasswordCard> createState() => _ChangePasswordCardState();
}

class _ChangePasswordCardState extends ConsumerState<ChangePasswordCard> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _show = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  bool get _canSubmit =>
      widget.enabled &&
      !_saving &&
      _current.text.isNotEmpty &&
      isPasswordValid(_next.text) &&
      _next.text == _confirm.text;

  Future<void> _submit() async {
    final user = ref.read(currentUserProvider);
    if (!_canSubmit || user == null) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _saving = true;
      _error = null;
    });
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref
          .read(securityRepositoryProvider)
          .changePassword(
            userId: user.id,
            currentPassword: _current.text,
            newPassword: _next.text,
            initiatedBy: user.name,
          );
      if (!mounted) return;
      _clear();
      messenger.showSnackBar(
        const SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text(
            'Your password was changed. Your other sessions were signed out.',
          ),
        ),
      );
      // The server may have ended this session too.
      ref.invalidate(securityOverviewProvider);
    } on DioException catch (error) {
      if (!mounted) return;
      final failure = passwordFailure(error);
      if (failure.unconfirmed) _clear();
      setState(() => _error = failure.message);
      if (failure.checkSession) ref.invalidate(securityOverviewProvider);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _clear() {
    _current.clear();
    _next.clear();
    _confirm.clear();
  }

  Widget _field(
    TextEditingController controller,
    String label,
    String hint, {
    String? errorText,
  }) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: TextField(
      controller: controller,
      obscureText: !_show,
      enableSuggestions: false,
      autocorrect: false,
      enabled: !_saving,
      autofillHints: [hint],
      onChanged: (_) => setState(() {}),
      decoration: InputDecoration(
        labelText: label,
        errorText: errorText,
        border: const OutlineInputBorder(),
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final mismatch = _confirm.text.isNotEmpty && _next.text != _confirm.text;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Change password',
                style: theme.textTheme.titleMedium,
              ),
            ),
            const SizedBox(height: 4),
            const Text('Changing it signs out your other sessions.'),
            _field(_current, 'Current password', AutofillHints.password),
            _field(_next, 'New password', AutofillHints.newPassword),
            _field(
              _confirm,
              'Confirm new password',
              AutofillHints.newPassword,
              errorText: mismatch ? 'The passwords do not match.' : null,
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Show passwords'),
              value: _show,
              onChanged: (value) => setState(() => _show = value),
            ),
            for (final check in passwordChecks(_next.text))
              Semantics(
                label: '${check.label}: ${check.met ? 'met' : 'not met'}',
                excludeSemantics: true,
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
            if (_error != null) ...[
              const SizedBox(height: 12),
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
            const SizedBox(height: 16),
            AppButton(
              onPressed: _canSubmit ? _submit : null,
              isLoading: _saving,
              child: const Text('Change password'),
            ),
          ],
        ),
      ),
    );
  }
}
