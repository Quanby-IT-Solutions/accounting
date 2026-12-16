/// The web's floating "Ask Assistant" button, on the signed-out and public
/// screens (PUB-2).
library;

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/features/public_info/data/public_info_copy.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';

/// Room a scroll view leaves so its last control can scroll clear of the
/// button.
const assistantLauncherClearance = 72.0;

/// The button, or null while the keyboard is up (it would cover a field).
Widget? assistantLauncher(BuildContext context) {
  if (MediaQuery.viewInsetsOf(context).bottom > 0) return null;
  return FloatingActionButton.extended(
    heroTag: null,
    onPressed: () => context.push(PublicInfoRoutes.assistant),
    icon: const Icon(LucideIcons.messageSquareText),
    label: const Text(AssistantCopy.launcher),
  );
}
