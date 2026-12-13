import 'package:animations/animations.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// How one screen replaces another (UIUX-P4, P6).
///
/// - A screen opened from a list or a hub moves along the shared axis:
///   forward going in, back coming out, so the way back is clear.
/// - A tab replaces a tab with a fade through: the two are unrelated.
/// - iOS keeps its own push, with the swipe back.
/// - With reduced motion the new screen is simply there.
class AppPageTransitions {
  AppPageTransitions._();

  static const PageTransitionsTheme theme = PageTransitionsTheme(
    builders: {
      TargetPlatform.android: _Calm(_sharedAxis),
      TargetPlatform.fuchsia: _Calm(_sharedAxis),
      TargetPlatform.linux: _Calm(_sharedAxis),
      TargetPlatform.windows: _Calm(_sharedAxis),
      TargetPlatform.iOS: _Calm(CupertinoPageTransitionsBuilder()),
      TargetPlatform.macOS: _Calm(CupertinoPageTransitionsBuilder()),
    },
  );

  // No fill: the screens inside the shell have no surface of their own
  // (their rows draw ink on the shell's), so a filled box between the two
  // would hide the ink, and would not be a brand colour either.
  static const _sharedAxis = SharedAxisPageTransitionsBuilder(
    transitionType: SharedAxisTransitionType.horizontal,
    fillColor: Colors.transparent,
  );

  /// The transition between tab roots: a fade through, or none with
  /// reduced motion.
  static Widget fadeThrough(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (AppMotion.reduced(context)) return child;
    return FadeThroughTransition(
      animation: animation,
      secondaryAnimation: secondaryAnimation,
      fillColor: Colors.transparent,
      child: child,
    );
  }
}

/// [inner], or no transition at all when the platform asks for reduced
/// motion.
class _Calm extends PageTransitionsBuilder {
  const _Calm(this.inner);

  final PageTransitionsBuilder inner;

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (AppMotion.reduced(context)) return child;
    return inner.buildTransitions(
      route,
      context,
      animation,
      secondaryAnimation,
      child,
    );
  }
}
