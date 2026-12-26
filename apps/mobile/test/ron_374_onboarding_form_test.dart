// RON-374: the onboarding application form after mockups 01 and 02. Layout,
// step changes and where each state is shown; the requests and their replay
// rules are covered by applicant_onboarding_test.dart.
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_application_parts.dart';
import 'package:mobile/features/auth/presentation/widgets/auth_shell.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/display/step_progress_bar.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

import 'support/applicant_harness.dart' show agreeToPrivacyPolicy;

const _complete = <String, Object?>{
  'legalName': 'Example Trading',
  'tin': '123-456-789',
  'rdo': 'RDO 39',
  'address': '1 Example Street, Example City',
  'contactName': 'Olive Owner',
  'phone': '0917 000 0000',
  'taxpayerSize': 'Small',
};

const _documents = [
  ApplicantDocument(
    id: 'd1',
    kind: ApplicantDocumentKind.birRegistration,
    name: 'registration.pdf',
    size: 9,
    mimeType: 'application/pdf',
  ),
  ApplicantDocument(
    id: 'd2',
    kind: ApplicantDocumentKind.representativeId,
    name: 'identity.pdf',
    size: 9,
    mimeType: 'application/pdf',
  ),
];

ApplicantApplication _application({
  Map<String, Object?> details = const {},
  List<ApplicantDocument> documents = const [],
  int version = 3,
}) => ApplicantApplication(
  userId: 'u1',
  email: 'owner@example.com',
  name: 'Olive Owner',
  status: ApplicantStatus.draft,
  version: version,
  details: details,
  documents: documents,
  reviewNote: null,
  updatedAt: DateTime.utc(2026, 12, 14),
);

class _Repository extends ApplicantOnboardingRepository {
  _Repository(this.app) : super(Dio());

  ApplicantApplication app;
  final writes = <String>[];

  /// What the next write answers with instead of being applied.
  Object? nextError;

  /// Holds the next write open.
  Completer<void>? hold;

  bool offline = false;

  Future<ApplicantApplication> _apply(
    String name,
    ApplicantApplication Function() change,
  ) async {
    writes.add(name);
    await hold?.future;
    final error = nextError;
    nextError = null;
    if (error != null) throw error;
    return app = change();
  }

  @override
  Future<ApplicantApplication?> current() async {
    if (offline) {
      throw DioException.connectionError(
        requestOptions: RequestOptions(),
        reason: 'offline',
      );
    }
    return app;
  }

  @override
  Future<ApplicantApplication> save(
    Map<String, Object?> payload,
    Options options,
  ) => _apply(
    'save',
    () => _application(
      details: (payload['details']! as Map).cast<String, Object?>(),
      documents: app.documents,
      version: app.version + 1,
    ),
  );

  @override
  Future<ApplicantApplication> upload(
    PreparedApplicantDocument document,
    ApplicantDocumentKind kind,
    int version,
    Options options,
  ) => _apply(
    'upload ${kind.wire}',
    () => _application(
      details: app.details,
      documents: [
        ...app.documents,
        ApplicantDocument(
          id: 'n${app.documents.length}',
          kind: kind,
          name: document.name,
          size: document.bytes.length,
          mimeType: document.type.mime,
        ),
      ],
      version: app.version + 1,
    ),
  );
}

class _Picker implements ApplicantDocumentPicker {
  PickedApplicantDocument next = PickedApplicantDocument(
    name: 'cor.pdf',
    bytes: Uint8List.fromList(ascii.encode('%PDF-1.7\n')),
    fromFile: true,
  );

  @override
  Future<PickedApplicantDocument?> takePhoto() async => next;
  @override
  Future<PickedApplicantDocument?> choosePhoto() async => next;
  @override
  Future<PickedApplicantDocument?> chooseFile() async => next;
}

DioException _refused(int status) => DioException(
  requestOptions: RequestOptions(),
  type: DioExceptionType.badResponse,
  response: Response<Object?>(
    requestOptions: RequestOptions(),
    statusCode: status,
  ),
);

DioException _lost() => DioException.receiveTimeout(
  timeout: const Duration(seconds: 1),
  requestOptions: RequestOptions(),
);

const _small = Size(360, 640);
const _sizes = [_small, Size(600, 960), Size(800, 1280), Size(1280, 800)];

late LocalDatabase _db;

Future<void> _pump(
  WidgetTester tester,
  _Repository repository, {
  Size size = const Size(800, 3000),
  double scale = 1,
  bool dark = false,
  _Picker? picker,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  tester.view.viewInsets = FakeViewPadding.zero;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    ProviderScope(
      key: UniqueKey(),
      overrides: [
        applicantOnboardingRepositoryProvider.overrideWithValue(repository),
        applicantDocumentPickerProvider.overrideWithValue(picker ?? _Picker()),
        operationRecordStoreProvider.overrideWithValue(
          OperationRecordStore(database: (_) async => _db),
        ),
      ],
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
        // As the router shows it.
        home: const CentredPage(child: ApplicantOnboardingScreen()),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Finder _field(String label) => find.descendant(
  of: find.widgetWithText(FieldLabel, label),
  matching: find.byType(TextField),
);
Finder _primary(String label) => find.widgetWithText(FilledButton, label);
const _toDocuments = 'Next: documents';
const _toReview = 'Next: review and submit';

/// The form's own list, not a field's inner scroll view.
final _list = find
    .descendant(
      of: find.byType(SectionedFormLayout),
      matching: find.byType(Scrollable),
    )
    .first;

Future<void> _tap(WidgetTester tester, Finder target) async {
  if (target.evaluate().isEmpty) {
    await tester.scrollUntilVisible(target, 200, scrollable: _list);
  }
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _choosePdf(WidgetTester tester, int row) async {
  await _tap(tester, find.text('Add a file').at(row));
  await tester.tap(find.text('Choose file (PDF, JPG or PNG)'));
  await tester.pumpAndSettle();
}

ApplicantDocumentState _stateOf(
  WidgetTester tester,
  ApplicantDocumentKind kind,
) => tester
    .widgetList<ApplicantDocumentRow>(find.byType(ApplicantDocumentRow))
    .firstWhere((row) => row.kind == kind)
    .state;

/// Scrolls through the whole step: every part is laid out once.
Future<void> _sweep(WidgetTester tester, String reason) async {
  expect(tester.takeException(), isNull, reason: reason);
  final position = tester.state<ScrollableState>(_list).position;
  while (position.extentAfter > 0) {
    position.jumpTo(
      (position.pixels + position.viewportDimension / 2).clamp(
        0,
        position.maxScrollExtent,
      ),
    );
    await tester.pump();
    expect(tester.takeException(), isNull, reason: reason);
  }
}

void main() {
  setUp(() => _db = LocalDatabase(NativeDatabase.memory()));
  tearDown(() => _db.close());

  for (final dark in [false, true]) {
    for (final size in _sizes) {
      for (final scale in [1.0, if (size == _small) 2.0]) {
        testWidgets(
          'every step fits ${size.width.toInt()}x${size.height.toInt()} at '
          '${(scale * 100).toInt()} %, ${dark ? 'dark' : 'light'}, keyboard '
          'down and up',
          (tester) async {
            await _pump(
              tester,
              _Repository(
                _application(
                  details: {
                    ..._complete,
                    'categories': applicantCategories.take(2).toList(),
                  },
                  documents: _documents,
                ),
              ),
              size: size,
              scale: scale,
              dark: dark,
            );
            for (final (step, label) in [
              (1, _toDocuments),
              (2, _toReview),
              (3, 'Submit application'),
            ]) {
              final bar = tester.widget<StepProgressBar>(
                find.byType(StepProgressBar),
              );
              expect((bar.step, bar.total), (step, 3));
              expect(find.text('STEP $step OF 3'), findsOneWidget);
              // One full-width 56 dp action, pinned and lined up.
              final action = tester.getRect(_primary(label));
              expect(action.height, greaterThanOrEqualTo(56));
              expect(action.bottom, lessThanOrEqualTo(size.height));
              expect(action.center.dx, closeTo(size.width / 2, 0.5));
              final progress = tester.getRect(find.byType(StepProgressBar));
              expect(action.left, closeTo(progress.left, 0.5));
              expect(action.right, closeTo(progress.right, 0.5));
              expect(progress.width, lessThanOrEqualTo(720));

              await _sweep(tester, 'step $step');
              tester.view.viewInsets = FakeViewPadding(
                bottom: size == _small ? 280 : 360,
              );
              await tester.pumpAndSettle();
              await _sweep(tester, 'step $step, keyboard');
              tester.view.viewInsets = FakeViewPadding.zero;
              await tester.pumpAndSettle();
              if (step < 3) {
                await tester.tap(_primary(label));
                await tester.pumpAndSettle();
              }
            }
          },
        );
      }
    }
  }

  testWidgets('a step change is announced once, by its heading', (
    tester,
  ) async {
    final handle = tester.ensureSemantics();
    await _pump(
      tester,
      _Repository(_application(details: _complete, documents: _documents)),
    );
    List<String> live() {
      final found = <String>[];
      void visit(SemanticsNode node) {
        final data = node.getSemanticsData();
        if (data.flagsCollection.isLiveRegion) found.add(data.label);
        node.visitChildren((child) {
          visit(child);
          return true;
        });
      }

      visit(
        tester
            .binding
            .renderViews
            .first
            .owner!
            .semanticsOwner!
            .rootSemanticsNode!,
      );
      return found;
    }

    expect(live(), ['1. Business details']);
    await _tap(tester, _primary(_toDocuments));
    expect(live(), ['2. Documents']);
    await _tap(tester, _primary(_toReview));
    expect(live(), ['3. Review and submit']);
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    handle.dispose();
  });

  testWidgets('categories are one list of checkmark rows', (tester) async {
    final handle = tester.ensureSemantics();
    await _pump(tester, _Repository(_application()));
    expect(find.byType(CheckboxListTile), findsNothing);
    final row = find.widgetWithText(ListTile, applicantCategories.first);
    Finder check(IconData icon) =>
        find.descendant(of: row, matching: find.byIcon(icon));
    expect(check(Icons.circle_outlined), findsOneWidget);
    await _tap(tester, row);
    expect(check(Icons.check_circle), findsOneWidget);
    expect(
      tester.getSemantics(row),
      isSemantics(
        label: applicantCategories.first,
        hasCheckedState: true,
        isChecked: true,
        hasTapAction: true,
      ),
    );
    await _tap(tester, row);
    expect(check(Icons.circle_outlined), findsOneWidget);
    handle.dispose();
  });

  testWidgets('the keyboard fits each field and Next goes to the next one', (
    tester,
  ) async {
    await _pump(tester, _Repository(_application()));
    for (final (label, type) in [
      ('TIN', TextInputType.number),
      ('Mobile or phone', TextInputType.phone),
      ('Registered address', TextInputType.streetAddress),
    ]) {
      expect(tester.widget<TextField>(_field(label)).keyboardType, type);
    }
    await tester.showKeyboard(_field('Registered business name'));
    for (final label in [
      'Trade name (optional)',
      'Registered address',
      'TIN',
    ]) {
      await tester.testTextInput.receiveAction(TextInputAction.next);
      await tester.pumpAndSettle();
      expect(
        tester.widget<TextField>(_field(label)).focusNode!.hasFocus,
        isTrue,
        reason: label,
      );
    }
  });

  testWidgets('a missing detail is marked under its field, and the first one '
      'is brought into view', (tester) async {
    final repository = _Repository(
      _application(details: {..._complete, 'phone': ''}),
    );
    await _pump(tester, repository, size: _small);
    await tester.tap(_primary(_toDocuments));
    await tester.pumpAndSettle();
    expect(repository.writes, isEmpty);
    final phone = _field('Mobile or phone');
    expect(
      find.descendant(
        of: phone,
        matching: find.text('Mobile or phone is required.'),
      ),
      findsOneWidget,
    );
    expect(tester.widget<TextField>(phone).focusNode!.hasFocus, isTrue);
    expect(tester.getRect(phone).top, inInclusiveRange(0, _small.height));
  });

  testWidgets('the bar says when the details were saved, and never shows a '
      'lost connection as an error', (tester) async {
    final repository = _Repository(_application(details: _complete));
    await _pump(tester, repository);
    expect(find.text('Last saved Dec 14, 2026, 8:00 AM'), findsOneWidget);

    await tester.enterText(_field('Trade name (optional)'), 'Shop');
    await tester.pump();
    expect(find.text('Changes not saved yet.'), findsOneWidget);

    repository
      ..nextError = _lost()
      ..offline = true;
    await _tap(tester, find.text('Save draft'));
    expect(find.text('Changes not saved yet.'), findsOneWidget);
    expect(find.text('We couldn’t confirm that change'), findsOneWidget);
    expect(find.byType(FormErrorBanner), findsNothing);
    expect(find.byType(AuthError), findsNothing);
    expect(
      tester
          .widget<TextField>(_field('Trade name (optional)'))
          .controller!
          .text,
      'Shop',
    );

    await _pump(tester, _Repository(_application()));
    expect(find.text('Not saved yet.'), findsOneWidget);
  });

  testWidgets('each document shows its own status; a failed upload says what '
      'to do and keeps the others', (tester) async {
    final repository = _Repository(
      _application(details: _complete, documents: [_documents.first]),
    );
    final picker = _Picker();
    await _pump(tester, repository, picker: picker);
    await _tap(tester, _primary(_toDocuments));
    const first = ApplicantDocumentKind.birRegistration;
    const second = ApplicantDocumentKind.representativeId;
    expect(_stateOf(tester, first), ApplicantDocumentState.uploaded);
    expect(_stateOf(tester, second), ApplicantDocumentState.missing);
    expect(find.widgetWithText(StatusPill, 'Missing'), findsOneWidget);
    // Nothing calls an optional document missing.
    // RON-394: two optional documents, as on the web.
    expect(find.widgetWithText(StatusPill, 'Not added'), findsNWidgets(2));

    // Refused by the server.
    repository.nextError = _refused(429);
    await _choosePdf(tester, 1);
    expect(_stateOf(tester, second), ApplicantDocumentState.failed);
    expect(find.widgetWithText(StatusPill, 'Upload failed'), findsOneWidget);
    expect(
      find.descendant(
        of: find.byType(ApplicantDocumentRow).at(1),
        matching: find.text('Too many uploads in progress. Try again shortly.'),
      ),
      findsOneWidget,
    );
    expect(find.byType(FormErrorBanner), findsNothing);
    expect(find.text('registration.pdf'), findsOneWidget);

    // Refused on the phone: nothing is sent.
    final sent = repository.writes.length;
    final good = picker.next;
    picker.next = PickedApplicantDocument(
      name: 'a.docx',
      bytes: good.bytes,
      fromFile: true,
    );
    await _choosePdf(tester, 1);
    expect(repository.writes, hasLength(sent));
    expect(find.text(applicantDocumentTypeMessage), findsOneWidget);

    // Uploading, with the action disabled, then uploaded.
    picker.next = good;
    final hold = repository.hold = Completer<void>();
    await _tap(tester, find.text('Add a file').at(1));
    await tester.tap(find.text('Choose file (PDF, JPG or PNG)'));
    for (var i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(_stateOf(tester, second), ApplicantDocumentState.uploading);
    expect(_stateOf(tester, first), ApplicantDocumentState.uploaded);
    final action = find.descendant(
      of: find.byType(StickyFormFooter),
      matching: find.byType(FilledButton),
    );
    expect(tester.widget<FilledButton>(action).onPressed, isNull);
    hold.complete();
    await tester.pumpAndSettle();
    expect(_stateOf(tester, second), ApplicantDocumentState.uploaded);

    // A lost answer is neither uploaded nor failed.
    repository
      ..hold = null
      ..nextError = _lost();
    await _choosePdf(tester, 2);
    expect(
      // RON-394: the third row of the web's four documents.
      _stateOf(tester, ApplicantDocumentKind.businessRegistration),
      ApplicantDocumentState.unconfirmed,
    );
  });

  testWidgets('the three sources share one sheet that scrolls at 200 %', (
    tester,
  ) async {
    await _pump(
      tester,
      _Repository(_application(details: _complete)),
      size: _small,
      scale: 2,
    );
    await tester.tap(_primary(_toDocuments));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byWidgetPredicate(
        (widget) =>
            widget is ApplicantDocumentRow &&
            widget.kind == ApplicantDocumentKind.birRegistration,
      ),
      100,
      scrollable: _list,
    );
    await _tap(tester, find.text('Add a file').first);
    expect(tester.takeException(), isNull);
    for (final source in [
      'Take photo',
      'Choose photo',
      'Choose file (PDF, JPG or PNG)',
    ]) {
      expect(find.text(source), findsOneWidget);
    }
  });

  testWidgets('Edit opens its step and comes back to Review', (tester) async {
    final repository = _Repository(
      _application(details: _complete, documents: _documents),
    );
    await _pump(tester, repository);
    await _tap(tester, _primary(_toDocuments));
    await _tap(tester, _primary(_toReview));
    expect(find.text('Edit'), findsNWidgets(4));

    // Details: the change is saved on the way back.
    await _tap(tester, find.text('Edit').first);
    expect(find.text('1. Business details'), findsOneWidget);
    await tester.enterText(_field('Registered business name'), 'New Name');
    // The system's Back does not leave the change behind unsaved.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('1. Business details'), findsOneWidget);
    expect(find.textContaining('not saved yet'), findsWidgets);
    final writes = repository.writes.length;
    await _tap(tester, _primary(_toReview));
    expect(repository.writes.skip(writes), ['save']);
    expect(find.text('3. Review and submit'), findsOneWidget);
    expect(find.text('New Name'), findsOneWidget);

    // Documents: Back and the main action both return.
    await _tap(tester, find.text('Edit').last);
    expect(find.text('2. Documents'), findsOneWidget);
    await _tap(tester, find.text('Back'));
    expect(find.text('3. Review and submit'), findsOneWidget);

    // Without an edit, Back goes one step back as before.
    await _tap(tester, find.text('Back'));
    expect(find.text('2. Documents'), findsOneWidget);
    await _tap(tester, find.text('Back'));
    expect(find.text('1. Business details'), findsOneWidget);
    expect(
      tester
          .widget<TextField>(_field('Registered business name'))
          .controller!
          .text,
      'New Name',
    );
  });

  testWidgets('short fields pair up from 600, Review has two columns from 840, '
      'and rotating keeps the text, the focus and the step', (tester) async {
    final repository = _Repository(
      _application(details: _complete, documents: _documents),
    );
    await _pump(tester, repository, size: const Size(800, 1280));
    double top(String label) => tester.getTopLeft(_field(label)).dy;
    expect(top('TIN'), top('Branch code (optional)'));
    await tester.ensureVisible(_field('TIN'));
    await tester.showKeyboard(_field('TIN'));
    await tester.enterText(_field('TIN'), '987-654-321');

    for (final size in [const Size(1280, 800), _small]) {
      tester.view.physicalSize = size;
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      final tin = tester.widget<TextField>(_field('TIN'));
      expect(tin.controller!.text, '987-654-321');
      expect(tin.focusNode!.hasFocus, isTrue, reason: '$size');
    }
    expect(top('Branch code (optional)'), greaterThan(top('TIN')));

    tester.view.physicalSize = const Size(1280, 800);
    await tester.pumpAndSettle();
    await _tap(tester, _primary(_toDocuments));
    await _tap(tester, _primary(_toReview));
    double left(String title) =>
        tester.getTopLeft(find.widgetWithText(ApplicantGroup, title)).dx;
    expect(left('Documents'), greaterThan(left('Your business')));

    tester.view.physicalSize = const Size(800, 1280);
    await tester.pumpAndSettle();
    expect(find.text('3. Review and submit'), findsOneWidget);
    expect(left('Documents'), left('Your business'));
  });

  testWidgets('the consent reminder sits under the consent', (tester) async {
    final repository = _Repository(
      _application(details: _complete, documents: _documents),
    );
    await _pump(tester, repository, size: _small);
    await tester.tap(_primary(_toDocuments));
    await tester.pumpAndSettle();
    await tester.tap(_primary(_toReview));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.byType(CheckboxListTile),
      200,
      scrollable: _list,
    );
    final writes = repository.writes.length;
    await tester.tap(_primary('Submit application'));
    await tester.pumpAndSettle();
    expect(repository.writes, hasLength(writes));
    const reminder = 'Confirm the privacy notice before submitting.';
    expect(find.text(reminder).hitTestable(), findsOneWidget);
    // RON-397: the policy opens in the app, not through an outside link.
    expect(find.text('Read the privacy policy'), findsNothing);
    await agreeToPrivacyPolicy(tester);
    expect(find.text(reminder), findsNothing);
  });
}
