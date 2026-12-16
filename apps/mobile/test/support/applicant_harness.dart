/// The applicant onboarding screen over an application kept in memory, for
/// the web parity tickets RON-394 to RON-398.
library;

import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/theme/flex_theme_config.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_onboarding_repository.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/applicant_onboarding/presentation/widgets/applicant_privacy_consent.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';

/// Stands for the public Contact page.
const applicantContactStub = 'The Contact page';

const applicantSmallPhone = Size(360, 640);
const applicantTablet = Size(1280, 800);

const completeApplicantDetails = <String, Object?>{
  'legalName': 'Example Trading',
  'tin': '123-456-789',
  'rdo': 'RDO 39',
  'address': '1 Example Street, Example City',
  'contactName': 'Olive Owner',
  'phone': '0917 000 0000',
  'taxpayerSize': 'Small',
};

Map<String, Object?> applicantDocumentJson(
  String id,
  String kind, {
  String? name,
  int size = 1200,
  String mimeType = 'application/pdf',
}) => {
  'id': id,
  'kind': kind,
  'name': name ?? '$id.pdf',
  'size': size,
  'mimeType': mimeType,
};

/// The two required documents.
final requiredApplicantDocuments = [
  applicantDocumentJson('cor', 'bir-registration'),
  applicantDocumentJson('id', 'representative-id'),
];

/// The server's answer, as JSON, so parsing is covered too.
Map<String, Object?> applicantJson({
  String status = 'draft',
  Map<String, Object?> details = completeApplicantDetails,
  List<Map<String, Object?>> documents = const [],
  Map<String, Object?> more = const {},
}) => {
  'userId': 'u1',
  'email': 'owner@example.com',
  'name': 'Olive Owner',
  'status': status,
  'version': 3,
  'details': details,
  'documents': documents,
  'reviewNote': null,
  'submittedAt': null,
  'updatedAt': '2026-12-14T00:00:00.000Z',
  ...more,
};

class FakeApplicantRepository extends ApplicantOnboardingRepository {
  FakeApplicantRepository(this.json) : super(Dio());

  Map<String, Object?> json;
  final writes = <String>[];
  int reads = 0;

  /// Thrown by the next reads.
  Object? readError;

  ApplicantApplication get app => ApplicantApplication.fromJson(json)!;

  ApplicantApplication _apply(String write, Map<String, Object?> change) {
    writes.add(write);
    json = {...json, ...change, 'version': (json['version']! as int) + 1};
    return app;
  }

  List<Object?> get _documents => json['documents']! as List<Object?>;

  @override
  Future<ApplicantApplication?> current() async {
    reads++;
    if (readError case final error?) throw error;
    return app;
  }

  @override
  Future<ApplicantApplication> save(
    Map<String, Object?> payload,
    Options options,
  ) async => _apply('save', {'details': payload['details']});

  @override
  Future<ApplicantApplication> submit(
    Map<String, Object?> payload,
    Options options,
  ) async => _apply('submit', {
    'status': 'submitted',
    'submittedAt': '2026-12-17T01:05:00.000Z',
  });

  @override
  Future<ApplicantApplication> removeDocument(
    String documentId,
    int version,
    Options options,
  ) async => _apply('remove $documentId', {
    'documents': [
      for (final document in _documents)
        if ((document! as Map)['id'] != documentId) document,
    ],
  });

  @override
  Future<ApplicantApplication> upload(
    PreparedApplicantDocument document,
    ApplicantDocumentKind kind,
    int version,
    Options options,
  ) async => _apply('upload ${kind.wire}', {
    'documents': [
      ..._documents,
      applicantDocumentJson(
        'n${_documents.length}',
        kind.wire,
        name: document.name,
        size: document.bytes.length,
        mimeType: document.type.mime,
      ),
    ],
  });
}

class FakeApplicantPicker implements ApplicantDocumentPicker {
  final _file = PickedApplicantDocument(
    name: 'cor.pdf',
    bytes: Uint8List.fromList(ascii.encode('%PDF-1.7\n')),
    fromFile: true,
  );

  @override
  Future<PickedApplicantDocument?> takePhoto() async => _file;
  @override
  Future<PickedApplicantDocument?> choosePhoto() async => _file;
  @override
  Future<PickedApplicantDocument?> chooseFile() async => _file;
}

/// Shows the applicant's screen. [settle] false pumps a few frames only, for
/// a view that keeps moving.
Future<ProviderContainer> pumpApplicant(
  WidgetTester tester,
  FakeApplicantRepository repository, {
  Size size = const Size(800, 3000),
  double scale = 1,
  bool dark = false,
  List<Override> overrides = const [],
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final db = LocalDatabase(NativeDatabase.memory());
  addTearDown(db.close);
  final container = ProviderContainer(
    overrides: [
      applicantOnboardingRepositoryProvider.overrideWithValue(repository),
      applicantDocumentPickerProvider.overrideWithValue(FakeApplicantPicker()),
      operationRecordStoreProvider.overrideWithValue(
        OperationRecordStore(database: (_) async => db),
      ),
      ...overrides,
    ],
  );
  addTearDown(container.dispose);
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (_, _) =>
            const CentredPage(child: ApplicantOnboardingScreen()),
      ),
      GoRoute(
        path: '/info/contact',
        builder: (_, _) => const Scaffold(body: Text(applicantContactStub)),
      ),
    ],
  );
  addTearDown(router.dispose);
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

/// The form's own list, not a field's inner scroll view.
final applicantFormList = find
    .descendant(
      of: find.byType(SectionedFormLayout),
      matching: find.byType(Scrollable),
    )
    .first;

/// Scrolls to [target] when it is not built yet, then taps it.
Future<void> tapApplicant(WidgetTester tester, Finder target) async {
  if (target.evaluate().isEmpty) {
    await tester.scrollUntilVisible(target, 200, scrollable: applicantFormList);
  }
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Finder applicantPrimary(String label) =>
    find.widgetWithText(FilledButton, label);

Future<void> toApplicantDocuments(WidgetTester tester) =>
    tapApplicant(tester, applicantPrimary('Next: documents'));

Future<void> toApplicantReview(WidgetTester tester) async {
  await toApplicantDocuments(tester);
  await tapApplicant(tester, applicantPrimary('Next: review and submit'));
}

Future<void> scrollPolicyToEnd(WidgetTester tester) async {
  final position = tester
      .state<ScrollableState>(
        find
            .descendant(
              of: find.byType(ApplicantPolicyReader),
              matching: find.byType(Scrollable),
            )
            .first,
      )
      .position;
  position.jumpTo(position.maxScrollExtent);
  await tester.pumpAndSettle();
}

/// RON-397: the consent box opens the privacy policy; its end turns on the
/// button that checks the box.
Future<void> agreeToPrivacyPolicy(WidgetTester tester) async {
  await tester.ensureVisible(find.byType(CheckboxListTile).last);
  await tester.tap(find.byType(CheckboxListTile).last);
  await tester.pumpAndSettle();
  await scrollPolicyToEnd(tester);
  await tester.tap(applicantPrimary(applicantPolicyAgree));
  await tester.pumpAndSettle();
}
