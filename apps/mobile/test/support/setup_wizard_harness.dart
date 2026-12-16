// The first-run setup wizard over a fake server, for the workspace setup
// parity tickets (RON-399 to RON-404, RON-409).
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/screens/setup_wizard_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// One-pixel PNG, a picture any decoder takes.
final onePixelPng = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9'
  'awAAAABJRU5ErkJggg==',
);

class SetupServer implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  final saved = <String>{};
  final skipped = <String>{};
  bool finished = false;

  Map<String, Object?> company = {
    'id': 'c1',
    'referenceNo': 'CP-1',
    'legalName': 'Example Corp.',
    'tradeName': 'Example',
    'tin': '123-456-789-00000',
    'branchCode': '00000',
  };
  List<Map<String, Object?>> taxes = [];

  Map<String, Object?> template = {
    'id': null,
    'companyId': 'c1',
    'invoiceNumberDigits': 6,
    'brandName': 'Example',
    'brandSubtitle': '',
    'logoUrl': '',
    'logoAlt': '',
    'sellerRegisteredName': 'Example Corp.',
    'sellerTin': '123-456-789-00000',
    'sellerVatRegistrationType': 'vat',
    'sellerAddress': '1 Example St',
    'documentTitle': 'Sales Invoice',
    'accentColor': '#000000',
    'footerHtml': '',
    'showVatBreakdown': true,
    'showDraftBadge': true,
  };

  String issuingScope = 'goods_only';

  /// The saved company number range, once there is one.
  Map<String, Object?>? series;

  /// The stored logo can't be read.
  bool logoFails = false;

  /// The next answers by path suffix, each used once.
  final next = <String, (int, Object?)>{};

  ResponseBody _json(Object? body, [int status = 200]) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, Object?> get state => {
    'companyId': 'c1',
    'isComplete': false,
    'onboardingFinished': finished,
    'skippedSteps': skipped.toList(),
    'setupSteps': {for (final s in saved) s: true},
    'requirements': <String, Object?>{},
  };

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    final query = options.uri.queryParameters;
    for (final suffix in next.keys.toList()) {
      if (options.method != 'GET' && path.endsWith(suffix)) {
        final answer = next.remove(suffix)!;
        return _json(answer.$2, answer.$1);
      }
    }
    if (path.endsWith('/setup/state')) return _json(state);
    if (path.endsWith('/setup/module-records')) {
      return _json(
        query['module'] == 'company-profile'
            ? {
                'records': [company],
                'managedFields': <String, Object?>{},
              }
            : {'records': taxes},
      );
    }
    if (path.endsWith('/setup/save-step')) {
      saved.add((options.data as Map)['step'] as String);
      return _json({'ok': true}, 201);
    }
    if (path.endsWith('/setup/skip-step')) {
      skipped.add((options.data as Map)['step'] as String);
      return _json(state, 201);
    }
    if (path.endsWith('/setup/finish-onboarding')) {
      finished = true;
      return _json(state, 201);
    }
    if (path.endsWith('/workspace-data/issuing-scope')) {
      return _json({
        'companyId': 'c1',
        'companyName': 'Example Corp.',
        'issuingScope': issuingScope,
      });
    }
    if (path.contains('/receipt-template/')) {
      if (options.method == 'PUT') {
        template = {
          ...template,
          ...(options.data as Map).cast<String, Object?>(),
          'id': 7,
        };
        saved.add('template');
      }
      return _json({
        ...template,
        'templateType': query['templateType'] ?? template['templateType'],
      });
    }
    if (path.endsWith('/einvoice/branches')) {
      return _json({
        'ready': true,
        'canWrite': true,
        'series': <Object>[],
        'branches': <Object>[],
      });
    }
    if (path.endsWith('/workspace-data/resolve-document-series')) {
      return series == null
          ? _json({'message': 'No series'}, 404)
          : _json({'series': series});
    }
    if (path.endsWith('/workspace-data/document-series') &&
        options.method == 'POST') {
      series = {
        'id': 11,
        'isActive': true,
        ...(options.data as Map).cast<String, Object?>(),
      };
      return _json({'series': series});
    }
    if (path.endsWith('/upload/single')) {
      return _json({
        'key': 'companies/c1/receipt-template-logos/a.png',
        'url':
            '/upload/file?key=companies%2Fc1%2Freceipt-template-logos%2Fa.png',
      }, 201);
    }
    if (path.endsWith('/upload/content') && options.method == 'GET') {
      if (logoFails) return _json({'message': 'Not found'}, 404);
      return ResponseBody.fromBytes(
        onePixelPng,
        200,
        headers: {
          Headers.contentTypeHeader: ['image/png'],
        },
      );
    }
    return _json({'message': 'unexpected $path'}, 404);
  }

  List<RequestOptions> of(String method, String part) => [
    for (final r in requests)
      if (r.method == method && r.uri.path.contains(part)) r,
  ];

  /// Every write, as "METHOD last-segment", in order.
  List<String> get writes => [
    for (final r in requests)
      if (r.method != 'GET') '${r.method} ${r.uri.pathSegments.last}',
  ];

  @override
  void close({bool force = false}) {}
}

class IdleRevalidation extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

/// The phone's photos with one picture in them.
class OnePixelPicker implements LogoPicker {
  @override
  Future<({String name, List<int> bytes})?> pick() async =>
      (name: 'brand.png', bytes: onePixelPng);
}

Access setupAccess() {
  const facts = AccessFacts(
    allowedRoutes: {
      '/accounting/company-profile',
      '/accounting/tax-configuration',
      '/accounting/invoice-setup',
      '/accounting/receipt-template',
    },
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: true,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: true,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

/// The wizard, or [screen] alone (the page outside setup).
Future<ProviderContainer> pumpSetup(
  WidgetTester tester,
  SetupServer server, {
  Widget? screen,
  Size size = const Size(400, 4000),
  double scale = 1,
  bool dark = false,
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  final router = GoRouter(
    initialLocation: screen == null ? setupWizardRoute : '/screen',
    routes: [
      GoRoute(path: '/', builder: (_, _) => const Text('home page')),
      GoRoute(path: '/invoices', builder: (_, _) => const Text('invoices')),
      GoRoute(
        path: '/screen',
        builder: (_, _) => Scaffold(body: screen ?? const SizedBox()),
      ),
      GoRoute(
        path: setupWizardRoute,
        builder: (_, _) => const SetupWizardScreen(),
      ),
    ],
  );
  addTearDown(router.dispose);
  final container = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      ),
      accessProvider.overrideWith((ref) async => setupAccess()),
      resumeRevalidationProvider.overrideWith(IdleRevalidation.new),
      currentWorkspaceProvider.overrideWithValue(
        const Workspace(
          userId: 'u1',
          companyId: 'c1',
          companyName: 'Example Corp.',
          branchId: 1,
          branchName: 'Head Office',
          canSwitchCompany: false,
          canSwitchBranch: false,
        ),
      ),
      logoPickerProvider.overrideWithValue(OnePixelPicker()),
      appRouterProvider.overrideWithValue(router),
      ...overrides,
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp.router(
        routerConfig: router,
        theme: dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}

/// The app's own fonts, for a test about what fits: the test font is far
/// wider. Call it in `setUpAll`; it holds for the whole file.
Future<void> loadAppFonts() async {
  TestWidgetsFlutterBinding.ensureInitialized();
  final families = RegExp(r'family: (\S+)|asset: (assets/fonts/\S+)');
  FontLoader? loader;
  for (final match in families.allMatches(
    File('pubspec.yaml').readAsStringSync(),
  )) {
    if (match[1] case final family?) {
      await loader?.load();
      loader = FontLoader(family);
    } else {
      final bytes = File(match[2]!).readAsBytesSync();
      loader!.addFont(Future.value(ByteData.sublistView(bytes)));
    }
  }
  await loader?.load();
}

Future<void> tapText(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label).last);
  await tester.pumpAndSettle();
  await tester.tap(find.text(label).last);
  await tester.pumpAndSettle();
}

/// Skips to the wizard's third step.
Future<void> openTemplateStep(WidgetTester tester) async {
  await tapText(tester, 'Skip for now');
  await tapText(tester, 'Skip for now');
}

/// Drags the main list to its end; every section is laid out once.
Future<void> scrollToEnd(WidgetTester tester) async {
  final list = find
      .byWidgetPredicate(
        (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
      )
      .first;
  for (var i = 0; i < 40; i++) {
    await tester.drag(list, const Offset(0, -300), warnIfMissed: false);
    await tester.pump();
    expect(tester.takeException(), isNull);
  }
  await tester.pumpAndSettle();
}
