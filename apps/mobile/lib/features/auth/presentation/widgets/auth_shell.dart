import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// The widest the signed-out forms get.
const authMaxWidth = 420.0;

/// The column shared by the sign-in, account and password screens
/// (UIUX-P5): it starts at the top and reads from the left, like the entry
/// screens of Wise and Revolut, and scrolls when the keyboard or large text
/// leaves little room. Every child stays built, so typed values survive
/// scrolling.
class AuthShell extends StatelessWidget {
  const AuthShell({super.key, required this.children, this.appBar});

  final List<Widget> children;
  final PreferredSizeWidget? appBar;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: appBar,
    body: SafeArea(
      child: Align(
        alignment: Alignment.topCenter,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(
            AppSpacing.s24,
            appBar == null ? AppSpacing.s32 : AppSpacing.s8,
            AppSpacing.s24,
            AppSpacing.s24,
          ),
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

/// The heading of a signed-out screen (UIUX-P5): one large line and one
/// sentence under it, announced as a header.
class AuthHeading extends StatelessWidget {
  const AuthHeading(this.title, {super.key, this.subtitle});

  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final line = subtitle;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          header: true,
          child: Text(title, style: AppTypography.pageHeading(theme)),
        ),
        if (line != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            line,
            style: theme.textTheme.bodyLarge?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}

/// The fields of a signed-out form, straight on the page (UIUX-P5): no
/// slab behind them.
class AuthCard extends StatelessWidget {
  const AuthCard({super.key, required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: children,
  );
}

/// A form error, announced when it appears. The words come from the caller.
class AuthError extends StatelessWidget {
  const AuthError(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (fill, ink) = BrandColors.status(theme.colorScheme, StatusHue.danger);
    // UIUX-P5: an icon and words on a soft wash, never colour alone.
    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s12),
        decoration: BoxDecoration(
          color: fill,
          borderRadius: AppRadii.mediumRadius,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ExcludeSemantics(
              child: Icon(Icons.error_outline, size: 20, color: ink),
            ),
            const SizedBox(width: AppSpacing.s8),
            Expanded(
              child: Text(
                message,
                style: theme.textTheme.bodyMedium?.copyWith(color: ink),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The 48 dp text links under a signed-out form.
final authLinkStyle = TextButton.styleFrom(minimumSize: const Size(48, 48));

/// The bar of an entry screen (UIUX-P5): the back arrow, or nothing, and
/// quiet text actions. The screen's name is its [AuthHeading], not the bar.
PreferredSizeWidget authBar({
  Widget? leading,
  List<Widget> actions = const [],
  bool implyLeading = true,
}) => AppCompactHeader.sub(
  title: '',
  leading: leading,
  actions: actions,
  implyLeading: implyLeading,
);

/// A calm result or notice on an entry screen (UIUX-P5): a round icon
/// tile, a title and its sentences. Never red: an error is an [AuthError].
/// The first sentence is announced when it appears.
class AuthStatus extends StatelessWidget {
  const AuthStatus({
    super.key,
    required this.icon,
    required this.title,
    required this.message,
    this.detail,
  });

  final IconData icon;
  final String title;
  final String message;

  /// A second, quieter sentence.
  final String? detail;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final muted = theme.textTheme.bodyLarge?.copyWith(
      color: theme.colorScheme.onSurfaceVariant,
    );
    final more = detail;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppAvatar(icon: icon, size: 56),
        const SizedBox(height: AppSpacing.s24),
        Semantics(
          header: true,
          child: Text(title, style: AppTypography.pageHeading(theme)),
        ),
        const SizedBox(height: AppSpacing.s8),
        Semantics(liveRegion: true, child: Text(message, style: muted)),
        if (more != null) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(more, style: muted),
        ],
      ],
    );
  }
}

/// One field of an entry form (UIUX-P5): the theme's outlined 56 dp field.
/// With [onToggleHidden] it is a password field with a show and hide eye.
class AuthField extends StatelessWidget {
  const AuthField({
    super.key,
    required this.controller,
    required this.label,
    this.enabled = true,
    this.hidden = false,
    this.onToggleHidden,
    this.toggleNoun,
    this.keyboardType,
    this.capitalization = TextCapitalization.none,
    this.autofillHints,
    this.action = TextInputAction.next,
    this.onChanged,
    this.onSubmitted,
    this.errorText,
    this.helperText,
    this.focusNode,
  });

  final TextEditingController controller;
  final String label;
  final bool enabled;

  /// Obscures the text.
  final bool hidden;
  final VoidCallback? onToggleHidden;

  /// What the eye shows and hides ("password"); [label] when null.
  final String? toggleNoun;
  final TextInputType? keyboardType;
  final TextCapitalization capitalization;
  final Iterable<String>? autofillHints;
  final TextInputAction action;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final String? errorText;
  final String? helperText;
  final FocusNode? focusNode;

  @override
  Widget build(BuildContext context) {
    final toggle = onToggleHidden;
    final noun = toggleNoun ?? label;
    return TextField(
      controller: controller,
      focusNode: focusNode,
      enabled: enabled,
      obscureText: hidden,
      keyboardType: keyboardType,
      textCapitalization: capitalization,
      autocorrect: false,
      enableSuggestions: toggle == null && !hidden,
      autofillHints: autofillHints,
      textInputAction: action,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      decoration: InputDecoration(
        labelText: label,
        errorText: errorText,
        errorMaxLines: 3,
        helperText: helperText,
        suffixIcon: toggle == null
            ? null
            : IconButton(
                // REL-2: a label for TalkBack and VoiceOver.
                tooltip: hidden ? 'Show $noun' : 'Hide $noun',
                icon: Icon(hidden ? Icons.visibility_off : Icons.visibility),
                onPressed: toggle,
              ),
      ),
    );
  }
}

/// The emailed 6-digit code (UIUX-P5): one real field, so paste, autofill
/// and screen readers work, set in large, spaced, tabular digits.
class CodeField extends StatelessWidget {
  const CodeField({
    super.key,
    required this.controller,
    this.focusNode,
    this.enabled = true,
    this.onChanged,
    this.onSubmitted,
  });

  static const label = '6-digit code';

  final TextEditingController controller;
  final FocusNode? focusNode;
  final bool enabled;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return TextField(
      controller: controller,
      focusNode: focusNode,
      enabled: enabled,
      keyboardType: TextInputType.number,
      textInputAction: TextInputAction.done,
      autofillHints: const [AutofillHints.oneTimeCode],
      autocorrect: false,
      enableSuggestions: false,
      textAlign: TextAlign.center,
      inputFormatters: [
        FilteringTextInputFormatter.digitsOnly,
        LengthLimitingTextInputFormatter(6),
      ],
      style: AppTypography.moneyKpi(
        theme,
      ).copyWith(fontSize: 26, fontWeight: FontWeight.w600, letterSpacing: 6),
      decoration: const InputDecoration(
        labelText: label,
        floatingLabelBehavior: FloatingLabelBehavior.always,
        floatingLabelAlignment: FloatingLabelAlignment.center,
      ),
      onChanged: onChanged,
      onSubmitted: onSubmitted,
    );
  }
}
