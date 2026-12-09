// WSP-1. Opt-in, on-device proof of switching seller and branch against a
// running sandbox (FND-2). Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/workspace_switch_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/app.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/sign_in_limit.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  final binding = IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  Map<String, dynamic> file() =>
      jsonDecode(File(credentialsPath).readAsStringSync())
          as Map<String, dynamic>;
  Map<String, dynamic> role(String name) => (file()['accounts'] as List)
      .cast<Map<String, dynamic>>()
      .firstWhere((item) => item['role'] == name);

  tearDownAll(() async => const FlutterSecureStorage().deleteAll());

  /// Pumps the real app over a real client, as main.dart does.
  Future<ApiClient> launch(WidgetTester tester) async {
    await const FlutterSecureStorage().deleteAll();
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sharedPreferencesProvider.overrideWithValue(prefs),
          secureStorageProvider.overrideWithValue(storage),
          dioProvider.overrideWithValue(client.dio),
          cookieJarProvider.overrideWithValue(client.cookieJar),
          workspaceInterceptorProvider.overrideWithValue(
            client.workspaceInterceptor,
          ),
          contextGenerationInterceptorProvider.overrideWithValue(
            client.contextGenerationInterceptor,
          ),
          sessionInterceptorProvider.overrideWithValue(
            client.sessionInterceptor,
          ),
        ],
        child: const App(),
      ),
    );
    await tester.pumpAndSettle(const Duration(seconds: 1));
    return client;
  }

  /// Waits for [finder], pumping, up to [seconds].
  Future<void> until(
    WidgetTester tester,
    Finder finder, {
    int seconds = 30,
  }) async {
    for (var i = 0; i < seconds * 4 && finder.evaluate().isEmpty; i++) {
      await tester.pump(const Duration(milliseconds: 250));
    }
    await tester.pumpAndSettle();
    if (finder.evaluate().isEmpty) {
      final shown = find
          .byType(Text)
          .evaluate()
          .map((e) => (e.widget as Text).data)
          .whereType<String>()
          .join(' | ');
      fail('Waited for $finder. On screen: $shown');
    }
  }

  /// Signs in through the sign-in screen (shared sign-in limit policy).
  Future<void> signIn(WidgetTester tester, Map<String, dynamic> who) =>
      signInThroughScreen(
        tester,
        email: who['email'] as String,
        password: who['password'] as String,
      );

  final switchButton = find.widgetWithText(TextButton, 'Switch');

  /// A client in [who]'s portfolio that has at least one branch, probed
  /// with its own sign-in (a separate server session).
  Future<(String, Map<String, dynamic>)> clientWithBranches(
    Map<String, dynamic> who,
  ) async {
    final probe = Dio(
      BaseOptions(
        baseUrl: ApiConstants.baseUrl,
        headers: {'Origin': Uri.parse(ApiConstants.baseUrl).origin},
        validateStatus: (_) => true,
      ),
    );
    String? cookie;
    Future<Response<dynamic>> call(
      String method,
      String url, [
      Object? data,
    ]) async {
      final response = await probe.request<dynamic>(
        url,
        data: data,
        options: Options(method: method, headers: {'cookie': ?cookie}),
      );
      final set = response.headers['set-cookie'];
      if (set != null && set.isNotEmpty) {
        cookie = set.map((c) => c.split(';').first).join('; ');
      }
      return response;
    }

    var signIn = await call('POST', ApiConstants.signIn, {
      'email': who['email'],
      'password': who['password'],
    });
    if (signIn.statusCode == 429) {
      await Future<void>.delayed(const Duration(seconds: 61));
      signIn = await call('POST', ApiConstants.signIn, {
        'email': who['email'],
        'password': who['password'],
      });
    }
    expect(signIn.statusCode, 200);
    final directory =
        (await call('GET', ApiConstants.clientWorkspaces)).data
            as Map<String, dynamic>;
    for (final listed
        in (directory['workspaces'] as List).cast<Map<String, dynamic>>()) {
      if (listed['isHome'] == true || listed['canEnter'] != true) continue;
      await call('POST', ApiConstants.switchClientWorkspace, {
        'companyId': listed['id'],
      });
      final branches = (await call('GET', ApiConstants.branchWorkspaces)).data;
      if (branches is Map && (branches['branches'] as List).isNotEmpty) {
        await call('POST', ApiConstants.signOut, const <String, dynamic>{});
        return (listed['id'] as String, listed);
      }
    }
    fail('No client in the portfolio has a branch');
  }

  ProviderContainer containerOf(WidgetTester tester) =>
      ProviderScope.containerOf(tester.element(find.byType(App)));

  Future<Map<String, dynamic>> sessionUser(ApiClient client) async =>
      ((await client.dio.get<dynamic>(
                ApiConstants.getSession,
                queryParameters: const {'disableRefresh': 'true'},
              )).data
              as Map)['user']
          as Map<String, dynamic>;

  testWidgets(
    'AC1-AC2: a firm administrator switches seller from the banner; the '
    'server session moves and the context generation advances',
    (tester) async {
      final semantics = tester.ensureSemantics();
      final client = await launch(tester);
      await signIn(tester, role('firm-admin'));

      // Sign-in workspace choice: the firm, then its preselected branch.
      await until(tester, find.text('Seller company'));
      await tester.tap(find.text('Your firm'));
      // A single branch opens by itself; several ask once.
      await until(
        tester,
        find.byWidgetPredicate(
          (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
        ),
      );
      if (find.text('Continue').evaluate().isNotEmpty) {
        await tester.tap(find.text('Continue'));
      }
      await until(tester, find.byType(NavigationBar));
      final firm = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(find.text(firm.companyName), findsOneWidget);

      // The banner's switch opens the seller directory with invoice counts.
      await until(tester, switchButton);
      await tester.tap(switchButton);
      await until(tester, find.text('Seller'));
      expect(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.textContaining(
            RegExp(r'^(Your firm · )?\d+ invoices?$'),
          ),
        ),
        findsWidgets,
        reason: 'every seller shows its invoice count',
      );
      // A client with branches (the sandbox's own new client has none until
      // its setup is done, WSP-3). Found with a second, separate session, so
      // the app's own session is not moved.
      final (client0, listed) = await clientWithBranches(role('firm-admin'));
      final name =
          ((listed['tradeName'] as String?)?.trim().isNotEmpty ?? false)
          ? listed['tradeName'] as String
          : listed['name'] as String;
      final clientTile = find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text(name),
      );
      expect(clientTile, findsOneWidget);
      expect(
        find.descendant(
          of: find.ancestor(of: clientTile, matching: find.byType(ListTile)),
          matching: find.text(
            '${listed['invoiceCount']} invoice'
            '${listed['invoiceCount'] == 1 ? '' : 's'}',
          ),
        ),
        findsOneWidget,
        reason: 'the client shows the server\'s invoice count',
      );
      await binding.takeScreenshot('wsp1-switcher').catchError((_) => <int>[]);
      await tester.tap(clientTile);
      await until(tester, find.textContaining('Switch to'));
      await tester.tap(find.widgetWithText(FilledButton, 'Switch'));

      // The new company's branch: chosen automatically or confirmed once.
      for (var i = 0; i < 120; i++) {
        await tester.pump(const Duration(milliseconds: 250));
        if (find.text('Continue').evaluate().isNotEmpty ||
            (find.byType(NavigationBar).evaluate().isNotEmpty &&
                containerOf(tester).read(currentWorkspaceProvider)?.companyId ==
                    client0)) {
          break;
        }
      }
      if (find.text('Continue').evaluate().isNotEmpty) {
        await tester.tap(find.text('Continue'));
      }
      await until(tester, find.byType(NavigationBar));
      final now = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(now.companyId, client0);
      expect(now.generation, greaterThan(firm.generation));
      expect(find.text(now.companyName), findsOneWidget);
      expect(find.text(firm.companyName), findsNothing);
      // The server session moved with it (POST /client-workspaces/switch).
      expect((await sessionUser(client))['companyId'], client0);
      // Every request is now bound to the client.
      expect(client.workspaceInterceptor.headers?.companyId, client0);
      expect(client.contextGenerationInterceptor.generation, now.generation);

      // Screen readers hear the new context and the switch (live tree).
      expect(
        find.semantics.byLabel(
          RegExp('^Workspace: ${RegExp.escape(now.companyName)}, '),
        ),
        findsOne,
      );
      expect(find.semantics.byLabel('Switch workspace'), findsOne);

      // AC4 on the device: All branches reads as reporting, and creating an
      // invoice is disabled with the reason.
      await tester.tap(switchButton);
      await until(tester, find.text('All branches (reporting)'));
      await tester.tap(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.text('All branches (reporting)'),
        ),
      );
      await until(tester, find.textContaining('Switch to'));
      await tester.tap(find.widgetWithText(FilledButton, 'Switch'));
      for (var i = 0; i < 120; i++) {
        await tester.pump(const Duration(milliseconds: 250));
        if (containerOf(tester).read(currentWorkspaceProvider)?.branchId ==
                null &&
            find.byType(NavigationBar).evaluate().isNotEmpty) {
          break;
        }
      }
      await tester.pumpAndSettle();
      final all = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(all.branchId, isNull);
      expect(all.generation, greaterThan(now.generation));
      expect(client.workspaceInterceptor.headers?.branch, 'all');
      expect(
        find.descendant(
          of: find.byType(WorkspaceBanner),
          matching: find.text('All branches (reporting)'),
        ),
        findsOneWidget,
      );
      expect(
        find.semantics.byLabel(
          '${'Workspace: ${now.companyName}'}, All branches (reporting)',
        ),
        findsOne,
      );
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text('Invoices'),
        ),
      );
      await until(tester, find.text('New invoice'));
      final create = tester.widget<FilledButton>(
        find.ancestor(
          of: find.text('New invoice'),
          matching: find.byType(FilledButton),
        ),
      );
      expect(create.onPressed, isNull);
      expect(
        find.text(
          'All branches is for reporting. Choose a branch to create or post.',
        ),
        findsWidgets,
      );
      semantics.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'AC3 + AC5: staff stay in their assigned branch with no switcher; a '
    'switch sent anyway is refused and the app stays in its context',
    (tester) async {
      final semantics = tester.ensureSemantics();
      final client = await launch(tester);
      await signIn(tester, role('branch-staff'));
      await until(tester, find.byType(NavigationBar));
      final staff = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(staff.branchId, isNotNull, reason: 'the assigned branch');
      expect(staff.canSwitch, isFalse);
      expect(switchButton, findsNothing);
      expect(find.text('Switch'), findsNothing);
      expect(find.byType(WorkspaceBanner), findsOneWidget);
      expect(find.text(staff.companyName), findsOneWidget);

      // Sent anyway, outside the app's UI.
      final refused = await client.dio.post<dynamic>(
        ApiConstants.switchClientWorkspace,
        data: {'companyId': file()['clientWorkspaceId']},
        options: Options(validateStatus: (_) => true),
      );
      expect(refused.statusCode, 403);
      expect((await sessionUser(client))['companyId'], staff.companyId);

      // And through the app's own switch: refused without a request.
      final outcome = await containerOf(tester)
          .read(workspaceControllerProvider.notifier)
          .switchTo(file()['clientWorkspaceId'] as String);
      expect(outcome, SwitchOutcome.denied);
      await tester.pumpAndSettle();
      final after = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(after.companyId, staff.companyId);
      expect(after.branchId, staff.branchId);
      expect(find.byType(NavigationBar), findsOneWidget);
      semantics.dispose();
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'keyboard: Tab reaches Switch, Enter opens the switcher, Escape closes '
    'it, and Tab moves on to the tabs',
    (tester) async {
      await launch(tester);
      await signIn(tester, role('firm-admin'));
      await until(tester, find.text('Seller company'));
      await tester.tap(find.text('Your firm'));
      await until(
        tester,
        find.byWidgetPredicate(
          (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
        ),
      );
      if (find.text('Continue').evaluate().isNotEmpty) {
        await tester.tap(find.text('Continue'));
      }
      await until(tester, switchButton);

      bool focusIn(Finder area) {
        final focused = FocusManager.instance.primaryFocus?.context;
        return focused != null &&
            find
                .ancestor(
                  of: find.byElementPredicate((e) => identical(e, focused)),
                  matching: area,
                )
                .evaluate()
                .isNotEmpty;
      }

      Future<bool> tabTo(Finder area) async {
        for (var i = 0; i < 30 && !focusIn(area); i++) {
          await tester.sendKeyEvent(LogicalKeyboardKey.tab);
          await tester.pump();
        }
        return focusIn(area);
      }

      expect(await tabTo(switchButton), isTrue, reason: 'Tab reaches Switch');
      // Reading order: the app bar's theme button comes just before Switch.
      await tester.sendKeyDownEvent(LogicalKeyboardKey.shiftLeft);
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.shiftLeft);
      await tester.pump();
      expect(focusIn(find.byType(AppBar)), isTrue, reason: 'before: app bar');
      await tester.sendKeyEvent(LogicalKeyboardKey.tab);
      await tester.pump();
      expect(focusIn(switchButton), isTrue, reason: 'then: Switch');
      await tester.sendKeyEvent(LogicalKeyboardKey.enter);
      await until(tester, find.text('Seller'));
      expect(find.byType(BottomSheet), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byType(BottomSheet), findsNothing);
      // Focus returns to the control that opened the sheet.
      expect(focusIn(switchButton), isTrue, reason: 'focus restored');
      expect(
        await tabTo(find.byType(NavigationBar)),
        isTrue,
        reason: 'Tab moves on to the tabs',
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'a seller with no branch yet: the firm administrator is brought back to '
    'the workspace they had, on screen and on the server',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, role('firm-admin'));
      await until(tester, find.text('Seller company'));
      await tester.tap(find.text('Your firm'));
      await until(
        tester,
        find.byWidgetPredicate(
          (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
        ),
      );
      if (find.text('Continue').evaluate().isNotEmpty) {
        await tester.tap(find.text('Continue'));
      }
      await until(tester, switchButton);
      final firm = containerOf(tester).read(currentWorkspaceProvider)!;

      // The sandbox's own client has no branch until its setup is done.
      final branchless = file()['clientWorkspaceId'] as String;
      final listed =
          ((await client.dio.get<dynamic>(ApiConstants.clientWorkspaces)).data
                  as Map<String, dynamic>)['workspaces']
              as List;
      final row = listed.cast<Map<String, dynamic>>().firstWhere(
        (w) => w['id'] == branchless,
      );
      final name = ((row['tradeName'] as String?)?.trim().isNotEmpty ?? false)
          ? row['tradeName'] as String
          : row['name'] as String;

      await tester.tap(switchButton);
      await until(tester, find.text('Seller'));
      await tester.tap(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.text(name),
        ),
      );
      await until(tester, find.textContaining('Switch to'));
      await tester.tap(find.widgetWithText(FilledButton, 'Switch'));
      await until(
        tester,
        find.textContaining('has no branch you can open yet'),
      );

      final after = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(after.companyId, firm.companyId);
      expect(after.branchId, firm.branchId);
      expect(find.byType(NavigationBar), findsOneWidget);
      expect(find.text('Workspace not loaded'), findsNothing);
      expect((await sessionUser(client))['companyId'], firm.companyId);
      expect(client.workspaceInterceptor.headers?.companyId, firm.companyId);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );

  testWidgets(
    'a business administrator (workspace.branch.select, no '
    'workspace.company.switch) switches branch, is offered no seller, and '
    'a forced seller switch is refused',
    (tester) async {
      final client = await launch(tester);
      await signIn(tester, role('business-admin'));
      await until(
        tester,
        find.byWidgetPredicate(
          (w) => w is NavigationBar || (w is Text && w.data == 'Continue'),
        ),
      );
      if (find.text('Continue').evaluate().isNotEmpty) {
        await tester.tap(find.text('Continue'));
      }
      await until(tester, switchButton);
      final before = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(before.canSwitchCompany, isFalse);
      expect(before.canSwitchBranch, isTrue);

      await tester.tap(switchButton);
      await until(tester, find.textContaining('Branch of'));
      expect(
        find.descendant(
          of: find.byType(BottomSheet),
          matching: find.text('Seller'),
        ),
        findsNothing,
        reason: 'no seller choice without workspace.company.switch',
      );
      final other = find.descendant(
        of: find.byType(BottomSheet),
        matching: find.byWidgetPredicate(
          (w) =>
              w is ListTile &&
              w.onTap != null &&
              w.leading is Icon &&
              (w.leading as Icon).icon == Icons.account_tree_outlined,
        ),
      );
      expect(other, findsWidgets);
      await tester.tap(other.first);
      await until(tester, find.textContaining('Switch to'));
      await tester.tap(find.widgetWithText(FilledButton, 'Switch'));
      for (var i = 0; i < 120; i++) {
        await tester.pump(const Duration(milliseconds: 250));
        final now = containerOf(tester).read(currentWorkspaceProvider);
        if (now != null && now.branchId != before.branchId) break;
      }
      await tester.pumpAndSettle();
      final after = containerOf(tester).read(currentWorkspaceProvider)!;
      expect(after.companyId, before.companyId);
      expect(after.branchId, isNot(before.branchId));
      expect(after.generation, greaterThan(before.generation));
      expect(client.workspaceInterceptor.headers?.branch, after.branchHeader);
      expect(
        find.descendant(
          of: find.byType(WorkspaceBanner),
          matching: find.text(after.branchBannerLabel),
        ),
        findsOneWidget,
      );

      // Without workspace.company.switch, a seller switch sent anyway is
      // refused by the server and the app keeps its workspace.
      final refused = await client.dio.post<dynamic>(
        ApiConstants.switchClientWorkspace,
        data: {'companyId': file()['clientWorkspaceId']},
        options: Options(validateStatus: (_) => true),
      );
      expect(refused.statusCode, 403);
      expect((await sessionUser(client))['companyId'], before.companyId);
      expect(
        await containerOf(tester)
            .read(workspaceControllerProvider.notifier)
            .switchTo(file()['clientWorkspaceId'] as String),
        SwitchOutcome.denied,
      );
      expect(
        containerOf(tester).read(currentWorkspaceProvider)?.branchId,
        after.branchId,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 4)),
  );
}
