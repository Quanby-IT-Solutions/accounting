import 'package:flutter/widgets.dart';

/// What a setup form tells the first-run wizard about itself (RON-333). The
/// form fills it in while building; the wizard reads it when "Save and
/// Continue" is pressed.
class SetupStepController {
  /// Saves the form. False when the server did not take it (refused, lost,
  /// queued offline, cancelled); the form says why itself.
  Future<bool> Function()? save;

  /// This account may save the form now.
  bool canSave = false;

  /// The form holds input the server does not have.
  bool dirty = false;
}

/// Present around a setup screen only inside the wizard. The screen then
/// leaves saving to the wizard's own "Save and Continue" and hides its links
/// to other screens.
class SetupStepScope extends InheritedWidget {
  const SetupStepScope({
    super.key,
    required this.controller,
    required super.child,
  });

  final SetupStepController controller;

  static SetupStepController? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<SetupStepScope>()?.controller;

  @override
  bool updateShouldNotify(SetupStepScope oldWidget) =>
      controller != oldWidget.controller;
}
