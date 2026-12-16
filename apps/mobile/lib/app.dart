import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/app_info/update_required.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/realtime/realtime_host.dart';
import 'package:mobile/core/theme/system_bars.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/offline/presentation/offline_sync_host.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_wizard_gate.dart';

/// Root widget for the application.
///
/// Uses [GoRouter] for declarative routing with redirect logic based on
/// the authentication state.
class App extends ConsumerWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mode = ref.watch(themeModeProvider);
    final light = ref.watch(lightThemeProvider);
    final dark = ref.watch(darkThemeProvider);
    final router = ref.watch(appRouterProvider);

    return MaterialApp.router(
      title: 'invoices.ph',
      debugShowCheckedModeBanner: false,
      themeMode: mode,
      theme: light,
      darkTheme: dark,
      routerConfig: router,
      // Session and workspace are checked again on resume (WSP-4). A build
      // below the server's minimum sees only the update screen (REL-8).
      builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
        // The page's own colour behind the gesture bar; a black loading screen
        // sets its own.
        value: systemBarsOn(
          Theme.of(context).scaffoldBackgroundColor,
          Theme.of(context).brightness,
        ),
        child: UpdateRequiredGate(
          child: ResumeRevalidationScope(
            // Prepares and sends offline work without the user.
            child: OfflineSyncHost(
              // Screens follow other people's changes (RON-336).
              child: RealtimeHost(
                // A new seller's administrator starts on the setup wizard.
                child: SetupWizardGate(child: child ?? const SizedBox.shrink()),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
