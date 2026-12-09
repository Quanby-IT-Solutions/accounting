// Shared by the device suites. Sign-in is limited to 10 a minute per address
// (`packages/auth/src/config.ts`, `/sign-in/email`), and suites run back to
// back from one emulator share that address. Each helper waits for the
// server's X-Retry-After on a 429, as a person would, then tries once more.
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// How long the server asked to wait, plus a second.
Duration signInRetryDelay(Headers? headers) => Duration(
  seconds: (int.tryParse(headers?.value('x-retry-after') ?? '') ?? 60) + 1,
);

bool isSignInLimited(Object? error) =>
    error is DioException && error.response?.statusCode == 429;

/// Runs [attempt]; on a 429 waits and runs it once more.
Future<T> retryOnSignInLimit<T>(Future<T> Function() attempt) async {
  try {
    return await attempt();
  } on DioException catch (error) {
    if (!isSignInLimited(error)) rethrow;
    await Future<void>.delayed(signInRetryDelay(error.response?.headers));
    return attempt();
  }
}

/// For calls that keep the error in state instead of throwing (AuthState):
/// runs [attempt], and if [error] then reports a 429, waits and runs it once
/// more.
Future<void> retryOnSignInLimitState(
  Future<void> Function() attempt,
  Object? Function() error,
) async {
  await attempt();
  final failure = error();
  if (!isSignInLimited(failure)) return;
  await Future<void>.delayed(
    signInRetryDelay((failure! as DioException).response?.headers),
  );
  await attempt();
}

/// Signs in through the sign-in screen. If the screen is still showing after
/// the tap (the server refused for the limit), waits a full window and tries
/// once more.
Future<void> signInThroughScreen(
  WidgetTester tester, {
  required String email,
  required String password,
  Duration settle = const Duration(seconds: 2),
}) async {
  for (var attempt = 0; attempt < 2; attempt++) {
    await tester.enterText(find.widgetWithText(TextFormField, 'Email'), email);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      password,
    );
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle(settle);
    if (find.widgetWithText(TextFormField, 'Email').evaluate().isEmpty) {
      return;
    }
    if (attempt == 0) await Future<void>.delayed(const Duration(seconds: 61));
  }
}
