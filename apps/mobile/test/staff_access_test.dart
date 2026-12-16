// SET-10: staff page grants and branch assignment (M23, G08).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/data/staff_access.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_form_screen.dart';
import 'package:mobile/features/setup/presentation/screens/staff_access_screen.dart';
import 'package:mobile/features/setup/presentation/screens/user_management_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

const _invoice = '/accounting/sales-invoice';
const _customers = '/accounting/customers';

Map<String, Object?> _user(
  String id,
  String name, {
  String role = 'accountant',
  bool isAdmin = false,
  bool platform = false,
  int? branchId = 1,
  List<String> routes = const [dashboardPage, _invoice],
}) => {
  'id': id,
  'companyId': 'c1',
  'email': '$id@example.com',
  'name': name,
  'role': role,
  'isAdmin': isAdmin,
  'isPlatformAdmin': platform,
  'isSuspended': false,
  'branchId': branchId,
  'allowedRoutes': routes,
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> users = [
    _user('a1', 'Admin Ana', role: 'super_administrator', isAdmin: true),
    _user('s1', 'Staff Sam'),
  ];
  final requests = <RequestOptions>[];
  (int, Object?)? saveAnswer;
  bool loseNextSave = false;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/branch-workspaces')) {
      return _json({
        'companyId': 'c1',
        'isAdmin': true,
        'assignedBranchId': null,
        'branches': [
          {'id': 1, 'name': 'Head Office', 'code': 'HO', 'isHeadOffice': true},
          {'id': 2, 'name': 'Annex', 'code': 'AX', 'isHeadOffice': false},
        ],
      });
    }
    if (options.method == 'GET' && path.endsWith('/users')) return _json(users);
    if (options.method == 'PATCH') {
      if (loseNextSave) {
        loseNextSave = false;
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      final answer = saveAnswer;
      saveAnswer = null;
      if (answer != null) return _json(answer.$2, status: answer.$1);
      return _json({'id': 's1'});
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  List<RequestOptions> get saves =>
      requests.where((r) => r.method == 'PATCH').toList();

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts({
  bool readOnly = false,
  bool grant = true,
  bool admin = true,
}) => AccessFacts(
  allowedRoutes: {if (grant) '/accounting/user-management'},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: admin,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _CompanyId extends Notifier<String> {
  @override
  String build() => 'c1';

  void set(String id) => state = id;
}

final _companyId = NotifierProvider<_CompanyId, String>(_CompanyId.new);

void main() {
  late _Server server;
  late ProviderContainer container;
  setUp(() => server = _Server());

  Future<void> pump(
    WidgetTester tester, {
    AccessFacts? facts,
    Widget home = const StaffAccessScreen(),
  }) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final f = facts ?? _facts();
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(f, computeCapabilities(f)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentWorkspaceProvider.overrideWith(
          (ref) => Workspace(
            userId: 'a1',
            companyId: ref.watch(_companyId),
            companyName: 'Example',
            branchId: 1,
            branchName: 'Head Office',
            canSwitchCompany: false,
            canSwitchBranch: false,
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    container = c;
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp(home: home),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, String name) async {
    await tester.tap(find.text(name));
    await tester.pumpAndSettle();
  }

  CheckboxListTile box(WidgetTester tester, String route) =>
      tester.widget(find.byKey(ValueKey('page-$route')));

  Future<void> save(WidgetTester tester) async {
    await tester.tap(find.widgetWithText(FilledButton, 'Save access'));
    await tester.pumpAndSettle();
  }

  group('the change sent', () {
    test('is empty when nothing changed, whatever the order', () {
      expect(
        staffAccessChanges(
          savedPages: [dashboardPage, _invoice],
          pages: [_invoice, dashboardPage],
          savedBranchId: 1,
          branchId: 1,
        ),
        isEmpty,
      );
    });

    test('keeps Dashboard and grants the checklist does not show', () {
      final changes = staffAccessChanges(
        savedPages: [dashboardPage, '/accounting/new-page'],
        pages: ['/accounting/new-page', _customers],
        savedBranchId: 1,
        branchId: 2,
      );
      expect(changes['allowedRoutes'], [
        dashboardPage,
        '/accounting/new-page',
        _customers,
      ]);
      expect(changes['branchId'], 2);
    });

    test('offers exactly the server\'s staff pages', () {
      final source = File(
        '../../packages/contracts/src/app-routes.ts',
      ).readAsStringSync();
      final named = {
        for (final m in RegExp(
          r'export const (\w+) = "(/[^"]*)" as const',
        ).allMatches(source))
          m[1]!: m[2]!,
      };
      final visitable = [
        for (final m in RegExp(r'path: ("[^"]+"|[A-Z_]+),').allMatches(source))
          m[1]!.startsWith('"') ? m[1]!.replaceAll('"', '') : named[m[1]]!,
      ];
      const adminOnly = {
        '/accounting/client-workspaces',
        '/accounting/user-management',
        '/accounting/users-roles',
        '/accounting/company-profile',
        '/accounting/branch-setup',
        // electronic-invoicing merge (2026-12-13): the server keeps these
        // out of ACCOUNTANT_APP_ROUTE_PATHS too.
        '/accounting/taxpayer-export',
        '/accounting/operations-report',
        '/accounting/incident-reports',
        '/accounting/release-log',
        // electronic-invoicing applicant onboarding (approved append): the
        // server keeps the reviewers' page out of company grants too.
        '/accounting/onboarding-applications',
      };
      final offered = [
        for (final (_, pages) in staffPageGroups)
          for (final page in pages) page.route,
      ];
      expect(offered.toSet(), visitable.toSet().difference(adminOnly));
      expect(offered.length, offered.toSet().length);
    });
  });

  testWidgets('checklist: Dashboard is locked and admin pages are absent', (
    tester,
  ) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    expect(box(tester, dashboardPage).value, isTrue);
    expect(box(tester, dashboardPage).onChanged, isNull);
    expect(box(tester, _invoice).value, isTrue);
    expect(box(tester, _customers).value, isFalse);
    expect(find.text('User Management'), findsNothing);
    expect(find.text('Company Profile'), findsNothing);
  });

  testWidgets('saving sends only the change, with a key', (tester) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    final sent = server.saves.single;
    expect(sent.uri.path, endsWith('/users/s1'));
    expect(sent.headers['Idempotency-Key'], isA<String>());
    expect(sent.data, {
      'allowedRoutes': [dashboardPage, _invoice, _customers],
    });
    expect(find.text('Access saved'), findsOneWidget);
  });

  testWidgets('a branch change alone leaves the grants untouched', (
    tester,
  ) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    await tester.tap(find.byKey(const ValueKey('branch')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('AX · Annex').last);
    await tester.pumpAndSettle();
    await save(tester);
    expect(server.saves.single.data, {'branchId': 2});
  });

  testWidgets('no change sends nothing: Save is disabled', (tester) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Save access'),
          )
          .onPressed,
      isNull,
    );
    expect(find.text('All changes saved'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('staff without an active branch must be given one', (
    tester,
  ) async {
    server.users = [_user('s1', 'Staff Sam', branchId: 9)];
    await pump(tester);
    await open(tester, 'Staff Sam');
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    expect(find.text('Choose an active branch.'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('a refusal is shown, the choices kept and not resent', (
    tester,
  ) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    server.saveAnswer = (
      400,
      {'message': 'Select an active branch in this company.'},
    );
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    expect(
      find.text('Not saved: Choose an active branch of this company.'),
      findsOneWidget,
    );
    expect(find.textContaining('Select an active branch'), findsNothing);
    expect(box(tester, _customers).value, isTrue);
    expect(server.saves, hasLength(1));
  });

  for (final (status, fixed) in [
    (400, 'Not saved: Check the entries and try again.'),
    (409, 'Not saved: It conflicts with a saved record. Reload and try again.'),
  ]) {
    testWidgets('an unrecognised $status never shows the server text', (
      tester,
    ) async {
      await pump(tester);
      await open(tester, 'Staff Sam');
      server.saveAnswer = (status, {'message': 'constraint users_x failed'});
      await tester.tap(find.byKey(const ValueKey('page-$_customers')));
      await tester.pumpAndSettle();
      await save(tester);
      expect(find.text(fixed), findsOneWidget);
      expect(find.textContaining('users_x'), findsNothing);
    });
  }

  testWidgets('a 403 says the server did not accept it', (tester) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    server.saveAnswer = (403, {'message': 'denied'});
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    expect(
      find.textContaining('The server did not accept this change'),
      findsOneWidget,
    );
  });

  for (final (name, facts) in [
    ('a read-only workspace', _facts(readOnly: true)),
    ('a user who is not an Admin', _facts(admin: false)),
  ]) {
    testWidgets('$name can not change access', (tester) async {
      await pump(tester, facts: facts);
      await open(tester, 'Staff Sam');
      expect(box(tester, _customers).onChanged, isNull);
      expect(find.text('Save access'), findsNothing);
      expect(server.saves, isEmpty);
    });
  }

  testWidgets('without the page grant the screen is denied', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('Staff Sam'), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('an Admin has no branch or checklist to change', (tester) async {
    await pump(tester);
    await open(tester, 'Admin Ana');
    expect(find.textContaining('nothing to assign'), findsOneWidget);
    expect(find.byType(CheckboxListTile), findsNothing);
    expect(find.text('Save access'), findsNothing);
  });

  testWidgets('User Management opens the screen, for its page grant only', (
    tester,
  ) async {
    await pump(tester, home: const Scaffold(body: UserManagementScreen()));
    await tester.tap(find.text('Pages and branch access'));
    await tester.pumpAndSettle();
    expect(find.byType(StaffAccessScreen), findsOneWidget);
    expect(find.text('Staff Sam'), findsOneWidget);
  });

  testWidgets('access changed by someone else is not overwritten', (
    tester,
  ) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    server.users = [
      _user('s1', 'Staff Sam', routes: [dashboardPage]),
    ];
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    expect(find.textContaining('changed since you opened it'), findsOneWidget);
    expect(server.saves, isEmpty);
  });

  testWidgets('a lost answer is resent with the same key', (tester) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    server.loseNextSave = true;
    await tester.tap(find.byKey(const ValueKey('page-$_customers')));
    await tester.pumpAndSettle();
    await save(tester);
    expect(find.textContaining('The answer was lost'), findsOneWidget);
    // The server may have applied it: the resend must not be held back.
    server.users = [
      _user('s1', 'Staff Sam', routes: [dashboardPage, _invoice, _customers]),
    ];
    await save(tester);
    expect(server.saves, hasLength(2));
    expect(
      server.saves[1].headers['Idempotency-Key'],
      server.saves[0].headers['Idempotency-Key'],
    );
    expect(find.text('Access saved'), findsOneWidget);
  });

  testWidgets('a workspace switch closes the form and its open menu', (
    tester,
  ) async {
    await pump(tester);
    await open(tester, 'Staff Sam');
    await tester.tap(find.byKey(const ValueKey('branch')));
    await tester.pumpAndSettle();
    container.read(_companyId.notifier).set('c2');
    await tester.pumpAndSettle();
    expect(find.byType(StaffAccessFormScreen), findsNothing);
    expect(find.text('AX · Annex'), findsNothing);
  });
}
