// SET-6: stale production-terminal errors go when training mode, or the
// status, is changed back (Release 2 polish).
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/features/setup/presentation/screens/pos_terminals_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];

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
    if (path.endsWith('/workspace-data/branches')) {
      return _json({
        'records': [
          {
            'id': '1',
            'code': '00001',
            'name': 'Head Office',
            'address': 'Main street',
            'isHeadOffice': 'Yes',
            'status': 'Active',
          },
        ],
      });
    }
    if (path.endsWith('/workspace-data/pos-terminals') &&
        options.method == 'GET') {
      return _json({
        'records': [
          {
            'id': '1',
            'referenceNo': 'POS-2026-0001',
            'status': 'Active',
            'terminalCode': 'POS-01',
            'machineIdentificationNo': 'MIN-1',
            'serialNo': 'SN-1',
            'model': 'T1',
            'branch': 'Head Office',
            'branchId': '1',
            'branchStatus': 'Active',
            'permitToUseNo': '',
            'accreditationNo': '',
            'softwareVersion': '1.0.0',
            'onlineStatus': 'Offline',
            'trainingMode': 'Enabled',
            'notes': '',
          },
        ],
      });
    }
    return _json({'message': 'unexpected'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

AccessFacts _facts() => AccessFacts(
  allowedRoutes: {'/accounting/pos-terminals'},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  group('SET-6: stale production-terminal errors', () {
    final server = _Server();

    Future<void> pump(WidgetTester tester) async {
      tester.view.physicalSize = const Size(800, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final f = _facts();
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
          currentWorkspaceProvider.overrideWithValue(_workspace),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(home: Scaffold(body: PosTerminalsScreen())),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('POS-01'));
      await tester.pumpAndSettle();
    }

    Future<void> choose(
      WidgetTester tester,
      String label,
      String option,
    ) async {
      final menu = find.ancestor(
        of: find.text(label),
        matching: find.byWidgetPredicate((w) => w is DropdownButtonFormField),
      );
      await tester.ensureVisible(menu);
      await tester.tap(menu);
      await tester.pumpAndSettle();
      await tester.tap(find.text(option).last);
      await tester.pumpAndSettle();
    }

    Future<void> save(WidgetTester tester) async {
      await tester.ensureVisible(find.text('Save terminal'));
      await tester.tap(find.text('Save terminal'));
      await tester.pumpAndSettle();
    }

    const production = 'An active production terminal needs this';
    const banner = 'Not saved. Check the highlighted fields.';

    testWidgets('turning training mode back on clears them and the banner', (
      tester,
    ) async {
      await pump(tester);
      await choose(tester, 'Training mode', 'Disabled');
      await save(tester);
      expect(find.textContaining(production), findsNWidgets(2));
      expect(find.text(banner), findsOneWidget);

      await choose(tester, 'Training mode', 'Enabled');
      expect(find.textContaining(production), findsNothing);
      expect(find.text(banner), findsNothing);
    });

    testWidgets('a different status clears them too', (tester) async {
      await pump(tester);
      await choose(tester, 'Training mode', 'Disabled');
      await save(tester);
      expect(find.textContaining(production), findsNWidgets(2));

      await choose(tester, 'Status', 'Draft');
      expect(find.textContaining(production), findsNothing);
      expect(find.text(banner), findsNothing);
    });

    testWidgets('other errors and the banner stay until they are fixed', (
      tester,
    ) async {
      await pump(tester);
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Terminal code'),
        '',
      );
      await choose(tester, 'Training mode', 'Disabled');
      await save(tester);
      expect(find.text('Terminal code is required.'), findsOneWidget);
      expect(find.textContaining(production), findsNWidgets(2));

      await choose(tester, 'Training mode', 'Enabled');
      expect(find.textContaining(production), findsNothing);
      expect(find.text('Terminal code is required.'), findsOneWidget);
      expect(find.text(banner), findsOneWidget);
    });

    testWidgets('switching back to production re-checks on the next save', (
      tester,
    ) async {
      await pump(tester);
      await choose(tester, 'Training mode', 'Disabled');
      await save(tester);
      await choose(tester, 'Training mode', 'Enabled');
      expect(find.textContaining(production), findsNothing);

      await choose(tester, 'Training mode', 'Disabled');
      // Nothing is shown until Save runs the rules again.
      expect(find.textContaining(production), findsNothing);
      await save(tester);
      expect(find.textContaining(production), findsNWidgets(2));
    });
  });
}
