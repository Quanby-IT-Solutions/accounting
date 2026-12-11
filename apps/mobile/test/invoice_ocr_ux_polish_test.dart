// Release 2 Pass 7 UX polish on the invoice editor: P7-2 (Back and ← ask
// before applied or typed entries are thrown away) and P7-1 (the scan
// summary says what was applied).
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/invoices/presentation/screens/invoice_draft_screen.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_ocr_review_sheet.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_scan_sheet.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/theme_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, Object?> _ocr({double confidence = 92}) => {
  'documentType': 'invoices',
  'fields': {
    'invoice_number': {'value': 'SI-0042', 'confidence': 95, 'source': 'text'},
    'document_date': {
      'value': '2026-12-01',
      'confidence': 90,
      'source': 'text',
    },
    'customer_name': {
      'value': 'Beta Trading',
      'confidence': 91,
      'source': 'text',
    },
    'total_amount_due': {
      'value': '1,000.00',
      'confidence': 93,
      'source': 'text',
    },
  },
  'tables': [
    {
      'headers': ['Description', 'Quantity', 'Unit price', 'Amount'],
      'rows': [
        ['Rice 5kg', '2', '500.00', '1,000.00'],
      ],
    },
  ],
  'extractedText': 'SALES INVOICE',
  'overallConfidence': confidence,
  'hasHandwriting': false,
  'warnings': <Object?>[],
};

class _Server implements HttpClientAdapter {
  Map<String, Object?> result = _ocr();

  ResponseBody _json(Object? body, int status) => ResponseBody.fromString(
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
    final path = options.uri.path;
    if (options.method == 'DELETE') return _json({}, 200);
    if (path.endsWith('/ocr/uploads')) {
      return _json({
        'uploadId': 'up-1',
        'chunkBytes': 3072,
        'totalParts': 1,
        'expiresAt': '2026-12-11T00:05:00.000Z',
      }, 201);
    }
    if (path.contains('/parts/')) return _json({'received': true}, 201);
    if (path.endsWith('/process')) return _json(result, 200);
    // The editor's preview: not part of these tests.
    return _json({'message': 'unexpected'}, 503);
  }

  @override
  void close({bool force = false}) {}
}

class _Picker implements OcrSourcePicker {
  @override
  Future<PickedOcrSource?> takePhoto() async => null;

  @override
  Future<PickedOcrSource?> choosePhoto() async => null;

  @override
  Future<PickedOcrSource?> chooseFile() async => PickedOcrSource(
    name: 'scan.png',
    bytes: Uint8List.fromList([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]),
  );

  @override
  Future<Uint8List> convertHeic(Uint8List heic) async => heic;
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

final _facts = AccessFacts(
  allowedRoutes: {'/dashboard', GrantRoutes.salesInvoice},
  isReadOnlyWorkspace: false,
  isFirmAdmin: false,
  isAdmin: true,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  late ProviderContainer container;
  late GoRouter router;

  setUp(() => server = _Server());

  /// The editor inside the real app shell, pushed over the Invoices list as
  /// the New invoice button does.
  Future<void> openEditor(WidgetTester tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    container = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server,
        ),
        accessProvider.overrideWith(
          (ref) async => Access(_facts, computeCapabilities(_facts)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        sharedPreferencesProvider.overrideWithValue(prefs),
        currentWorkspaceProvider.overrideWithValue(_workspace),
        ocrSourcePickerProvider.overrideWithValue(_Picker()),
      ],
    );
    addTearDown(container.dispose);
    // Unmount first (teardowns run last-in first-out): the guard clears its
    // entry after the frame, while the container is still alive.
    addTearDown(() => tester.pumpWidget(const SizedBox()));
    final forms = ShellFormObserver();
    router = GoRouter(
      initialLocation: '/invoices',
      routes: [
        ShellRoute(
          observers: [forms],
          builder: (context, state, child) =>
              AppShell(formOpen: forms, child: child),
          routes: [
            GoRoute(
              path: '/dashboard',
              builder: (context, state) => const Text('Dashboard page'),
            ),
            GoRoute(
              path: '/invoices',
              builder: (context, state) => const Text('Invoices page'),
              routes: [
                GoRoute(
                  path: 'new',
                  builder: (context, state) => const InvoiceDraftScreen(),
                ),
              ],
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    router.go('/invoices/new');
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceDraftScreen), findsOneWidget);
  }

  TextField field(WidgetTester tester, String label) =>
      tester.widget<TextField>(find.widgetWithText(TextField, label));

  String summary(WidgetTester tester) => tester
      .widget<Text>(find.byKey(const ValueKey('invoice-scan-summary')))
      .data!;

  Future<void> scan(WidgetTester tester) async {
    await tester.tap(find.byKey(const ValueKey('invoice-scan')));
    await tester.pumpAndSettle();
    await tester.tap(find.text(chooseFileLabel));
    await tester.pumpAndSettle();
  }

  Future<void> tapInReview(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> expectStaysOnKeepEditing(WidgetTester tester) async {
    expect(find.text(discardChangesTitle), findsOneWidget);
    await tester.tap(find.text('Keep editing'));
    await tester.pumpAndSettle();
    expect(find.text(discardChangesTitle), findsNothing);
    expect(find.byType(InvoiceDraftScreen), findsOneWidget);
  }

  Future<void> expectLeavesOnDiscard(WidgetTester tester) async {
    expect(find.text(discardChangesTitle), findsOneWidget);
    await tester.tap(find.text('Discard'));
    await tester.pumpAndSettle();
    expect(find.byType(InvoiceDraftScreen), findsNothing);
    expect(find.text('Invoices page'), findsOneWidget);
    expect(container.read(unsavedChangesProvider), isEmpty);
  }

  group('P7-2 unsaved-changes guard on the invoice editor', () {
    testWidgets('an untouched editor leaves silently on Android Back', (
      tester,
    ) async {
      await openEditor(tester);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Invoices page'), findsOneWidget);
    });

    testWidgets('an untouched editor leaves silently on the shell ←', (
      tester,
    ) async {
      await openEditor(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Invoices page'), findsOneWidget);
    });

    testWidgets('typed entries ask on Android Back; Keep editing stays', (
      tester,
    ) async {
      await openEditor(tester);
      await tester.enterText(
        find.widgetWithText(TextField, 'Buyer name'),
        'Acme Corp',
      );
      await tester.pumpAndSettle();
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await expectStaysOnKeepEditing(tester);
      expect(field(tester, 'Buyer name').controller!.text, 'Acme Corp');
    });

    testWidgets('a scan applied on its own asks on Android Back; Keep '
        'editing stays, Discard leaves', (tester) async {
      await openEditor(tester);
      await scan(tester);
      expect(field(tester, 'Buyer name').controller!.text, 'Beta Trading');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await expectStaysOnKeepEditing(tester);
      expect(field(tester, 'Buyer name').controller!.text, 'Beta Trading');
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await expectLeavesOnDiscard(tester);
    });

    testWidgets('a scan applied on its own asks on the shell ←; Keep '
        'editing stays, Discard leaves', (tester) async {
      await openEditor(tester);
      await scan(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await expectStaysOnKeepEditing(tester);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await expectLeavesOnDiscard(tester);
    });

    testWidgets('entries applied from the review ask on ← and Android Back', (
      tester,
    ) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      expect(find.byType(OcrReviewSheet), findsOneWidget);
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(find.byType(OcrReviewSheet), findsNothing);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      await expectStaysOnKeepEditing(tester);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      await expectLeavesOnDiscard(tester);
    });

    testWidgets('a scan that was only reviewed and dismissed leaves silently', (
      tester,
    ) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      expect(find.byType(OcrReviewSheet), findsOneWidget);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(find.byType(OcrReviewSheet), findsNothing);
      expect(field(tester, 'Buyer name').controller!.text, isEmpty);
      await tester.tap(find.byType(BackButton));
      await tester.pumpAndSettle();
      expect(find.text(discardChangesTitle), findsNothing);
      expect(find.text('Invoices page'), findsOneWidget);
    });
  });

  group('P7-1 the scan summary after Apply', () {
    testWidgets('applying one field replaces the "not changed" line', (
      tester,
    ) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      // Dismissed without applying: nothing changed, and it says so.
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(summary(tester), contains('Your invoice was not changed.'));
      await tester.tap(find.byKey(const ValueKey('invoice-scan-review')));
      await tester.pumpAndSettle();
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(summary(tester), '1 field applied from the scan.');
      expect(find.textContaining('not changed'), findsNothing);
    });

    testWidgets('applying two fields says "2 fields"', (tester) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-note')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(summary(tester), '2 fields applied from the scan.');
      expect(find.textContaining('not changed'), findsNothing);
    });

    testWidgets('a second review adds to the count for the same scan', (
      tester,
    ) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(summary(tester), '1 field applied from the scan.');
      await tester.tap(find.byKey(const ValueKey('invoice-scan-review')));
      await tester.pumpAndSettle();
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-note')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(summary(tester), '2 fields applied from the scan.');
    });

    testWidgets('a new scan starts again from the scan result', (tester) async {
      server.result = _ocr(confidence: 70);
      await openEditor(tester);
      await scan(tester);
      await tapInReview(tester, find.byKey(const ValueKey('ocr-use-buyer')));
      await tapInReview(tester, find.byKey(const ValueKey('ocr-apply')));
      expect(summary(tester), '1 field applied from the scan.');
      await scan(tester);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(summary(tester), contains('Your invoice was not changed.'));
    });

    testWidgets('a result applied on its own keeps its own wording', (
      tester,
    ) async {
      await openEditor(tester);
      await scan(tester);
      expect(summary(tester), autoAppliedText);
    });
  });
}
