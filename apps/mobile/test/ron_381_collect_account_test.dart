// RON-381: Collect payment and Account in the new look, on phones and wide
// windows. Everything runs on the app's own router.
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/core/theme/theme_provider.dart';
import 'package:mobile/features/account/presentation/screens/account_screen.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/collections/data/collection.dart';
import 'package:mobile/features/collections/presentation/screens/collection_screen.dart';
import 'package:mobile/features/security/presentation/providers/security_overview_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:shared_preferences/shared_preferences.dart';

const _invoice = <String, Object?>{
  'id': 7,
  'invoiceNo': '0000770007',
  'status': 'posted',
  'paymentStatus': 'unpaid',
  'salesType': 'credit',
  'transactionDate': '2026-12-01',
  'buyerName': 'Example Buyer',
  'sourceCustomerName': 'Example Buyer',
  'lineItems': <Object>[],
  'grossAmount': '1254.40',
  'discountAmount': '0.00',
  'outputVatAmount': '134.40',
  'netAmount': '1254.40',
  'withholdingTax': '0.00',
  'totalAmountDue': '1254.40',
  'amountPaid': '0.00',
  'balanceDue': '1254.40',
  'payments': <Object>[],
};

/// A 1x1 PNG, so previews decode.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

class ScreenServer implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  String? signature;

  /// Whether the server answers a collection.
  bool answers = true;

  List<RequestOptions> get posts =>
      requests.where((r) => r.method == 'POST').toList();

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (path.endsWith('/upload/content')) {
      return ResponseBody.fromBytes(_png, 200);
    }
    Object? body = const <Object?>[];
    if (path.endsWith('/setup/state')) {
      body = {
        'companyId': 'c1',
        'isComplete': true,
        'onboardingFinished': true,
        'requirements': const <String, Object?>{},
        'setupSteps': const {'company': true, 'tax': true, 'template': true},
        'skippedSteps': const <Object?>[],
      };
    } else if (path.endsWith('/invoices/7')) {
      body = _invoice;
    } else if (path.endsWith('/users/u1')) {
      body = {
        'id': 'u1',
        'email': 'staff@example.com',
        'name': 'Sam Staff',
        'image': null,
      };
    } else if (path.endsWith('/users/u1/esign')) {
      body = {'esign': signature};
    } else if (options.method == 'POST' && path.endsWith('/payments')) {
      if (!answers) {
        throw DioException(
          requestOptions: options,
          type: DioExceptionType.connectionError,
        );
      }
      final sent = (options.data as Map).cast<String, Object?>();
      body = {
        'id': 41,
        'paymentCode': 'PAY-41',
        'receiptNo': 'CR-000041',
        'salesInvoiceId': 7,
        'tenderType': sent['tenderType'],
        'amountTendered': sent['amountTendered'],
        'amountApplied': sent['amountApplied'],
        'withholdingApplied': '0.00',
        'changeAmount': '0.00',
        'balanceDueAfter': '0.00',
        'status': 'posted',
      };
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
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

class _Auth extends AuthState {
  _Auth(this.twoFactor);
  final bool? twoFactor;

  @override
  Future<SessionModel?> build() async => SessionModel.fromAuthResponse({
    'session': {'token': 't', 'userId': 'u1'},
    'user': {
      'id': 'u1',
      'name': 'Sam Staff',
      'email': 'staff@example.com',
      if (twoFactor != null) 'twoFactorEnabled': twoFactor,
    },
  });
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'Example Trading',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

class _Workspaces extends WorkspaceController {
  @override
  Future<WorkspaceStep> build() async => const WorkspaceReady(_workspace);
}

AccessFacts _facts({bool readOnly = false}) => AccessFacts(
  allowedRoutes: const {
    '/dashboard',
    '/accounting/sales-invoice',
    GrantRoutes.account,
  },
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

const phone = Size(360, 640);
const medium = Size(600, 960);
const tablet = Size(800, 1280);
const wide = Size(1280, 800);

void resize(WidgetTester tester, Size size) {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
}

late LocalDatabase _db;
late ProviderContainer container;

/// The whole app at [path].
Future<GoRouter> pumpApp(
  WidgetTester tester,
  ScreenServer server,
  String path, {
  Size size = phone,
  double textScale = 1,
  Brightness brightness = Brightness.light,
  bool readOnly = false,
  bool? twoFactor = true,
}) async {
  // One app at a time: the last one goes with its router first.
  await tester.pumpWidget(const SizedBox());
  resize(tester, size);
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({'theme_mode': 'system'});
  final prefs = await SharedPreferences.getInstance();
  final facts = _facts(readOnly: readOnly);
  final scope = ProviderContainer(
    overrides: [
      dioProvider.overrideWithValue(
        Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
          ..httpClientAdapter = server
          ..interceptors.add(IdempotencyInterceptor()),
      ),
      authStateProvider.overrideWith(() => _Auth(twoFactor)),
      workspaceControllerProvider.overrideWith(_Workspaces.new),
      accessProvider.overrideWith(
        (ref) async => Access(facts, computeCapabilities(facts)),
      ),
      resumeRevalidationProvider.overrideWith(_Idle.new),
      sharedPreferencesProvider.overrideWithValue(prefs),
      operationRecordStoreProvider.overrideWithValue(
        OperationRecordStore(database: (_) async => _db),
      ),
    ],
  );
  container = scope;
  addTearDown(scope.dispose);
  addTearDown(() => tester.pumpWidget(const SizedBox()));
  final router = scope.read(appRouterProvider);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: scope,
      child: MaterialApp.router(
        debugShowCheckedModeBanner: false,
        routerConfig: router,
        theme: brightness == Brightness.dark
            ? FlexThemeConfig.dark(AppColorScheme.brand)
            : FlexThemeConfig.light(AppColorScheme.brand),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(
            context,
          ).copyWith(textScaler: TextScaler.linear(textScale)),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump(const Duration(seconds: 1));
  router.go(path);
  await tester.pumpAndSettle();
  return router;
}

/// The app's own fonts, so that widths and heights are the real ones.
Future<void> loadAppFonts() async {
  for (final (family, files) in [
    ('Inter', ['Regular', 'Medium', 'SemiBold', 'Bold']),
    ('Parkinsans', ['Bold']),
  ]) {
    final loader = FontLoader(family);
    for (final weight in files) {
      loader.addFont(
        File(
          'assets/fonts/$family-$weight.ttf',
        ).readAsBytes().then(ByteData.sublistView),
      );
    }
    await loader.load();
  }
}

void setUpDatabase() {
  setUp(() => _db = LocalDatabase(NativeDatabase.memory()));
  tearDown(() => _db.close());
}

void main() {
  setUpAll(loadAppFonts);
  setUpDatabase();
  late ScreenServer server;
  setUp(() => server = ScreenServer());

  const collectPath = '/invoices/7/collect';
  const accountPath = '/more/account';
  Finder field(String label) => find.widgetWithText(TextField, label);
  String typed(WidgetTester tester, String label) =>
      tester.widget<TextField>(field(label)).controller!.text;
  final collect = find.widgetWithText(FilledButton, 'Collect payment');

  group('Collect payment', () {
    testWidgets('Pay full balance fills the exact balance, less the '
        'withholding typed, and the button names what is applied', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(tester, server, collectPath, size: tablet);
      // Nothing typed: no amount on the button.
      expect(
        find.descendant(of: collect, matching: find.textContaining('₱')),
        findsNothing,
      );
      await tester.tap(find.text('Pay full balance'));
      await tester.pumpAndSettle();
      expect(typed(tester, 'Cash received'), '1254.40');
      expect(typed(tester, 'Amount applied to the invoice'), '1254.40');
      expect(
        find.descendant(of: collect, matching: find.text('₱1,254.40')),
        findsOneWidget,
      );
      expect(find.bySemanticsLabel('Balance after ₱0.00'), findsOneWidget);

      await tester.enterText(field('Withholding tax (optional)'), '20.15');
      await tester.enterText(field('Amount applied to the invoice'), '1.00');
      await tester.pump();
      await tester.tap(find.text('Pay full balance'));
      await tester.pumpAndSettle();
      expect(typed(tester, 'Cash received'), '1234.25');
      expect(typed(tester, 'Amount applied to the invoice'), '1234.25');
      expect(find.bySemanticsLabel('Balance after ₱0.00'), findsOneWidget);
      expect(server.posts, isEmpty);
      semantics.dispose();
    });

    testWidgets('the button shows what is applied, not the cash handed over', (
      tester,
    ) async {
      await pumpApp(tester, server, collectPath, size: tablet);
      await tester.enterText(field('Cash received'), '1500');
      await tester.pumpAndSettle();
      expect(
        find.descendant(of: collect, matching: find.text('₱1,254.40')),
        findsOneWidget,
      );
      expect(find.text('₱245.60'), findsOneWidget, reason: 'the change');
    });

    testWidgets('tender tiles: one line, equally high, one selected', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(tester, server, collectPath);
      final tiles = find.byType(ChoiceChip);
      expect(tiles, findsNWidgets(CollectionTender.values.length));
      final sizes = {
        for (final e in tiles.evaluate()) (e.renderObject! as RenderBox).size,
      };
      for (final size in sizes) {
        // Text is laid out to a fraction of a pixel.
        expect(size.height, closeTo(sizes.first.height, 0.5));
        expect(size.shortestSide, greaterThanOrEqualTo(48));
      }
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'E-wallet'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ChoiceChip, 'E-wallet'));
      await tester.pumpAndSettle();
      expect(
        [
          for (final chip in tester.widgetList<ChoiceChip>(tiles))
            if (chip.selected) chip.side!.width,
        ],
        [2.0],
      );
      expect(
        tester.getSemantics(find.widgetWithText(ChoiceChip, 'E-wallet')),
        isSemantics(isSelected: true),
      );
      semantics.dispose();
    });

    testWidgets('fields left and how it is applied right, on an expanded '
        'window only', (tester) async {
      for (final size in [phone, medium, tablet, wide]) {
        await pumpApp(tester, server, collectPath, size: size);
        final received = tester.getRect(field('Cash received'));
        await tester.scrollUntilVisible(
          field('Amount applied to the invoice'),
          60,
          scrollable: find
              .descendant(
                of: find.byType(ListView),
                matching: find.byType(Scrollable),
              )
              .first,
        );
        final applied = tester.getRect(field('Amount applied to the invoice'));
        if (size == wide) {
          expect(applied.left, greaterThan(received.right));
        } else {
          expect(applied.left, lessThan(received.right));
        }
      }
    });

    testWidgets('turning the window keeps what is typed, the focus and the '
        'keyboard, and sends nothing', (tester) async {
      await pumpApp(tester, server, collectPath, size: tablet);
      await tester.enterText(field('Cash received'), '300.00');
      await tester.tap(find.widgetWithText(ChoiceChip, 'Check'));
      await tester.pumpAndSettle();
      await tester.enterText(field('Reference number'), 'REF-1');
      await tester.pumpAndSettle();
      final state = tester.state(field('Reference number'));
      for (final size in [wide, tablet, wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(tester.state(field('Reference number')), same(state));
        expect(typed(tester, 'Reference number'), 'REF-1');
        expect(typed(tester, 'Amount received'), '300.00');
        expect(tester.testTextInput.hasAnyClients, isTrue, reason: '$size');
        expect(tester.takeException(), isNull, reason: '$size');
      }
      expect(server.posts, isEmpty);
    });

    testWidgets('turning the window never sends an unanswered collection '
        'again, and the form stays locked', (tester) async {
      server.answers = false;
      await pumpApp(tester, server, collectPath, size: tablet);
      await tester.tap(find.text('Pay full balance'));
      await tester.pumpAndSettle();
      await tester.tap(collect);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Confirm'));
      await tester.pumpAndSettle();
      final sent = server.posts.length;
      expect(sent, 2, reason: 'COL-1: resent once with the same key');
      for (final size in [wide, tablet, phone, wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(server.posts, hasLength(sent), reason: '$size');
        expect(find.widgetWithText(FilledButton, 'Try again'), findsOneWidget);
        expect(collect, findsNothing);
        expect(find.byType(ChoiceChip), findsNothing);
      }
    });

    testWidgets('on its side with the keyboard up, the focused field and the '
        'action can be reached', (tester) async {
      await pumpApp(tester, server, collectPath, size: wide);
      addTearDown(tester.view.resetViewInsets);
      await tester.tap(field('Reference (optional)'));
      tester.view.viewInsets = const FakeViewPadding(bottom: 380);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final box = tester.getRect(field('Reference (optional)'));
      expect(box.bottom, lessThanOrEqualTo(wide.height - 380));
      await tester.ensureVisible(collect);
      await tester.pumpAndSettle();
      expect(collect.hitTestable(), findsOneWidget);
    });
  });

  group('Account', () {
    testWidgets('Security says whether two-factor is on, from the session '
        'alone', (tester) async {
      for (final (value, pill, words) in [
        (true, 'On', 'Two-factor sign-in is on'),
        (false, 'Off', 'Two-factor sign-in is off'),
        (null, null, 'Two-factor sign-in and password'),
      ]) {
        await pumpApp(
          tester,
          server,
          accountPath,
          size: const Size(800, 3000),
          twoFactor: value,
        );
        expect(find.text(words), findsOneWidget);
        for (final state in ['On', 'Off']) {
          expect(
            find.widgetWithText(StatusPill, state),
            state == pill ? findsOneWidget : findsNothing,
          );
        }
      }
      expect(
        server.requests.where((r) => r.uri.path.contains('get-session')),
        isEmpty,
      );
    });

    testWidgets('a later server answer replaces it; no answer clears it', (
      tester,
    ) async {
      await pumpApp(
        tester,
        server,
        accountPath,
        size: const Size(800, 3000),
        twoFactor: false,
      );
      container.read(twoFactorStateProvider.notifier).note(true);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(StatusPill, 'On'), findsOneWidget);
      // The check itself: this server has no session answer to give.
      final check = container.listen(securityOverviewProvider, (_, _) {});
      await tester.pumpAndSettle();
      expect(check.read().hasError, isTrue);
      check.close();
      await tester.pumpAndSettle();
      expect(find.byType(StatusPill), findsNothing);
    });

    testWidgets('the theme row shows and changes the theme', (tester) async {
      await pumpApp(tester, server, accountPath, size: const Size(800, 3000));
      expect(find.widgetWithText(AppGroupLabel, 'Appearance'), findsOneWidget);
      expect(find.text('System'), findsOneWidget);
      await tester.tap(find.text('Theme'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Always use dark theme'));
      await tester.pumpAndSettle();
      expect(container.read(themeModeProvider), ThemeMode.dark);
      expect(find.text('Dark'), findsOneWidget);
    });

    testWidgets('the badge on the avatar leads to the photo, and only with '
        'the right to change it', (tester) async {
      await pumpApp(tester, server, accountPath);
      expect(find.text('Choose photo').hitTestable(), findsNothing);
      final badge = find.byTooltip('Change photo');
      // 32 across to the eye, 48 to the finger.
      expect(
        tester
            .getSize(find.widgetWithIcon(IconButton, Icons.edit_outlined))
            .shortestSide,
        greaterThanOrEqualTo(48),
      );
      await tester.tap(badge);
      await tester.pumpAndSettle();
      expect(find.text('Profile photo').hitTestable(), findsOneWidget);
      await pumpApp(tester, server, accountPath, readOnly: true);
      expect(find.byTooltip('Change photo'), findsNothing);
    });

    testWidgets('a saved signature offers Update, which shows the ways to '
        'replace it', (tester) async {
      server.signature = '/upload/file?key=companies%2Fc1%2Fx.png';
      await pumpApp(tester, server, accountPath, size: const Size(390, 3000));
      expect(find.text('Choose signature file'), findsNothing);
      expect(find.text('Remove signature'), findsOneWidget);
      await tester.tap(find.text('Update'));
      await tester.pumpAndSettle();
      expect(find.text('Choose signature file'), findsOneWidget);
      expect(find.text('Draw signature'), findsOneWidget);
      expect(find.text('Update'), findsNothing);
      await pumpApp(
        tester,
        server,
        accountPath,
        size: const Size(390, 3000),
        readOnly: true,
      );
      expect(find.text('Update'), findsNothing);
    });

    testWidgets('centred at the shared width; turning the window keeps what '
        'is typed', (tester) async {
      await pumpApp(tester, server, accountPath, size: wide);
      final name = find.widgetWithText(TextFormField, 'Display name');
      await tester.ensureVisible(name);
      await tester.enterText(name, 'Typed name');
      await tester.pumpAndSettle();
      expect(
        tester.getSize(find.byType(AccountScreen)).width,
        AppLayout.contentWidth,
      );
      for (final size in [tablet, wide]) {
        resize(tester, size);
        await tester.pumpAndSettle();
        expect(find.text('Typed name'), findsOneWidget, reason: '$size');
        expect(tester.takeException(), isNull, reason: '$size');
      }
      expect(server.requests.where((r) => r.method != 'GET'), isEmpty);
    });
  });

  for (final size in [phone, medium, tablet, wide]) {
    for (final brightness in Brightness.values) {
      for (final scale in [1.0, 2.0]) {
        testWidgets('no overflow at ${size.width.toInt()}x'
            '${size.height.toInt()}, ${brightness.name}, ${scale}x text', (
          tester,
        ) async {
          addTearDown(tester.view.resetViewInsets);
          server.signature = '/upload/file?key=companies%2Fc1%2Fx.png';
          for (final (path, screen) in [
            (collectPath, CollectionScreen),
            (accountPath, AccountScreen),
          ]) {
            tester.view.viewInsets = FakeViewPadding.zero;
            await pumpApp(
              tester,
              server,
              path,
              size: size,
              brightness: brightness,
              textScale: scale,
            );
            expect(find.byType(screen), findsOneWidget);
            expect(tester.takeException(), isNull, reason: path);
            final input = find.byType(TextField).first;
            await tester.ensureVisible(input);
            await tester.pumpAndSettle();
            await tester.tap(input);
            tester.view.viewInsets = FakeViewPadding(bottom: size.height * 0.4);
            await tester.pumpAndSettle();
            expect(tester.takeException(), isNull, reason: '$path, keyboard');
            // To the end and back: everything is laid out once.
            final scroll = find
                .descendant(
                  of: find.byType(ActionFooterLayout),
                  matching: find.byType(Scrollable),
                )
                .first;
            for (var i = 0; i < 12; i++) {
              await tester.drag(
                scroll,
                const Offset(0, -300),
                warnIfMissed: false,
              );
              await tester.pumpAndSettle();
            }
            expect(tester.takeException(), isNull, reason: '$path, scrolled');
          }
        });
      }
    }
  }
}
