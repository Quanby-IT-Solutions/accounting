import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/theme_provider.dart';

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
      title: 'Quanby E-Invoicing',
      debugShowCheckedModeBanner: false,
      themeMode: mode,
      theme: light,
      darkTheme: dark,
      routerConfig: router,
      // Session and workspace are checked again on resume (WSP-4).
      builder: (context, child) =>
          ResumeRevalidationScope(child: child ?? const SizedBox.shrink()),
    );
  }
}
