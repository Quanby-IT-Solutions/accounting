import 'package:flutter/material.dart';
import 'package:mobile/core/theme/night_scope.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/features/account_deletion/presentation/widgets/account_deletion_notice.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/auth/presentation/utils/auth_error_message.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/google_id_token_source.dart';
import 'package:mobile/features/auth/presentation/widgets/google_sign_in_button.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/registration/presentation/providers/registration_provider.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/app_button.dart';
import 'package:mobile/shared/widgets/brand_logo.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/profile_check_view.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  static const _rememberHelp =
      'Turn off on a shared phone. You’ll be signed out when the app closes.';

  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  /// "Keep me signed in": off asks the server for a session that ends when
  /// the app closes (Better Auth `rememberMe`, ACC-1).
  bool _rememberMe = true;

  /// An account was just created here but not signed in (ACC-4).
  bool _justRegistered = false;

  /// The last sign-in failure, in the app's own words.
  String? _error;

  /// Google's sheet is open or its token is being checked (ACC-8).
  bool _googleBusy = false;

  @override
  void initState() {
    super.initState();
    final prefill = ref.read(signInPrefillProvider);
    if (prefill == null) return;
    _emailController.text = prefill.email;
    _justRegistered = prefill.created;
    // Used once. A provider can't be changed while the tree is building.
    final notifier = ref.read(signInPrefillProvider.notifier);
    WidgetsBinding.instance.addPostFrameCallback((_) => notifier.clear());
  }

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _handleSignIn() async {
    if (!_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() => _error = null);

    // An account with two-factor continues on the code screen: the router
    // moves there once the server asks for a code.
    await ref
        .read(authStateProvider.notifier)
        .beginSignIn(
          email: _emailController.text.trim(),
          password: _passwordController.text,
          rememberMe: _rememberMe,
        );

    if (!mounted) return;

    final authState = ref.read(authStateProvider);
    if (!authState.hasError || !context.mounted) return;

    final error = authState.error;
    if (error is WebOnlyStepRequired) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Finish this on the web'),
          content: Text(webOnlyStepMessage(error.step)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }

    // Show a fixed, mapped string. Never `toString()`, and never the
    // server's own text: `error.message` embeds the host and port it tried
    // to reach, which then lands in a user's screenshot.
    setState(() => _error = authErrorMessage(error));
  }

  /// "Continue with Google" (ACC-8): Google's sheet, then the same sign-in
  /// path as the password. Closing the sheet shows nothing.
  Future<void> _handleGoogleSignIn() async {
    FocusScope.of(context).unfocus();
    setState(() {
      _error = null;
      _googleBusy = true;
    });
    final message = await continueWithGoogle(ref);
    if (!mounted) return;
    setState(() {
      _googleBusy = false;
      _error = message;
    });
  }

  /// The sign-in screen keeps its own night look in either app theme.
  @override
  Widget build(BuildContext context) {
    return NightScope(child: Builder(builder: _page));
  }

  Widget _page(BuildContext context) {
    final authState = ref.watch(authStateProvider);
    final isLoading = authState.isLoading || _googleBusy;
    final googleAvailable = ref.watch(googleIdTokenSourceProvider) != null;
    final theme = Theme.of(context);
    final error = _error;
    final installed = ref.watch(installedAppProvider);

    return Form(
      key: _formKey,
      // The start screen's loader over the whole window while a sign-in runs.
      child: Stack(
        children: [
          CentredPage(
            child: AuthShell(
              // PUB-1: the web's public pages. PUB-2: Ask Assistant.
              showAssistant: true,
              topActions: [
                IconButton(
                  tooltip: publicInfoTitle,
                  icon: const Icon(LucideIcons.circleQuestionMark),
                  onPressed: () => context.push(PublicInfoRoutes.hub),
                ),
              ],
              children: [
                // BRAND-1: the logo is the heading. Its own clear space keeps the
                // subtitle and any error away from it.
                // RON-375 (mockup 01): the logo is centred over one card that
                // holds the greeting, the fields and both ways to sign in.
                const Center(child: BrandLogo(header: true)),
                Text(
                  'powered by Quanby Solutions Inc',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: AppSpacing.s12),
                if (_justRegistered) ...[
                  // A calm notice: an icon and words on a neutral wash.
                  Semantics(
                    liveRegion: true,
                    container: true,
                    child: Container(
                      padding: const EdgeInsets.all(AppSpacing.s12),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.surfaceContainer,
                        borderRadius: AppRadii.mediumRadius,
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          ExcludeSemantics(
                            child: Icon(
                              Icons.check_circle_outline,
                              size: 20,
                              color: theme.colorScheme.onSurfaceVariant,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.s8),
                          Expanded(
                            child: Text(
                              'Your account was created, but you are not signed in '
                              'yet. Sign in to continue.',
                              style: theme.textTheme.bodyMedium,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.s24),
                ],
                const AccountDeletionNotice(),
                AuthCard(
                  framed: true,
                  children: [
                    const AuthHeading(
                      'Welcome back.',
                      subtitle:
                          'Sign in to manage your application or access '
                          'your company’s accounting workspace.',
                      compact: true,
                    ),
                    const SizedBox(height: AppSpacing.s16),
                    AppTextField(
                      key: const Key('sign-in-email'),
                      labelAbove: true,
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autofillHints: const [AutofillHints.email],
                      labelText: 'Email',
                      hintText: 'you@company.com',
                      validator: (value) {
                        if (value == null || value.trim().isEmpty) {
                          return 'Email is required';
                        }
                        if (!value.contains('@')) {
                          return 'Enter a valid email';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: AppSpacing.s4),
                    AppTextField(
                      key: const Key('sign-in-password'),
                      labelAbove: true,
                      // At the end of the password's label line.
                      labelTrailing: TextButton(
                        style: authLinkStyle.copyWith(
                          padding: const WidgetStatePropertyAll(
                            EdgeInsets.zero,
                          ),
                        ),
                        onPressed: isLoading
                            ? null
                            : () => context.push(
                                '/forgot-password',
                                extra: _emailController.text.trim(),
                              ),
                        child: const Text('Forgot password?'),
                      ),
                      controller: _passwordController,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      autofillHints: const [AutofillHints.password],
                      labelText: 'Password',
                      hintText: 'Enter your password',
                      suffixIcon: IconButton(
                        // REL-2: a label for TalkBack and VoiceOver.
                        tooltip: _obscurePassword
                            ? 'Show password'
                            : 'Hide password',
                        icon: Text(
                          _obscurePassword ? 'Show' : 'Hide',
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        onPressed: () {
                          setState(() {
                            _obscurePassword = !_obscurePassword;
                          });
                        },
                      ),
                      validator: (value) {
                        if (value == null || value.isEmpty) {
                          return 'Password is required';
                        }
                        return null;
                      },
                      onFieldSubmitted: (_) => _handleSignIn(),
                    ),
                    const SizedBox(height: AppSpacing.s8),
                    // One node for a screen reader: the switch, its name and
                    // what turning it off does.
                    MergeSemantics(
                      child: InkWell(
                        onTap: isLoading
                            ? null
                            : () => setState(() => _rememberMe = !_rememberMe),
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(minHeight: 48),
                          child: Row(
                            children: [
                              SizedBox(
                                width: 40,
                                child: FittedBox(
                                  child: Switch.adaptive(
                                    padding: EdgeInsets.zero,
                                    value: _rememberMe,
                                    onChanged: isLoading
                                        ? null
                                        : (value) => setState(
                                            () => _rememberMe = value,
                                          ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: AppSpacing.s12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Text(
                                      'Keep me signed in',
                                      semanticsLabel:
                                          'Keep me signed in. $_rememberHelp',
                                      style: theme.textTheme.labelLarge,
                                    ),
                                    ExcludeSemantics(
                                      child: Text(
                                        'Turn off on a shared phone',
                                        style: AppTypography.helper(theme),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    if (error != null) ...[
                      const SizedBox(height: AppSpacing.s16),
                      AuthError(error),
                    ],
                    const SizedBox(height: AppSpacing.s16),
                    AppButton(
                      onPressed: isLoading ? null : _handleSignIn,
                      isLoading: isLoading && !_googleBusy,
                      child: const Text('Sign in'),
                    ),
                    if (googleAvailable) ...[
                      const SizedBox(height: AppSpacing.s16),
                      const OrDivider(),
                      const SizedBox(height: AppSpacing.s16),
                      GoogleSignInButton(
                        onPressed: isLoading ? null : _handleGoogleSignIn,
                        isLoading: _googleBusy,
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: AppSpacing.s4),
                Wrap(
                  alignment: WrapAlignment.center,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      'New here?',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    TextButton(
                      style: authLinkStyle,
                      onPressed: isLoading
                          ? null
                          : () => context.go(AppRoutes.register),
                      child: const Text('Create account'),
                    ),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.s4),
                  child: Text(
                    'Secure access to your company workspace',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
                // REL-7: the installed build, for a support call before sign-in.
                if (installed != null)
                  Padding(
                    padding: EdgeInsets.zero,
                    child: Text(
                      'Version ${installed.label}',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
              ],
            ),
          ),
          if (isLoading) const ProfileCheckOverlay(),
        ],
      ),
    );
  }
}
