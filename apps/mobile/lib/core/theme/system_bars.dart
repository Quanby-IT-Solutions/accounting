import 'package:flutter/services.dart';

/// The phone's status and navigation bars over a page of [background]. Without
/// this Android draws its own light grey strip behind the gesture bar.
SystemUiOverlayStyle systemBarsOn(Color background, Brightness brightness) =>
    (brightness == Brightness.dark
            ? SystemUiOverlayStyle.light
            : SystemUiOverlayStyle.dark)
        .copyWith(
          systemNavigationBarColor: background,
          systemNavigationBarDividerColor: background,
          systemNavigationBarIconBrightness: brightness == Brightness.dark
              ? Brightness.light
              : Brightness.dark,
          systemNavigationBarContrastEnforced: false,
        );
