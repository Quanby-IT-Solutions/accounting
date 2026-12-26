import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/public_info/presentation/assistant_launcher.dart';
import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';

/// The widest the signed-out forms get.
const authMaxWidth = 420.0;

/// The column shared by the sign-in, account and password screens
/// (UIUX-P5): it starts at the top and reads from the left, like the entry
/// screens of Wise and Revolut, and scrolls when the keyboard or large text
/// leaves little room. Every child stays built, so typed values survive
/// scrolling.
class AuthShell extends StatelessWidget {
  const AuthShell({
    super.key,
    required this.children,
    this.appBar,
    this.showAssistant = false,
    this.footer,
    this.topActions = const [],
  });

  final List<Widget> children;
  final PreferredSizeWidget? appBar;

  /// The floating Ask Assistant button, for signed-out screens (PUB-2).
  final bool showAssistant;

  /// A bar that stays under the scrolling column, such as the main action
  /// while the keyboard is up (RON-373).
  final Widget? footer;

  /// Icon buttons at the top end of the column (help).
  final List<Widget> topActions;

  @override
  Widget build(BuildContext context) {
    final floating = showAssistant ? assistantLauncher(context) : null;
    return Scaffold(
      appBar: appBar,
      floatingActionButton: floating,
      body: _body(context, floating),
    );
  }

  Widget _body(BuildContext context, Widget? floating) => SafeArea(
    // Always a column, so a footer that comes and goes keeps the fields'
    // focus and scroll.
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Expanded(
          child: Align(
            alignment: Alignment.topCenter,
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                AppSpacing.s24,
                appBar == null && topActions.isEmpty
                    ? AppSpacing.s32
                    : AppSpacing.s8,
                AppSpacing.s24,
                // RON-474: the end of the column scrolls clear of the
                // Ask Assistant button.
                floating != null ? assistantLauncherClearance : AppSpacing.s24,
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: authMaxWidth),
                child: AutofillGroup(
                  // The actions sit in the top corner, beside the logo,
                  // so they take no height of their own.
                  child: Stack(
                    children: [
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: children,
                      ),
                      if (topActions.isNotEmpty)
                        PositionedDirectional(
                          top: 0,
                          end: 0,
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: topActions,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        ?footer,
      ],
    ),
  );
}

/// The heading of a signed-out screen (UIUX-P5): one large line and one
/// sentence under it, announced as a header.
class AuthHeading extends StatelessWidget {
  const AuthHeading(
    this.title, {
    super.key,
    this.subtitle,
    this.compact = false,
  });

  /// A smaller sentence under the title (the sign-in screen).
  final bool compact;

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
            style:
                (compact
                        ? theme.textTheme.bodyMedium
                        : theme.textTheme.bodyLarge)
                    ?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ],
      ],
    );
  }
}

/// The fields of a signed-out form, straight on the page (UIUX-P5): no
/// slab behind them.
class AuthCard extends StatelessWidget {
  const AuthCard({super.key, required this.children, this.framed = false});

  final List<Widget> children;

  /// Draws the app's hairline card around the fields (mockup 01, RON-373).
  final bool framed;

  @override
  Widget build(BuildContext context) {
    final column = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: children,
    );
    if (!framed) return column;
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: AppSurfaces.cardFill(colors),
      shape: AppSurfaces.cardShape(colors),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: column,
      ),
    );
  }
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

/// An outlined pill in a bar (Sign out).
ButtonStyle authPillStyle(BuildContext context) => TextButton.styleFrom(
  minimumSize: const Size(48, 48),
  side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
);

/// The bar of an entry screen (UIUX-P5): the back arrow, or nothing, and
/// quiet text actions. The screen's name is its [AuthHeading], not the bar.
PreferredSizeWidget authBar({
  Widget? leading,
  double? leadingWidth,
  List<Widget> actions = const [],
  bool implyLeading = true,
}) => AppCompactHeader.sub(
  title: '',
  leading: leading,
  leadingWidth: leadingWidth,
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

/// One field of an entry form (UIUX-P5): its name over the theme's outlined
/// field. With [onToggleHidden] it is a password field with Show and Hide.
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
    this.icon,
    this.hint,
    this.errorMaxLines = 3,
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

  /// Leads the field; the label still names it.
  final IconData? icon;

  /// An example, shown while the field is empty.
  final String? hint;
  final int errorMaxLines;

  @override
  Widget build(BuildContext context) {
    final toggle = onToggleHidden;
    final noun = toggleNoun ?? label;
    return FieldLabel(
      label: label,
      child: TextField(
        // Finds the field by its name: the label is not inside it.
        key: ValueKey('field-$label'),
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
          hintText: hint,
          errorText: errorText,
          errorMaxLines: errorMaxLines,
          helperText: helperText,
          prefixIcon: icon == null ? null : Icon(icon),
          suffixIcon: toggle == null
              ? null
              : IconButton(
                  // REL-2: a label for TalkBack and VoiceOver.
                  tooltip: hidden ? 'Show $noun' : 'Hide $noun',
                  icon: Text(hidden ? 'Show' : 'Hide'),
                  onPressed: toggle,
                ),
        ),
      ),
    );
  }
}

/// The emailed 6-digit code (UIUX-P5): one real field, so paste, autofill
/// and screen readers work, drawn as six boxes with a tabular digit in
/// each; the box being typed has a 2 dp ink border. At large text or in a
/// narrow space it is the plain field, set in large, spaced digits.
class CodeField extends StatefulWidget {
  const CodeField({
    super.key,
    required this.controller,
    this.focusNode,
    this.enabled = true,
    this.onChanged,
    this.onSubmitted,
  });

  static const label = '6-digit code';
  static const length = 6;

  /// One box: at least this wide, this high.
  static const double cellMinWidth = 40;
  static const double cellHeight = 56;

  final TextEditingController controller;
  final FocusNode? focusNode;
  final bool enabled;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;

  @override
  State<CodeField> createState() => _CodeFieldState();
}

class _CodeFieldState extends State<CodeField> {
  FocusNode? _ownFocus;

  FocusNode get _focus => widget.focusNode ?? (_ownFocus ??= FocusNode());

  @override
  void dispose() {
    _ownFocus?.dispose();
    super.dispose();
  }

  TextStyle _digits(ThemeData theme) => AppTypography.moneyKpi(
    theme,
  ).copyWith(fontSize: 24, fontWeight: FontWeight.w600);

  Widget _field(
    BuildContext context, {
    required TextStyle style,
    required InputDecoration decoration,
    bool showCursor = true,
  }) => TextField(
    controller: widget.controller,
    focusNode: _focus,
    enabled: widget.enabled,
    keyboardType: TextInputType.number,
    textInputAction: TextInputAction.done,
    autofillHints: const [AutofillHints.oneTimeCode],
    autocorrect: false,
    enableSuggestions: false,
    textAlign: TextAlign.center,
    showCursor: showCursor,
    inputFormatters: [
      FilteringTextInputFormatter.digitsOnly,
      LengthLimitingTextInputFormatter(CodeField.length),
    ],
    style: style,
    decoration: decoration,
    onChanged: widget.onChanged,
    onSubmitted: widget.onSubmitted,
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final scaler = MediaQuery.textScalerOf(context);
    return LayoutBuilder(
      builder: (context, box) {
        const gap = AppSpacing.s8;
        final cell =
            (box.maxWidth - gap * (CodeField.length - 1)) / CodeField.length;
        final boxes =
            scaler.scale(1) <= 1.3 &&
            box.maxWidth.isFinite &&
            cell >= CodeField.cellMinWidth;
        if (!boxes) {
          return _field(
            context,
            style: _digits(theme).copyWith(fontSize: 26, letterSpacing: 6),
            decoration: const InputDecoration(
              labelText: CodeField.label,
              floatingLabelBehavior: FloatingLabelBehavior.always,
              floatingLabelAlignment: FloatingLabelAlignment.center,
            ),
          );
        }
        // The label's line above the boxes.
        final labelSlot = scaler.scale(24);
        final ink = widget.enabled
            ? colors.onSurface
            : colors.onSurface.withValues(alpha: 0.38);
        return SizedBox(
          height: labelSlot + CodeField.cellHeight,
          child: Stack(
            children: [
              // The six boxes, under the field: what the user sees.
              PositionedDirectional(
                start: 0,
                end: 0,
                bottom: 0,
                height: CodeField.cellHeight,
                child: ExcludeSemantics(
                  child: ListenableBuilder(
                    listenable: Listenable.merge([widget.controller, _focus]),
                    builder: (context, _) {
                      final text = widget.controller.text;
                      final active = !_focus.hasFocus || !widget.enabled
                          ? -1
                          : text.length.clamp(0, CodeField.length - 1);
                      return Row(
                        children: [
                          for (var i = 0; i < CodeField.length; i++) ...[
                            if (i > 0) const SizedBox(width: gap),
                            Expanded(
                              child: DecoratedBox(
                                key: ValueKey('code-cell-$i'),
                                decoration: BoxDecoration(
                                  color: AppSurfaces.cardFill(colors),
                                  borderRadius: BorderRadius.circular(
                                    AppRadii.medium,
                                  ),
                                  border: i == active
                                      ? Border.all(color: ink, width: 2)
                                      : Border.all(
                                          color: i < text.length
                                              ? colors.outline
                                              : colors.outlineVariant,
                                        ),
                                ),
                                child: Center(
                                  child: Text(
                                    i < text.length ? text[i] : '',
                                    style: _digits(theme).copyWith(color: ink),
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ],
                      );
                    },
                  ),
                ),
              ),
              // The one real field, over them: it takes the taps, the
              // keyboard, paste and autofill, and is what a screen reader
              // reads. Its own text, caret and box are not painted.
              Positioned.fill(
                child: TextSelectionTheme(
                  data: const TextSelectionThemeData(
                    selectionColor: Colors.transparent,
                  ),
                  child: _field(
                    context,
                    showCursor: false,
                    style: _digits(theme).copyWith(color: Colors.transparent),
                    decoration: InputDecoration(
                      labelText: CodeField.label,
                      floatingLabelBehavior: FloatingLabelBehavior.always,
                      floatingLabelAlignment: FloatingLabelAlignment.start,
                      floatingLabelStyle: AppTypography.helper(theme).copyWith(
                        // Drawn at 75 %: 13 on the screen.
                        fontSize: 13 / 0.75,
                        fontWeight: FontWeight.w500,
                      ),
                      filled: false,
                      isDense: true,
                      contentPadding: EdgeInsets.zero,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      disabledBorder: InputBorder.none,
                      errorBorder: InputBorder.none,
                      focusedErrorBorder: InputBorder.none,
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
