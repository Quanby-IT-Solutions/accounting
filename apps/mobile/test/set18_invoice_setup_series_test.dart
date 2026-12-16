// SET-18: Invoice Setup's inline "Set up invoice numbering": the web's
// branch series form and company series form.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/screens/invoice_setup_screen.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_series_setup.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

typedef _Handler = (int, Object?)? Function(RequestOptions options);

/// Answers by handler; anything unhandled is a 404.
class _Server implements HttpClientAdapter {
  _Server(this.handle);

  final _Handler handle;
  final requests = <RequestOptions>[];

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final answer =
        handle(options) ?? (404, {'message': 'unexpected ${options.path}'});
    if (answer.$2 is List<int>) {
      return ResponseBody.fromBytes(
        answer.$2 as List<int>,
        answer.$1,
        headers: {
          Headers.contentTypeHeader: ['application/pdf'],
        },
      );
    }
    return ResponseBody.fromString(
      jsonEncode(answer.$2),
      answer.$1,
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

AccessFacts _facts(
  Set<String> routes, {
  bool readOnly = false,
  bool admin = true,
}) => AccessFacts(
  allowedRoutes: routes,
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: admin,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Future<void> _pump(
  WidgetTester tester,
  _Server server,
  AccessFacts facts,
  Widget child, {
  Size size = const Size(800, 4000),
  double scale = 1,
  bool dark = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final c = ProviderContainer(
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
      currentWorkspaceProvider.overrideWithValue(_workspace),
    ],
  );
  addTearDown(c.dispose);
  // A fresh tree: a second pump in one test never reuses the old scope.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: c,
      child: MaterialApp(
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: Scaffold(body: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Map<String, Object?> _template() => {
  'id': 7,
  'companyId': 'c1',
  'templateType': 'vat_invoice',
  'invoiceNumberDigits': 6,
  'brandName': 'Example',
  'logoUrl': '',
  'sellerVatRegistrationType': 'vat',
  'documentTitle': 'Sales Invoice',
  'showVatBreakdown': true,
  'showDraftBadge': true,
};

/// The server: no series for the type until one is created.
class _Setup {
  _Setup({this.post});

  (int, Object?)? post;
  Map<String, Object?>? series;

  late final server = _Server((o) {
    if (o.path.endsWith('/workspace-data/issuing-scope')) {
      return (
        200,
        {'companyId': 'c1', 'companyName': 'Example', 'issuingScope': ''},
      );
    }
    if (o.path.contains('/receipt-template/')) return (200, _template());
    if (o.path.endsWith('/einvoice/branches')) {
      return (200, {'ready': true, 'series': [], 'branches': []});
    }
    if (o.path.endsWith('/einvoice/schema-status')) {
      return (200, {'birFunctional': true});
    }
    if (o.path.endsWith('/einvoice/branch-series')) {
      return o.method == 'GET' ? (200, const <Object?>[]) : (200, {'id': 1});
    }
    if (o.path.endsWith('/workspace-data/resolve-document-series')) {
      return series == null
          ? (404, {'message': 'No series'})
          : (200, {'series': series});
    }
    if (o.path.endsWith('/workspace-data/document-series') &&
        o.method == 'POST') {
      final answer = post;
      if (answer != null) return answer;
      series = {
        'id': 11,
        ...(o.data as Map).cast<String, Object?>(),
        'documentType': 'sales_invoice',
      };
      return (200, {'series': series});
    }
    return null;
  });
}

const _routes = {'/accounting/invoice-setup', '/accounting/receipt-template'};

Future<void> _fill(WidgetTester tester, String key, String value) async {
  final field = find.byKey(ValueKey(key));
  await tester.ensureVisible(field);
  await tester.enterText(field, value);
  await tester.pumpAndSettle();
}

Future<void> _fillRange(WidgetTester tester) async {
  // RON-403: the web's number length applies here too.
  await _fill(tester, 'series-startNo', '000001'); // RON-403
  await _fill(tester, 'series-nextNo', '000002'); // RON-403
  await _fill(tester, 'series-endNo', '000500'); // RON-403
}

void main() {
  group('rules', () {
    test('the web checks, in its order and words', () {
      expect(companySeriesError(const CompanySeriesDraft())?.$1, 'startNo');
      expect(
        companySeriesError(
          const CompanySeriesDraft(startNo: '5', nextNo: '4', endNo: '9'),
        ),
        (
          'nextNo',
          'Next unused number cannot be lower than the starting number.',
        ),
      );
      expect(
        companySeriesError(
          const CompanySeriesDraft(startNo: '1', nextNo: '1', endNo: '9'),
        ),
        isNull,
      );
      expect(
        inlineBranchSeriesError(branchCode: '00000', startNo: '1', endNo: '2'),
        startsWith('Choose a five-digit branch code.'),
      );
    });

    test('the body drops blank references and keeps leading-zero numbers', () {
      expect(
        const CompanySeriesDraft(
          startNo: '00001',
          nextNo: '00002',
          endNo: '100',
          prefix: ' SI- ',
        ).body('sales_invoice'),
        {
          'documentType': 'sales_invoice',
          'documentTitle': 'Sales Invoice',
          'startNo': 1,
          'nextNo': 2,
          'endNo': 100,
          'prefix': 'SI-',
          'isPrimary': true,
        },
      );
    });
  });

  group('screen', () {
    testWidgets('saves the company series once, keyed, then reads it again', (
      tester,
    ) async {
      final setup = _Setup();
      await _pump(
        tester,
        setup.server,
        _facts(_routes),
        const InvoiceSetupScreen(),
      );
      expect(find.text('Set up sales invoice numbering'), findsOneWidget);
      await _fillRange(tester);
      await _tap(tester, find.text('Save invoice numbering'));
      final post = setup.server.writes.single;
      expect(post.method, 'POST');
      expect(post.path, endsWith('/workspace-data/document-series'));
      expect(post.data, {
        'documentType': 'sales_invoice',
        'documentTitle': 'Sales Invoice',
        'startNo': 1,
        'nextNo': 2,
        'endNo': 500,
        'prefix': '',
        'isPrimary': true,
      });
      expect(post.headers['Idempotency-Key'], isA<String>());
      // The footer now shows the company series, not the set-up forms.
      expect(find.text('Set up sales invoice numbering'), findsNothing);
      expect(find.byKey(const ValueKey('footer-permit-no')), findsOneWidget);
    });

    testWidgets('an invalid range sends nothing', (tester) async {
      final setup = _Setup();
      await _pump(
        tester,
        setup.server,
        _facts(_routes),
        const InvoiceSetupScreen(),
      );
      await _fill(tester, 'series-startNo', '000009'); // RON-403
      await _fill(tester, 'series-nextNo', '000009'); // RON-403
      await _fill(tester, 'series-endNo', '000001'); // RON-403
      await _tap(tester, find.text('Save invoice numbering'));
      expect(setup.server.writes, isEmpty);
      expect(
        find.text('Starting number cannot exceed the last number.'),
        findsOneWidget,
      );
    });

    testWidgets('a 403 shows a fixed message, never server text', (
      tester,
    ) async {
      final setup = _Setup(post: (403, {'message': 'secret server words'}));
      await _pump(
        tester,
        setup.server,
        _facts(_routes),
        const InvoiceSetupScreen(),
      );
      await _fillRange(tester);
      await _tap(tester, find.text('Save invoice numbering'));
      expect(find.textContaining('The server did not accept'), findsOneWidget);
      expect(find.textContaining('secret server words'), findsNothing);
    });

    testWidgets('a 409 with no series is not called saved', (tester) async {
      final setup = _Setup(post: (409, {'message': 'exists'}));
      await _pump(
        tester,
        setup.server,
        _facts(_routes),
        const InvoiceSetupScreen(),
      );
      await _fillRange(tester);
      await _tap(tester, find.text('Save invoice numbering'));
      expect(
        find.text('Unable to verify invoice numbering. Please try again.'),
        findsOneWidget,
      );
    });

    testWidgets('saves a branch series with the web body', (tester) async {
      final setup = _Setup();
      final facts = _facts(_routes);
      await _pump(
        tester,
        setup.server,
        facts,
        // RON-403: as on the web, the page shows the range only; the widget
        // still has its branch form.
        SingleChildScrollView(
          child: InvoiceSeriesSetup(
            documentType: 'sales_invoice',
            branchSeries: const BranchSeriesList(ready: true, series: []),
            branchSeriesFailed: false,
            canEdit: true,
            access: Access(facts, computeCapabilities(facts)),
            onSaved: () {},
          ),
        ),
      );
      expect(find.text('No branch series is saved yet.'), findsOneWidget);
      await _fill(tester, 'branch-series-code', '00001');
      await _fill(tester, 'branch-series-start', '101');
      await _fill(tester, 'branch-series-end', '200');
      await _tap(tester, find.text('Save branch series'));
      final post = setup.server.writes.single;
      expect(post.path, endsWith('/einvoice/branch-series'));
      expect(post.data, {
        'branchCode': '00001',
        'documentType': 'sales_invoice',
        'startNo': 101,
        'nextNo': 101,
        'endNo': 200,
      });
      expect(post.headers['Idempotency-Key'], isA<String>());
      expect(
        find.text('Branch series saved. The company series was not changed.'),
        findsOneWidget,
      );
    });

    testWidgets('fits 360x640 at 200 % text, light and dark', (tester) async {
      for (final dark in [false, true]) {
        final setup = _Setup();
        await _pump(
          tester,
          setup.server,
          _facts(_routes),
          const InvoiceSetupScreen(),
          size: const Size(360, 640),
          scale: 2,
          dark: dark,
        );
        await tester.scrollUntilVisible(
          find.text('Save invoice numbering'),
          200,
          scrollable: find.byType(Scrollable).first,
        );
        expect(tester.takeException(), isNull);
        await tester.pump(const Duration(seconds: 1));
        await tester.pumpAndSettle();
      }
    });
  });
}
