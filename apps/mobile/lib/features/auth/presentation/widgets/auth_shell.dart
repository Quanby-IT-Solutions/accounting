import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// The widest the signed-out forms get.
const authMaxWidth = 420.0;

/// The centred column shared by the sign-in, account and password screens
/// (spec 3.E). Every child stays built, so typed values survive scrolling.
class AuthShell extends StatelessWidget {
  const AuthShell({super.key, required this.children, this.appBar});

  final List<Widget> children;
  final PreferredSizeWidget? appBar;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: appBar,
    body: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(AppSpacing.s16),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: authMaxWidth),
            child: AutofillGroup(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                mainAxisSize: MainAxisSize.min,
                children: children,
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

/// The one soft card holding a signed-out form.
class AuthCard extends StatelessWidget {
  const AuthCard({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surfaceContainer,
    borderRadius: AppRadii.cardRadius,
    child: Padding(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: children,
      ),
    ),
  );
}

/// A form error, announced when it appears. The words come from the caller.
class AuthError extends StatelessWidget {
  const AuthError(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Text(
        message,
        style: theme.textTheme.bodyMedium?.copyWith(
          color: theme.colorScheme.error,
        ),
      ),
    );
  }
}

/// The 48 dp text links under a signed-out form.
final authLinkStyle = TextButton.styleFrom(minimumSize: const Size(48, 48));
