import 'package:flutter/material.dart';

class AppTextField extends StatelessWidget {
  final TextEditingController? controller;
  final String labelText;
  final Widget? prefixIcon;
  final Widget? suffixIcon;
  final bool obscureText;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final String? Function(String?)? validator;
  final void Function(String)? onFieldSubmitted;
  final bool autofocus;
  final String? hintText;

  const AppTextField({
    super.key,
    this.controller,
    required this.labelText,
    this.prefixIcon,
    this.suffixIcon,
    this.obscureText = false,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.validator,
    this.onFieldSubmitted,
    this.autofocus = false,
    this.hintText,
    this.labelAbove = false,
    this.labelTrailing,
  });

  /// Sets [labelText] on its own line over the box (the sign-in screen),
  /// with [labelTrailing] at the end of that line.
  final bool labelAbove;
  final Widget? labelTrailing;

  /// The app's outlined field (UIUX-P5: the theme's 56 dp field, radius
  /// 14), with the error under it.
  @override
  Widget build(BuildContext context) => labelAbove
      ? FieldLabel(
          label: labelText,
          trailing: labelTrailing,
          child: _field(null),
        )
      : _field(labelText);

  Widget _field(String? label) => TextFormField(
    controller: controller,
    autofocus: autofocus,
    obscureText: obscureText,
    keyboardType: keyboardType,
    textInputAction: textInputAction,
    autofillHints: autofillHints,
    decoration: InputDecoration(
      labelText: label,
      hintText: hintText,
      prefixIcon: prefixIcon,
      suffixIcon: suffixIcon,
      errorMaxLines: 3,
    ),
    validator: validator,
    onFieldSubmitted: onFieldSubmitted,
  );
}

/// A field's name on its own line over its box, with [trailing] at the end
/// of that line. The line wraps at large text; [child] carries the name for
/// a screen reader, so it is not read twice.
class FieldLabel extends StatelessWidget {
  const FieldLabel({
    super.key,
    required this.label,
    this.trailing,
    required this.child,
  });

  final String label;
  final Widget? trailing;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final end = trailing;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            ExcludeSemantics(
              child: Text(label, style: Theme.of(context).textTheme.labelLarge),
            ),
            ?end,
          ],
        ),
        if (end == null) const SizedBox(height: 8),
        Semantics(label: label, child: child),
      ],
    );
  }
}
