import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/screens/two_factor_screen.dart';
import 'package:mobile/features/security/data/security_repository.dart';
import 'package:mobile/features/security/domain/security_failure.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// Email two-factor on or off (AC2, AC3). Both need an emailed code first;
/// turning it off also needs the current password, which the server checks.
class TwoFactorCard extends ConsumerStatefulWidget {
  const TwoFactorCard({super.key, required this.isOn, required this.enabled});

  /// The server's current state.
  final bool isOn;

  /// False while access is being, or could not be, rechecked.
  final bool enabled;

  @override
  ConsumerState<TwoFactorCard> createState() => _TwoFactorCardState();
}

class _TwoFactorCardState extends ConsumerState<TwoFactorCard> {
  final _code = TextEditingController();
  final _password = TextEditingController();
  Timer? _ticker;
  int _cooldownSeconds = 0;
  bool _busy = false;

  /// The change a code was asked for, or `null` when idle.
  TwoFactorPurpose? _purpose;

  /// The code for turning two-factor off was accepted, so only the password
  /// is left (a code can be used once).
  bool _codeAccepted = false;
  String? _error;

  @override
  void dispose() {
    _ticker?.cancel();
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  /// The open step, unless the server's state moved past it.
  TwoFactorPurpose? get _step => switch (_purpose) {
    TwoFactorPurpose.enable when !widget.isOn => _purpose,
    TwoFactorPurpose.disable when widget.isOn => _purpose,
    _ => null,
  };

  void _startCooldown(Duration duration) {
    _ticker?.cancel();
    setState(() => _cooldownSeconds = duration.inSeconds);
    if (_cooldownSeconds <= 0) return;
    _ticker = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _cooldownSeconds--);
      if (_cooldownSeconds <= 0) timer.cancel();
    });
  }

  void _close() {
    _code.clear();
    _password.clear();
    _purpose = null;
    _codeAccepted = false;
  }

  void _show(SecurityFailure failure) {
    setState(() {
      if (failure.unconfirmed) _close();
      _error = failure.message;
    });
    if (failure.retryAfter case final wait?) _startCooldown(wait);
    if (failure.checkSession) ref.invalidate(securityOverviewProvider);
  }

  Future<void> _send(TwoFactorPurpose purpose) async {
    if (_busy || _cooldownSeconds > 0 || !widget.enabled) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(securityRepositoryProvider).sendCode(purpose);
      if (!mounted) return;
      setState(() {
        _close();
        _purpose = purpose;
      });
      _startCooldown(TwoFactorScreen.defaultResendDelay);
    } on DioException catch (error) {
      if (mounted) _show(codeFailure(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  bool get _canConfirm =>
      !_busy &&
      widget.enabled &&
      (_codeAccepted || _code.text.length == 6) &&
      (_step != TwoFactorPurpose.disable || _password.text.isNotEmpty);

  Future<void> _confirm() async {
    final step = _step;
    if (step == null || !_canConfirm) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    final repository = ref.read(securityRepositoryProvider);
    final messenger = ScaffoldMessenger.of(context);
    var disabling = false;
    try {
      if (!_codeAccepted) {
        await repository.verifyCode(_code.text);
        if (!mounted) return;
        if (step == TwoFactorPurpose.disable) {
          setState(() => _codeAccepted = true);
        }
      }
      if (step == TwoFactorPurpose.disable) {
        disabling = true;
        await repository.disableTwoFactor(_password.text);
        if (!mounted) return;
      }
      setState(_close);
      messenger.showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text(
            step == TwoFactorPurpose.enable
                ? 'Two-factor authentication is on.'
                : 'Two-factor authentication is off.',
          ),
        ),
      );
      ref.invalidate(securityOverviewProvider);
    } on DioException catch (error) {
      if (!mounted) return;
      _show(
        disabling
            ? disableFailure(error)
            : codeFailure(error, changes: step == TwoFactorPurpose.enable),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final step = _step;
    final email = ref.watch(currentUserProvider)?.email ?? 'your address';
    final canSend = widget.enabled && !_busy && _cooldownSeconds <= 0;
    final wait = _cooldownSeconds > 0 ? ' in $_cooldownSeconds s' : '';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(
                'Email two-factor authentication',
                style: theme.textTheme.titleMedium,
              ),
            ),
            const SizedBox(height: 4),
            Text(widget.isOn ? 'Status: on' : 'Status: off'),
            if (step != null) ...[
              const SizedBox(height: 12),
              Text(
                _codeAccepted
                    ? 'Code accepted. Enter your current password to finish.'
                    : 'We emailed a 6-digit code to $email. It expires in '
                          '5 minutes.',
              ),
              if (!_codeAccepted) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _code,
                  enabled: !_busy,
                  keyboardType: TextInputType.number,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(6),
                  ],
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: '6-digit code',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
              if (step == TwoFactorPurpose.disable) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _password,
                  enabled: !_busy,
                  obscureText: true,
                  enableSuggestions: false,
                  autocorrect: false,
                  autofillHints: const [AutofillHints.password],
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(
                    labelText: 'Password to turn it off',
                    border: OutlineInputBorder(),
                  ),
                ),
              ],
            ],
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
            if (step == null)
              AppButton(
                onPressed: canSend
                    ? () => _send(
                        widget.isOn
                            ? TwoFactorPurpose.disable
                            : TwoFactorPurpose.enable,
                      )
                    : null,
                isLoading: _busy,
                child: Text(
                  widget.isOn ? 'Turn off two-factor' : 'Turn on two-factor',
                ),
              )
            else ...[
              AppButton(
                onPressed: _canConfirm ? _confirm : null,
                isLoading: _busy,
                child: Text(
                  step == TwoFactorPurpose.enable
                      ? 'Verify and turn on'
                      : 'Confirm and turn off',
                ),
              ),
              TextButton(
                onPressed: canSend ? () => _send(step) : null,
                child: Text('Resend code$wait'),
              ),
              TextButton(
                onPressed: _busy
                    ? null
                    : () => setState(() {
                        _close();
                        _error = null;
                      }),
                child: const Text('Cancel'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
