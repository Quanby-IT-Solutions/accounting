import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/domain/security_failure.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/auth/presentation/widgets/password_checklist.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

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
  }) => TextField(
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
      errorMaxLines: 3,
    ),
  );

  @override
  Widget build(BuildContext context) {
    final mismatch = _confirm.text.isNotEmpty && _next.text != _confirm.text;
    final error = _error;
    // UIUX-P5: what it does under the title, the rules under the field
    // they describe, the error as an icon and words.
    return FormSection(
      title: 'Change password',
      description: 'Changing it signs out your other sessions.',
      children: [
        _field(_current, 'Current password', AutofillHints.password),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _field(_next, 'New password', AutofillHints.newPassword),
            const SizedBox(height: AppSpacing.s8),
            PasswordChecklist(password: _next.text),
          ],
        ),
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
        if (error != null) FormErrorBanner(message: error),
        AppButton(
          onPressed: _canSubmit ? _submit : null,
          isLoading: _saving,
          child: const Text('Change password'),
        ),
      ],
    );
  }
}
