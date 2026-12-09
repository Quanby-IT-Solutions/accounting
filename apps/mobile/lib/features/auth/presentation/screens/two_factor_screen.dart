import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/shared/widgets/app_button.dart';

/// The emailed sign-in code for an account with two-factor (ACC-1, M01, G02).
///
/// Opening the screen asks the server to email a code (`purpose: "login"`).
/// Every failure shows the reason the server gave (wrong, expired, too many
/// attempts, rate-limited, challenge expired); a connectivity failure is
/// never shown as a wrong code. Resend waits for the server's cooldown when
/// it gives one (`X-Retry-After`), and [defaultResendDelay] after a send.
class TwoFactorScreen extends ConsumerStatefulWidget {
  const TwoFactorScreen({super.key});

  /// Wait after a code is sent before another can be requested. The server
  /// limits two-factor requests to 3 per 10 seconds per address.
  static const defaultResendDelay = Duration(seconds: 30);

  @override
  ConsumerState<TwoFactorScreen> createState() => _TwoFactorScreenState();
}

class _TwoFactorScreenState extends ConsumerState<TwoFactorScreen> {
  final _code = TextEditingController();
  final _codeFocus = FocusNode();
  Timer? _ticker;
  int _cooldownSeconds = 0;
  bool _sending = false;
  bool _verifying = false;
  bool _sent = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // After the first frame, so providers are readable and the screen shows.
    WidgetsBinding.instance.addPostFrameCallback((_) => _send());
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _code.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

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

  Future<void> _send() async {
    if (_sending || _cooldownSeconds > 0) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).sendSignInCode();
      if (!mounted) return;
      setState(() => _sent = true);
      _startCooldown(TwoFactorScreen.defaultResendDelay);
      _codeFocus.requestFocus();
    } on SecondFactorFailure catch (failure) {
      if (!mounted) return;
      _show(failure);
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _verify() async {
    final code = _code.text.trim();
    if (code.length != 6 || _verifying) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _verifying = true;
      _error = null;
    });
    try {
      // Success activates the session; the router moves on by itself.
      await ref.read(authStateProvider.notifier).completeSecondFactor(code);
    } on SecondFactorFailure catch (failure) {
      if (!mounted) return;
      _show(failure);
    } on WebOnlyStepRequired catch (step) {
      if (!mounted) return;
      await ref.read(authStateProvider.notifier).cancelSecondFactor();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          content: Text(webOnlyStepMessage(step.step)),
        ),
      );
    } finally {
      if (mounted) setState(() => _verifying = false);
    }
  }

  void _show(SecondFactorFailure failure) {
    final message = secondFactorFailureMessage(failure);
    switch (failure.reason) {
      case SecondFactorFailureReason.rateLimited:
        _startCooldown(failure.retryAfter ?? const Duration(seconds: 10));
      case SecondFactorFailureReason.expired ||
          SecondFactorFailureReason.tooManyAttempts:
        // The old code is gone: clear it and allow a new one at once.
        _code.clear();
        _startCooldown(Duration.zero);
      case SecondFactorFailureReason.challengeExpired:
        // The router returns to sign-in; say why on the way out.
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(behavior: SnackBarBehavior.floating, content: Text(message)),
        );
        return;
      default:
        break;
    }
    setState(() => _error = message);
  }

  Future<void> _useAnotherAccount() =>
      ref.read(authStateProvider.notifier).cancelSecondFactor();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final email = ref.watch(secondFactorChallengeProvider);
    final canResend = !_sending && _cooldownSeconds <= 0;
    final resendLabel = _cooldownSeconds > 0
        ? 'Resend code in $_cooldownSeconds s'
        : 'Resend code';

    return Scaffold(
      appBar: AppBar(title: const Text('Verify it’s you')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Icon(
                  Icons.mark_email_read_outlined,
                  size: 56,
                  color: theme.colorScheme.primary,
                  semanticLabel: 'Email',
                ),
                const SizedBox(height: 24),
                Text(
                  _sent
                      ? 'We emailed a 6-digit code to ${email ?? 'your address'}. '
                            'It expires in 5 minutes.'
                      : 'Sending a 6-digit code to ${email ?? 'your address'}…',
                  style: theme.textTheme.bodyLarge,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 32),
                TextField(
                  controller: _code,
                  focusNode: _codeFocus,
                  keyboardType: TextInputType.number,
                  textInputAction: TextInputAction.done,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  inputFormatters: [
                    FilteringTextInputFormatter.digitsOnly,
                    LengthLimitingTextInputFormatter(6),
                  ],
                  decoration: const InputDecoration(
                    labelText: '6-digit code',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (_) => _verify(),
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
                const SizedBox(height: 24),
                AppButton(
                  onPressed: _code.text.length == 6 && !_verifying
                      ? _verify
                      : null,
                  isLoading: _verifying,
                  child: const Text('Verify'),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: canResend ? _send : null,
                  child: Text(resendLabel),
                ),
                TextButton(
                  onPressed: _verifying ? null : _useAnotherAccount,
                  child: const Text('Use a different account'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
