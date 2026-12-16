// Shared setup for the branch request tests (RON-366, RON-367): a small
// stateful server, the documents and a screen pump with real routes.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

const branchWorkspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

final branchPdf = Uint8List.fromList(utf8.encode('%PDF-1.4 example'));

/// A branch request as the server answers it.
Map<String, Object?> branchRequestJson({
  String id = 'r1',
  String type = 'new',
  String status = 'submitted',
  int version = 1,
  int? branchId,
  Map<String, Object?> details = const {},
  Map<String, Object?>? current,
  List<Map<String, Object?>>? documents,
  List<Map<String, Object?>> corrections = const [],
  String? reviewNote,
  List<String>? updated,
}) => {
  'id': id,
  'type': type,
  'status': status,
  'version': version,
  'companyId': 'c1',
  'companyName': 'North Trading Demo',
  'branchId': branchId,
  'requestedBy': {'name': 'Olive Owner', 'email': 'owner@example.com'},
  'details': {
    'code': '002',
    'tinBranchSuffix': '00002',
    'name': 'Davao',
    'address': '2 Example Street, Davao City',
    'rdo': 'RDO 113A',
    ...details,
  },
  'current': current,
  'documents':
      documents ??
      [
        {
          'id': 'd1',
          'kind': 'bir-registration',
          'name': 'cor.pdf',
          'size': 16,
          'mimeType': 'application/pdf',
        },
      ],
  'corrections': corrections,
  'reviewNote': reviewNote,
  'updated': ?updated,
  'submittedAt': '2026-12-15T01:00:00.000Z',
  'updatedAt': '2026-12-15T01:00:00.000Z',
};

/// How the next write loses its answer.
enum Lost {
  /// The server did it, but its answer never came.
  afterSaving,

  /// The request never reached the server.
  beforeSaving,
}

class BranchServer implements HttpClientAdapter {
  bool approvalRequired = true;
  final requests = <RequestOptions>[];
  final open = <Map<String, Object?>>[];
  final branches = <Map<String, Object?>>[
    _branch(1, '000', 'Head Office', '00000'),
    _branch(2, '001', 'Cebu', ''),
  ];

  /// Answers for the next writes: a status, a `(status, body)` or a [Lost].
  final answers = <Object>[];

  static Map<String, Object?> _branch(
    int id,
    String code,
    String name,
    String suffix,
  ) => {
    'id': id,
    'code': code,
    'name': name,
    'address': '$name street',
    'tinBranchSuffix': suffix,
    'isHeadOffice': code == '000',
    'isActive': true,
  };

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  /// The JSON part of a multipart request.
  static Map<String, Object?> requestOf(RequestOptions options) => Map.from(
    jsonDecode(
          (options.data as FormData).fields
              .singleWhere((field) => field.key == 'request')
              .value,
        )
        as Map,
  );

  static String? keyOf(RequestOptions options) =>
      options.headers['Idempotency-Key'] as String?;

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Never _drop(RequestOptions options) => throw DioException.connectionError(
    requestOptions: options,
    reason: 'lost',
  );

  Object? _submit(RequestOptions options) {
    final sent = requestOf(options);
    final id = sent['id'];
    final details = Map<String, Object?>.from(sent['details']! as Map);
    if (id == null) {
      final saved = branchRequestJson(
        id: 'r${open.length + 1}',
        type: sent['branchId'] == null ? 'new' : 'change',
        branchId: sent['branchId'] as int?,
        details: details,
      );
      open.add(saved);
      return saved;
    }
    final at = open.indexWhere((request) => request['id'] == id);
    return open[at] = {
      ...open[at],
      'details': details,
      'status': 'submitted',
      'version': (sent['version']! as int) + 1,
    };
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (options.method == 'POST') {
      final next = answers.isEmpty ? 200 : answers.removeAt(0);
      if (next == Lost.beforeSaving) _drop(options);
      if (next is (int, Object?)) return _json(next.$2, next.$1);
      if (next is int && next >= 300) {
        return _json({'message': 'Server words'}, next);
      }
      Object? body;
      if (path.endsWith('/cancel')) {
        final id = options.uri.pathSegments.reversed.elementAt(1);
        open.removeWhere((request) => request['id'] == id);
        body = {'ok': true};
      } else {
        body = _submit(options);
      }
      if (next == Lost.afterSaving) _drop(options);
      return _json(body, 201);
    }
    if (path.endsWith('/einvoice/branches')) {
      return _json({
        'ready': true,
        'canWrite': true,
        'actorBranchId': null,
        'branches': branches,
        'series': const <Object?>[],
        if (approvalRequired) ...{
          'approvalRequired': true,
          'requests': [
            for (final r in open)
              {
                for (final key in ['id', 'type', 'status', 'branchId'])
                  key: r[key],
              },
          ],
        },
      });
    }
    if (path.endsWith('/einvoice/branch-series')) return _json(const []);
    if (path.endsWith('/branch-requests')) return _json(open);
    return _json({'message': 'unexpected'}, 404);
  }

  @override
  void close({bool force = false}) {}
}

class FakeDocumentPicker implements ApplicantDocumentPicker {
  PickedApplicantDocument next = PickedApplicantDocument(
    name: 'cor-new.pdf',
    bytes: branchPdf,
    fromFile: true,
  );

  @override
  Future<PickedApplicantDocument?> takePhoto() async => next;

  @override
  Future<PickedApplicantDocument?> choosePhoto() async => next;

  @override
  Future<PickedApplicantDocument?> chooseFile() async => next;
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

class _Auth extends AuthState {
  _Auth(this.user);

  final UserModel? user;

  @override
  Future<SessionModel?> build() async => switch (user) {
    final user? => SessionModel(
      session: const SessionData(token: 't'),
      user: user,
    ),
    null => null,
  };
}

Access branchAccess({bool admin = true, bool reviewer = false}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/accounting/company-profile'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: admin,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
    canReviewOnboarding: reviewer,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The parts of one test: the server, the picker and the local records.
class BranchHarness {
  final server = BranchServer();
  final picker = FakeDocumentPicker();
  final db = LocalDatabase(NativeDatabase.memory());
  late final records = OperationRecordStore(database: (_) async => db);

  Future<List<OperationRecord>> saved() => db.select(db.operationRecords).get();

  Future<void> pump(
    WidgetTester tester, {
    required List<RouteBase> routes,
    required String at,
    Access? access,
    HttpClientAdapter? adapter,
    UserModel? user,
    Size size = const Size(800, 3200),
    double textScale = 1,
    bool dark = false,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    final container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = adapter ?? server
            ..interceptors.add(IdempotencyInterceptor()),
        ),
        accessProvider.overrideWith((ref) async => access ?? branchAccess()),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        authStateProvider.overrideWith(() => _Auth(user)),
        currentWorkspaceProvider.overrideWithValue(branchWorkspace),
        operationRecordStoreProvider.overrideWithValue(records),
        applicantDocumentPickerProvider.overrideWithValue(picker),
      ],
    );
    addTearDown(container.dispose);
    final router = GoRouter(initialLocation: at, routes: routes);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          theme: dark
              ? FlexThemeConfig.dark(AppColorScheme.brand)
              : FlexThemeConfig.light(AppColorScheme.brand),
          routerConfig: router,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }
}

Future<void> tapBranch(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}
