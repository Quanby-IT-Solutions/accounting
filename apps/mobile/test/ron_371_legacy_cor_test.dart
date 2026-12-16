// RON-371: the "Legacy COR reference" on the company profile, with the web's
// words and its rule: shown only while a reference is saved.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/setup/presentation/screens/company_profile_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

const _key = 'birCertificateOfRegistrationNo';
const _label = 'Legacy COR reference (optional)';
const _help =
    'An existing reference saved with this profile. Clear any placeholder, or '
    'keep the actual reference if available. This is not required from your '
    'certificate.';

class _Server implements HttpClientAdapter {
  _Server(String? reference)
    : record = {
        'id': 'c1',
        'referenceNo': 'CP-1',
        'legalName': 'Example Trading Corp.',
        'tradeName': 'Example Trading',
        'tin': '123-456-789-00000',
        'branchCode': '00000',
        'eInvoicePermitNo': 'PERMIT-9',
        // A field this screen does not edit.
        'logoAlt': 'Example logo',
        _key: ?reference,
      };

  Map<String, Object?> record;
  final drafts = <Map<String, Object?>>[];
  Map<String, Object?>? refusal;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final path = options.uri.path;
    var status = 404;
    Object? body = {'message': 'not in this test'};
    if (path.endsWith('/setup/module-records')) {
      status = 200;
      body = {
        'records': [record],
        'managedFields': const <String, Object?>{},
      };
    } else if (path.endsWith('/setup/save-step')) {
      final draft = ((options.data as Map)['draft'] as Map)
          .cast<String, Object?>();
      drafts.add(draft);
      if (refusal case final error?) {
        status = 400;
        body = {'error': error};
      } else {
        status = 201;
        body = {'ok': true};
        record = {...record, ...draft};
      }
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

Future<void> _pump(
  WidgetTester tester,
  _Server server, {
  Size size = const Size(800, 4000),
  double textScale = 1,
  Brightness brightness = Brightness.light,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  const facts = AccessFacts(
    allowedRoutes: {'/accounting/company-profile'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      ),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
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
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
        // As the shell shows it.
        home: const Scaffold(body: ContentWidth(child: CompanyProfileScreen())),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

final _field = find.widgetWithText(TextFormField, _label);
final _save = find.widgetWithText(FilledButton, 'Save company profile');

Future<void> _tapSave(WidgetTester tester) async {
  await tester.ensureVisible(_save);
  await tester.tap(_save);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('a saved reference shows with the web’s words and is edited and '
      'saved with the whole record', (tester) async {
    final server = _Server('COR-OLD');
    await _pump(tester, server);
    expect(_field, findsOneWidget);
    expect(find.text(_help), findsOneWidget);
    expect(tester.widget<TextFormField>(_field).controller!.text, 'COR-OLD');
    await tester.enterText(_field, 'COR-ACTUAL');
    await tester.pump();
    await _tapSave(tester);
    final draft = server.drafts.single;
    expect(draft[_key], 'COR-ACTUAL');
    expect(draft['legalName'], 'Example Trading Corp.');
    expect(draft['eInvoicePermitNo'], 'PERMIT-9');
    expect(draft['logoAlt'], 'Example logo');
    expect(find.text('Saved'), findsOneWidget);
    expect(_field, findsOneWidget);
  });

  testWidgets('cleared, it stays until the save, then goes', (tester) async {
    final server = _Server('SAMPLE-COR');
    await _pump(tester, server);
    await tester.enterText(_field, '');
    await tester.pump();
    expect(_field, findsOneWidget);
    await _tapSave(tester);
    expect(server.drafts.single[_key], '');
    expect(_field, findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a company without one never sees it, and other saves send it '
      'blank as before', (tester) async {
    for (final reference in [null, '', '  ']) {
      final server = _Server(reference);
      await _pump(tester, server);
      expect(_field, findsNothing, reason: '"$reference"');
      await tester.enterText(
        find.widgetWithText(
          TextFormField,
          'Trade / Registered Business Name',
        ), // RON-399
        'Example Plus',
      );
      await tester.pump();
      await _tapSave(tester);
      expect(server.drafts.single[_key], '');
      expect(server.drafts.single['eInvoicePermitNo'], 'PERMIT-9');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('a refusal shows on it, also when it was hidden', (tester) async {
    for (final reference in ['COR-OLD', null]) {
      final server = _Server(reference)
        ..refusal = {
          'message': 'Enter the actual reference.',
          'details': {'field': _key},
        };
      await _pump(tester, server);
      await tester.enterText(
        find.widgetWithText(
          TextFormField,
          'Trade / Registered Business Name',
        ), // RON-399
        'Example Plus',
      );
      await tester.pump();
      await _tapSave(tester);
      final input = tester.widget<TextField>(
        find.descendant(of: _field, matching: find.byType(TextField)),
      );
      expect(input.decoration?.errorText, 'Enter the actual reference.');
      await tester.pumpWidget(const SizedBox());
    }
  });

  for (final (size, scale) in const [
    (Size(360, 640), 1.0),
    (Size(360, 640), 2.0),
    (Size(600, 960), 1.0),
    (Size(800, 1280), 1.0),
    (Size(1280, 800), 1.0),
  ]) {
    for (final brightness in Brightness.values) {
      testWidgets('fits ${size.width}x${size.height} at ${scale}x, '
          '${brightness.name}', (tester) async {
        await _pump(
          tester,
          _Server('COR-OLD'),
          size: size,
          textScale: scale,
          brightness: brightness,
        );
        await tester.scrollUntilVisible(
          find.text(_help),
          200,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
        // The whole help text is drawn, not cut.
        final help = tester.renderObject<RenderBox>(find.text(_help));
        expect(help.size.height, greaterThan(12 * scale));
        expect(tester.getSize(_field).width, lessThanOrEqualTo(720));
      });
    }
  }
}
