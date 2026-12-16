import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// Centres a page at [AppLayout.contentWidth] (RON-382), so forms and
/// reading pages never stretch across a tablet. On a phone it changes
/// nothing: the child gets the whole width.
///
/// The shell already does this for every screen inside it. Nesting two is
/// harmless.
class ContentWidth extends StatelessWidget {
  /// A page: takes the height it is given.
  const ContentWidth({
    super.key,
    required this.child,
    this.maxWidth = AppLayout.contentWidth,
  }) : _fill = true;

  /// A bar or a row: as high as its child.
  const ContentWidth.bar({
    super.key,
    required this.child,
    this.maxWidth = AppLayout.contentWidth,
  }) : _fill = false;

  final Widget child;

  /// `double.infinity` for no limit.
  final double maxWidth;
  final bool _fill;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.topCenter,
    heightFactor: _fill ? null : 1,
    // A SizedBox, not a ConstrainedBox: the child still gets a tight width.
    child: SizedBox(
      width: maxWidth,
      height: _fill ? double.infinity : null,
      child: child,
    ),
  );
}

/// [ContentWidth] for a full-screen route outside the shell, with the page's
/// own colour on both sides of it.
class CentredPage extends StatelessWidget {
  const CentredPage({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Theme.of(context).scaffoldBackgroundColor,
    child: ContentWidth(child: child),
  );
}
