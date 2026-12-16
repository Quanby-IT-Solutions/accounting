import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';

/// Opens a record's form from its list and answers what the form popped
/// with (RON-379). Beside the list on an expanded window, a second record
/// takes the first one's place, after asking when it holds unsaved input;
/// otherwise the form is a full screen, as with a `MaterialPageRoute`.
Future<T?> openFormPane<T>(
  BuildContext context,
  WidgetRef ref, {
  required String location,
  required WidgetBuilder builder,
}) async {
  final navigator = Navigator.of(context);
  final route = FormPaneRoute<T>(location: location, builder: builder);
  if (!isBesideCurrentRoute(context)) return navigator.push(route);
  if (isOpenBeside(context, location)) return null;
  if (ref.read(unsavedChangesProvider).isNotEmpty) {
    if (!await confirmDiscardChanges(context) || !context.mounted) return null;
    ref.read(unsavedChangesProvider.notifier).discardAll();
  }
  return navigator.pushReplacement<T, Object?>(route);
}
