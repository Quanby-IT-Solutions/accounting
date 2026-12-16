// SET-9: staff list, create, edit and deactivate (M23, G08).
import 'dart:convert';
import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/screens/user_management_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

Map<String, Object?> _user(
  String id,
  String name, {
  String role = 'accountant',
  bool admin = false,
  bool suspended = false,
  int? branchId = 1,
  String company = 'c1',
}) => {
  'id': id,
  'companyId': company,
  'email': '$id@example.com',
  'name': name,
  'fullname': null,
  'username': null,
  'position': null,
  'role': role,
  'isAdmin': admin,
  'isPlatformAdmin': false,
  'isSuspended': suspended,
  'lockedAt': null,
  'mustChangePassword': false,
  'branchId': admin ? null : branchId,
  'allowedRoutes': ['/dashboard'],
};

class _Server implements HttpClientAdapter {
  List<Map<String, Object?>> users = [
    _user('u1', 'Ada Admin', role: 'super_administrator', admin: true),
    _user('u2', 'Ben Books'),
    _user('u3', 'Cora Gone', suspended: true),
    _user('x1', 'Other Company', company: 'c2'),
  ];
  final requests = <RequestOptions>[];

  /// The next write's answer; `(0, null)` loses it.
  (int, Object?)? writeAnswer;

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
        ],
      });
    }
    if (options.method == 'GET' && path.endsWith('/users')) {
      return _json(users);
    }
    final answer = writeAnswer;
    writeAnswer = null;
    if (answer != null) {
      if (answer.$1 == 0) {
        throw DioException.connectionError(
          requestOptions: options,
          reason: 'lost',
        );
      }
      return _json(answer.$2, status: answer.$1);
    }
    return _json({'id': 'new'});
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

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

void main() {
  late _Server server;
  setUp(() => server = _Server());

  Future<void> pump(WidgetTester tester, {AccessFacts? facts}) async {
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
        currentWorkspaceProvider.overrideWithValue(
          const Workspace(
            userId: 'u1',
            companyId: 'c1',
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
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(home: Scaffold(body: UserManagementScreen())),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String key) => find.byKey(ValueKey(key));

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  test('only this company\'s users are read, and bad answers are refused', () {
    expect(parseStaffUsers(server.users, companyId: 'c1').map((u) => u.id), [
      'u1',
      'u2',
      'u3',
    ]);
    expect(
      () => parseStaffUsers({'users': []}, companyId: 'c1'),
      throwsA(isA<MalformedStaffUsers>()),
    );
  });

  testWidgets('the list shows counts and filters by role, status and text', (
    tester,
  ) async {
    await pump(tester);
    expect(find.text('Other Company'), findsNothing);
    for (final label in [
      'All roles (3)',
      'Admin (1)',
      'Accountant (Cashier) (2)',
      'All (3)',
      'Active (2)',
      'Inactive (1)',
    ]) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    expect(find.text('Ada Admin (you)'), findsOneWidget);

    await tap(tester, field('status-inactive'));
    expect(find.text('Cora Gone'), findsOneWidget);
    expect(find.text('Ben Books'), findsNothing);

    await tap(tester, field('status-all'));
    await tap(tester, field('role-admin'));
    expect(find.text('Ada Admin (you)'), findsOneWidget);
    expect(find.text('Ben Books'), findsNothing);

    await tap(tester, field('role-all'));
    await tester.enterText(
      find.widgetWithText(TextField, 'Search users'),
      'u2@',
    );
    await tester.pumpAndSettle();
    expect(find.text('Ben Books'), findsOneWidget);
    expect(find.text('Cora Gone'), findsNothing);
  });

  testWidgets('create needs a branch and a strong temporary password', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, find.text('Add user'));
    await tester.enterText(field('email'), 'New@Example.com');
    await tester.enterText(field('name'), 'New Person');
    await tester.enterText(field('password'), 'short');
    await tap(tester, find.text('Create user'));
    expect(find.text('Choose an active branch.'), findsOneWidget);
    expect(
      find.text('Password must be at least 12 characters long'),
      findsOneWidget,
    );
    expect(server.writes, isEmpty);

    final password = 'Aa1!-${Random.secure().nextInt(1 << 32)}-temporary';
    await tester.enterText(field('password'), password);
    await tap(tester, field('branch'));
    await tap(tester, find.text('HO · Head Office').last);
    await tap(tester, find.text('Create user'));

    final write = server.writes.single;
    expect(write.method, 'POST');
    expect(write.uri.path, endsWith('/users'));
    expect(write.headers['Idempotency-Key'], isNotNull);
    expect(write.data, {
      'email': 'new@example.com',
      'name': 'New Person',
      'password': password,
      'role': 'accountant',
      'branchId': 1,
    });
  });

  testWidgets('a name edit sends only the name', (tester) async {
    await pump(tester);
    await tap(tester, find.text('Ben Books'));
    // UX-023: an untouched account has nothing to save.
    await tester.scrollUntilVisible(
      find.text('Save user'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    FilledButton save() => tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, 'Save user'),
    );
    expect(save().onPressed, isNull);
    expect(find.text('All changes saved'), findsOneWidget);
    await tester.enterText(field('name'), 'Benjamin Books');
    await tester.pump();
    await tap(tester, find.text('Save user'));
    final write = server.writes.single;
    expect(write.method, 'PATCH');
    expect(write.uri.path, endsWith('/users/u2'));
    expect(write.data, {'name': 'Benjamin Books'});
  });

  testWidgets('delete deactivates after a confirmation, never deletes', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, find.text('Ben Books'));
    await tap(tester, find.text('Deactivate user'));
    await tap(tester, find.text('Cancel'));
    expect(server.writes, isEmpty);
    await tap(tester, find.text('Deactivate user'));
    await tap(tester, find.text('Deactivate'));
    final write = server.writes.single;
    expect(write.method, 'PATCH');
    expect(write.data, {'isSuspended': true});
  });

  testWidgets('your own account has no role change and no deactivation', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, find.text('Ada Admin (you)'));
    expect(find.text('You can not change your own role.'), findsOneWidget);
    expect(find.text('Deactivate user'), findsNothing);
    final role = tester.widget<DropdownButton<String>>(
      find.byType(DropdownButton<String>),
    );
    expect(role.onChanged, isNull);
  });

  testWidgets('a lost answer is not resent; saving again reuses the key', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, find.text('Ben Books'));
    await tester.enterText(field('position'), 'Bookkeeper');
    await tester.pump();
    server.writeAnswer = (0, null);
    await tap(tester, find.text('Save user'));
    expect(server.writes, hasLength(1));
    expect(find.textContaining('The answer was lost'), findsOneWidget);
    await tap(tester, find.text('Save user'));
    expect(server.writes, hasLength(2));
    expect(
      server.writes[1].headers['Idempotency-Key'],
      server.writes[0].headers['Idempotency-Key'],
    );
  });

  testWidgets('a refusal shows its reason and keeps the form', (tester) async {
    await pump(tester);
    await tap(tester, find.text('Ben Books'));
    await tester.enterText(field('email'), 'u1@example.com');
    await tester.pump();
    server.writeAnswer = (
      409,
      {'message': 'User with this email already exists'},
    );
    await tap(tester, find.text('Save user'));
    expect(
      find.text('Not saved: User with this email already exists'),
      findsOneWidget,
    );
  });

  testWidgets('a read-only workspace offers no writes', (tester) async {
    await pump(tester, facts: _facts(readOnly: true));
    expect(find.text('Add user'), findsNothing);
    expect(find.text(readOnlyReason), findsOneWidget);
    await tap(tester, find.text('Ben Books'));
    expect(find.text('Save user'), findsNothing);
    expect(find.text('Deactivate user'), findsNothing);
  });

  testWidgets('without the page grant the screen is denied', (tester) async {
    await pump(tester, facts: _facts(grant: false));
    expect(find.text('Ben Books'), findsNothing);
    expect(server.requests, isEmpty);
  });

  testWidgets('a non-admin with the grant cannot add or save', (tester) async {
    await pump(tester, facts: _facts(admin: false));
    expect(find.text('Add user'), findsNothing);
    await tap(tester, find.text('Ben Books'));
    expect(find.text('Save user'), findsNothing);
  });
}
