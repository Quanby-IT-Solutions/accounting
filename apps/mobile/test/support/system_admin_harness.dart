// Shared setup for the system administration tests (RON-368): synthetic
// records, the accounts, and the real routes over a fake server.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';

import 'admin_harness.dart';

const systemAdmin = UserModel(
  id: 'r1',
  name: 'Sample Reviewer',
  email: 'reviewer@example.test',
  isOnboardingAdmin: true,
  canViewSystemData: true,
);

/// The signed-in account; a test changes it to sign out or lose access.
class SignedInUser extends Notifier<UserModel?> {
  SignedInUser(this.first);

  final UserModel? first;

  @override
  UserModel? build() => first;

  void set(UserModel? user) => state = user;
}

typedef SystemApp = ({
  ProviderContainer container,
  GoRouter router,
  NotifierProvider<SignedInUser, UserModel?> user,
});

/// Opens [location] (relative to the system pages) as [user].
Future<SystemApp> pumpSystem(
  WidgetTester tester,
  AdminServer server, {
  String location = '',
  UserModel? user = systemAdmin,
  Size size = const Size(800, 2400),
  double textScale = 1,
  ThemeData? theme,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final signedIn = NotifierProvider<SignedInUser, UserModel?>(
    () => SignedInUser(user),
  );
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server,
      ),
      currentUserProvider.overrideWith((ref) => ref.watch(signedIn)),
    ],
  );
  addTearDown(container.dispose);
  final router = GoRouter(
    initialLocation: '$systemAdminPath$location',
    routes: [
      GoRoute(
        path: systemReviewPath,
        builder: (_, _) => const Scaffold(body: Text('Review queue')),
        routes: [
          systemAdminRoute(
            (title, body) => Scaffold(
              appBar: AppBar(title: Text(title)),
              body: SafeArea(child: body),
            ),
          ),
          GoRoute(
            path: 'branches',
            builder: (_, _) => const Scaffold(body: Text('Branch queue')),
          ),
        ],
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(theme: theme, routerConfig: router),
    ),
  );
  await settleAdmin(tester);
  return (container: container, router: router, user: signedIn);
}

/// Scrolls the list to the row showing [text] and opens it.
Future<void> tapSystemRow(WidgetTester tester, String text) async {
  final row = find.text(text);
  await tester.scrollUntilVisible(
    row,
    100,
    scrollable: find
        .descendant(
          of: find.byType(ListView),
          matching: find.byType(Scrollable),
        )
        .first,
  );
  await tapAdmin(tester, row);
}

/// Answers the system pages from [answers], by the path after
/// `/system-admin/`, or with [status] when it is not 200.
class SystemServer extends AdminServer {
  SystemServer(this.answers)
    : super(
        (options) => options.uri.path.endsWith('/onboarding/branch-requests')
            ? {'items': <Object?>[], 'total': 4, 'pending': 4}
            : null,
      );

  final Map<String, Object? Function(Map<String, dynamic> query)> answers;
  int status = 200;
  bool offline = false;

  Iterable<RequestOptions> to(String path) =>
      requests.where((r) => r.uri.path.endsWith('/system-admin/$path'));

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path.split('/system-admin/');
    if (path.length == 1) {
      return super.fetch(options, requestStream, cancelFuture);
    }
    requests.add(options);
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    final answer = answers[path[1]];
    final code = answer == null && status == 200 ? 404 : status;
    return ResponseBody.fromString(
      jsonEncode(
        code == 200
            ? answer!(options.queryParameters)
            : {'message': 'Server words https://example.invalid/x'},
      ),
      code,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }
}

Map<String, Object?> invoiceRow({
  int id = 7,
  String company = 'Alpha Sample Trading',
  String number = '0000000042',
  String status = 'partially_paid',
}) => {
  'id': id,
  'number': number,
  'companyId': 'alpha',
  'companyName': company,
  'branchName': 'Main',
  'customerName': 'Sample Buyer',
  'status': status,
  'salesType': 'charge',
  'issueDate': '2026-12-10',
  'netAmount': '1234567.89',
  'balanceDue': '100.10',
};

Map<String, Object?> auditRow({
  int id = 9,
  Map<String, Object?>? oldValues = const {'status': 'draft', 'note': ''},
  Map<String, Object?>? newValues = const {'status': 'posted', 'count': 2},
}) => {
  'id': id,
  'companyName': 'Alpha Sample Trading',
  'branchName': null,
  'userName': null,
  'action': 'invoice_post',
  'module': 'sales-invoice',
  'entityName': 'Invoice',
  'entityId': '7',
  'activity': 'Saved applicant-onboarding-v1/u9 page data',
  'oldValues': oldValues,
  'newValues': newValues,
  'ipAddress': '192.0.2.1',
  'createdAt': '2026-12-10T00:30:00.000Z',
};

Map<String, Object?> overviewAnswer({bool empty = false}) => {
  'companies': 1200,
  'users': 34,
  'issuedInvoices': 56,
  'pendingApplications': 3,
  'recentInvoices': empty ? <Object?>[] : [invoiceRow()],
  'recentActivity': empty ? <Object?>[] : [auditRow()],
};
