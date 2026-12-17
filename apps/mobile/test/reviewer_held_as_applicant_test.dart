// A designated Google reviewer keeps the applicant path the server stored. The
// sign-in answer carries that path but does not name a reviewer, so the app
// first holds them on /onboarding, where the server answers 403. Only the
// session check says who they are.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';

class _Answers implements HttpClientAdapter {
  _Answers(this.status);

  final int status;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async => ResponseBody.fromString(
    jsonEncode({'message': 'server words'}),
    status,
    headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    },
  );

  @override
  void close({bool force = false}) {}
}

SessionModel _session(UserModel user) => SessionModel(
  session: const SessionData(token: 't'),
  user: user,
);

/// The sign-in answer of an account stored with the applicant path.
const _signedIn = UserModel(
  id: 'r1',
  name: 'Sample Reviewer',
  email: 'reviewer@example.test',
  restrictedRedirectPath: '/onboarding',
);

/// The session check answers [answer], or nothing at all while it is `null`.
class _Auth extends AuthState {
  _Auth(this.answer);

  UserModel? answer;
  int refreshes = 0;

  @override
  Future<SessionModel?> build() async => _session(_signedIn);

  @override
  Future<bool> refreshSession() async {
    refreshes++;
    final user = answer;
    if (user == null) throw const SessionCheckFailed();
    state = AsyncData(_session(user));
    return true;
  }
}

final _reviewer = _signedIn.copyWith(
  restrictedRedirectPath: null,
  isOnboardingAdmin: true,
);

void main() {
  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 5; i++) {
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pump(const Duration(milliseconds: 300));
    }
  }

  Future<ProviderContainer> open(
    WidgetTester tester,
    _Auth auth, {
    int status = 403,
  }) async {
    final container = ProviderContainer(
      overrides: [
        authStateProvider.overrideWith(() => auth),
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000'))
            ..httpClientAdapter = _Answers(status),
        ),
      ],
    );
    addTearDown(container.dispose);
    await container.read(authStateProvider.future);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const MaterialApp(home: ApplicantOnboardingScreen()),
      ),
    );
    await settle(tester);
    return container;
  }

  /// Where the router sends [container]'s user from the applicant screen.
  String? next(ProviderContainer container) {
    final user = container.read(authStateProvider).value?.user;
    return appRedirect(
      sessionChecked: true,
      authenticated: user != null,
      workspaceReady: false,
      location: AppRoutes.applicantOnboarding,
      applicantOnboarding: needsApplicantOnboarding(user),
      onboardingReviewer: isOnboardingReviewerOnly(user),
    );
  }

  testWidgets('a refused reviewer goes to the review queue by themself', (
    tester,
  ) async {
    final auth = _Auth(_reviewer);
    final container = await open(tester, auth);
    expect(auth.refreshes, 1);
    expect(next(container), AppRoutes.onboardingReview);
    expect(find.text('We couldn’t load your application.'), findsNothing);
  });

  testWidgets('Retry asks who they are again after a lost session check', (
    tester,
  ) async {
    final auth = _Auth(null);
    final container = await open(tester, auth);
    expect(find.text('We couldn’t load your application.'), findsOneWidget);
    auth.answer = _reviewer;
    await tester.tap(find.text('Retry'));
    await settle(tester);
    expect(auth.refreshes, 2);
    expect(next(container), AppRoutes.onboardingReview);
  });

  testWidgets('a refused applicant still sees the failure, checked once', (
    tester,
  ) async {
    final auth = _Auth(_signedIn.copyWith(onboardingRequired: true));
    await open(tester, auth);
    expect(auth.refreshes, 1);
    expect(find.text('We couldn’t load your application.'), findsOneWidget);
  });

  testWidgets('a server error is not a refusal: the session is not read', (
    tester,
  ) async {
    final auth = _Auth(_reviewer);
    await open(tester, auth, status: 500);
    expect(auth.refreshes, 0);
    expect(find.text('We couldn’t load your application.'), findsOneWidget);
  });
}
