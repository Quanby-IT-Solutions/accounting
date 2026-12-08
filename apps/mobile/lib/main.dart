import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/app.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Configuration arrives only through `--dart-define` (see ApiConstants). No
/// `.env` file is bundled: an asset ships inside the APK in cleartext.
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final sharedPreferences = await SharedPreferences.getInstance();
  final storage = SecureStorageService();
  final apiClient = await createApiClient(storage);

  runApp(
    ProviderScope(
      overrides: [
        sharedPreferencesProvider.overrideWithValue(sharedPreferences),
        secureStorageProvider.overrideWithValue(storage),
        dioProvider.overrideWithValue(apiClient.dio),
        // Sign-out purges the very jar the client writes to.
        cookieJarProvider.overrideWithValue(apiClient.cookieJar),
        workspaceInterceptorProvider.overrideWithValue(
          apiClient.workspaceInterceptor,
        ),
      ],
      child: const App(),
    ),
  );
}
