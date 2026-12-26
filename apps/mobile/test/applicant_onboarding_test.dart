// ACC-9: the applicant's onboarding application (the web's /onboarding).
import 'dart:convert';
import 'dart:typed_data';

import 'package:mobile/shared/widgets/app_text_field.dart';
import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:mobile/features/admin/presentation/onboarding_review_screens.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/features/applicant_onboarding/presentation/screens/applicant_onboarding_screen.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/workspace_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';

import 'support/applicant_harness.dart' show agreeToPrivacyPolicy;

const _base = '/api/v1/onboarding/application';

/// A 1x1 PNG.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

final _pdf = Uint8List.fromList(ascii.encode('%PDF-1.7\n'));

Map<String, Object?> _doc(String id, String kind, {String name = 'a.pdf'}) => {
  'id': id,
  'kind': kind,
  'name': name,
  'size': 100,
  'mimeType': 'application/pdf',
};

/// The server's applicant routes, kept in memory with the real version rule.
class _Server implements HttpClientAdapter {
  _Server({String status = 'draft', List<Map<String, Object?>>? documents}) {
    app = {
      'userId': 'u1',
      'email': 'owner@example.com',
      'name': 'Olive Owner',
      'status': status,
      'version': 3,
      'details': <String, Object?>{},
      'documents': documents ?? <Map<String, Object?>>[],
      'reviewNote': null,
      'submittedAt': null,
      'updatedAt': '2026-12-14T00:00:00.000Z',
      'companyId': null,
    };
  }

  late Map<String, Object?> app;
  bool noApplication = false;
  final requests = <RequestOptions>[];
  final uploads = <String>[];

  /// The next write: applied, then its answer lost (a timeout).
  bool loseNextAnswer = false;

  /// The next write is lost before it is applied.
  bool dropNextWrite = false;

  /// The next write answers this status, unapplied.
  int? refuseNext;

  int get version => app['version'] as int;

  ResponseBody _json(Object? body, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(body),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  Map<String, Object?> _body(RequestOptions options) {
    final data = options.data;
    return data is Map ? data.cast<String, Object?>() : const {};
  }

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    if (requestStream != null) {
      final bytes = <int>[];
      await for (final chunk in requestStream) {
        bytes.addAll(chunk);
      }
      uploads.add(latin1.decode(bytes));
    }
    final path = options.uri.path;
    if (options.method == 'GET' && path == _base) {
      return noApplication ? _json(null) : _json(app);
    }
    if (dropNextWrite) {
      dropNextWrite = false;
      throw DioException.receiveTimeout(
        timeout: const Duration(seconds: 1),
        requestOptions: options,
      );
    }
    final refused = refuseNext;
    if (refused != null) {
      refuseNext = null;
      return _json({'message': 'server words'}, status: refused);
    }
    int? sentVersion;
    if (options.data is FormData) {
      final fields = Map.fromEntries((options.data as FormData).fields);
      sentVersion = int.tryParse(fields['version'] ?? '');
    } else {
      sentVersion = _body(options)['version'] as int?;
    }
    if (sentVersion != version) {
      return _json({'message': 'changed'}, status: 409);
    }
    if (options.method == 'PUT' && path == _base) {
      app = {...app, 'details': _body(options)['details']};
    } else if (options.method == 'POST' && path == '$_base/submit') {
      app = {...app, 'status': 'submitted'};
    } else if (options.method == 'POST' && path == '$_base/documents') {
      final form = options.data as FormData;
      final fields = Map.fromEntries(form.fields);
      final file = form.files.single.value;
      app = {
        ...app,
        'documents': [
          ...(app['documents'] as List),
          {
            'id': 'd${(app['documents'] as List).length + 1}',
            'kind': fields['kind'],
            'name': file.filename,
            'size': file.length,
            'mimeType': file.contentType.toString(),
          },
        ],
      };
    } else if (options.method == 'DELETE' &&
        path.startsWith('$_base/documents/')) {
      final id = path.substring('$_base/documents/'.length);
      app = {
        ...app,
        'documents': (app['documents'] as List)
            .where((d) => (d as Map)['id'] != id)
            .toList(),
      };
    } else {
      return _json({'message': 'unexpected $path'}, status: 404);
    }
    app = {...app, 'version': version + 1};
    if (loseNextAnswer) {
      loseNextAnswer = false;
      throw DioException.receiveTimeout(
        timeout: const Duration(seconds: 1),
        requestOptions: options,
      );
    }
    return _json(app);
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  int get reads => requests.where((r) => r.method == 'GET').length;

  @override
  void close({bool force = false}) {}
}

class _Picker implements ApplicantDocumentPicker {
  PickedApplicantDocument next = PickedApplicantDocument(
    name: 'cor.pdf',
    bytes: _pdf,
    fromFile: true,
  );

  @override
  Future<PickedApplicantDocument?> takePhoto() async =>
      PickedApplicantDocument(name: 'image_picker_1.jpg', bytes: _png);

  @override
  Future<PickedApplicantDocument?> choosePhoto() async => next;

  @override
  Future<PickedApplicantDocument?> chooseFile() async => next;
}

/// Records the session re-read that "Open your workspace" asks for.
class _Auth extends AuthState {
  int refreshes = 0;

  @override
  Future<SessionModel?> build() async => const SessionModel(
    session: SessionData(token: 't'),
    user: UserModel(
      id: 'u1',
      name: 'Olive Owner',
      email: 'owner@example.com',
      onboardingRequired: true,
    ),
  );

  @override
  Future<bool> refreshSession() async {
    refreshes++;
    return true;
  }
}

void main() {
  group('who is an applicant', () {
    test('the session check says onboardingRequired', () {
      final user = UserModel.fromJson({
        'id': 'u1',
        'name': 'A',
        'email': 'a@x.test',
        'onboardingRequired': true,
      });
      expect(needsApplicantOnboarding(user), isTrue);
      expect(isOnboardingReviewerOnly(user), isFalse);
    });

    test('the sign-in answer carries the stored path', () {
      final user = UserModel.fromJson({
        'id': 'u1',
        'name': 'A',
        'email': 'a@x.test',
        'restrictedRedirectPath': '/onboarding',
      });
      expect(needsApplicantOnboarding(user), isTrue);
      expect(
        needsApplicantOnboarding(
          user.copyWith(restrictedRedirectPath: '/dashboard'),
        ),
        isFalse,
      );
    });

    test('a required password change and a reviewer come first', () {
      const user = UserModel(
        id: 'u1',
        name: 'A',
        email: 'a@x.test',
        onboardingRequired: true,
      );
      expect(
        needsApplicantOnboarding(user.copyWith(mustChangePassword: true)),
        isFalse,
      );
      const reviewer = UserModel(
        id: 'r1',
        name: 'R',
        email: 'r@x.test',
        isOnboardingAdmin: true,
      );
      expect(needsApplicantOnboarding(reviewer), isFalse);
      expect(isOnboardingReviewerOnly(reviewer), isTrue);
      expect(needsApplicantOnboarding(null), isFalse);
      expect(
        needsApplicantOnboarding(
          const UserModel(id: 'u', name: 'S', email: 's@x.test'),
        ),
        isFalse,
      );
    });
  });

  group('form rules (the web and the contract)', () {
    Map<String, Object?> complete() => {
      'legalName': 'Example Trading',
      'tin': '123-456-789',
      'rdo': 'RDO 39',
      'address': '1 Example St',
      'contactName': 'Olive Owner',
      'phone': '0917',
      'taxpayerSize': 'Small',
    };

    test('the required fields are the web\'s and the server\'s', () {
      expect(applicantDetailProblems(complete()), isEmpty);
      expect(applicantDetailProblems({}).keys.toSet(), {
        'legalName',
        'tin',
        'rdo',
        'address',
        'contactName',
        'phone',
        'taxpayerSize',
      });
      // Whitespace is not a value: the server trims.
      expect(
        applicantDetailProblems({...complete(), 'legalName': '   '}).keys,
        ['legalName'],
      );
    });

    test('the TIN and branch code follow the submission schema', () {
      for (final tin in ['123456789', '123-456-789']) {
        expect(applicantDetailProblems({...complete(), 'tin': tin}), isEmpty);
      }
      for (final tin in ['12345678', '123-456789', '123 456 789', 'abc']) {
        expect(
          applicantDetailProblems({...complete(), 'tin': tin})['tin'],
          'Enter a valid nine-digit TIN.',
        );
      }
      expect(
        applicantDetailProblems({...complete(), 'branchCode': '00000'}),
        isEmpty,
      );
      expect(
        applicantDetailProblems({...complete(), 'branchCode': '0001'}),
        contains('branchCode'),
      );
    });

    test('the limits are the contract\'s', () {
      final limits = {
        for (final field in [...applicantBusinessFields, applicantNotesField])
          field.id: field.maxLength,
      };
      expect(limits, {
        'legalName': 200,
        'tradeName': 200,
        'tin': 20,
        'branchCode': 5,
        'rdo': 120,
        'address': 500,
        'contactName': 160,
        'position': 120,
        'phone': 40,
        'taxpayerSize': 50,
        'notes': 1500,
      });
      expect(applicantDocumentMaxBytes, 5 * 1024 * 1024);
      expect(applicantDocumentMaxPerKind, 3);
      expect(applicantDocumentMaxCount, 20);
      expect(
        ApplicantDocumentKind.values
            .where((kind) => kind.required)
            .map((kind) => kind.wire),
        ['bir-registration', 'representative-id'],
      );
      expect(ApplicantDocumentKind.values.map((kind) => kind.wire), [
        'bir-registration',
        'representative-id',
        'system-details',
        'cas-permit',
        'representative-authority',
        'business-registration',
        'business-permit',
        'provider-certification',
        'sample-invoice',
      ]);
      expect(applicantCategories, hasLength(5));
    });

    test('a save keeps older keys and trims text', () {
      expect(
        applicantSaveDetails({
          'legalName': ' X ',
          'system': 'Legacy',
          'categories': ['A'],
        }),
        {
          'legalName': 'X',
          'system': 'Legacy',
          'categories': ['A'],
        },
      );
    });

    test('a document is a non-empty PDF, JPG or PNG up to 5 MB', () {
      expect(
        prepareApplicantDocument(
          PickedApplicantDocument(name: 'a.PDF', bytes: _pdf, fromFile: true),
        ).type,
        ApplicantDocumentType.pdf,
      );
      final photo = prepareApplicantDocument(
        PickedApplicantDocument(name: 'image', bytes: _png),
      );
      expect(
        (photo.name, photo.type),
        ('Photo.png', ApplicantDocumentType.png),
      );
      String? problem(PickedApplicantDocument picked) {
        try {
          prepareApplicantDocument(picked);
          return null;
        } on ApplicantDocumentProblem catch (error) {
          return error.message;
        }
      }

      expect(
        problem(PickedApplicantDocument(name: 'a.pdf', bytes: Uint8List(0))),
        applicantDocumentSizeMessage,
      );
      expect(
        problem(
          PickedApplicantDocument(
            name: 'a.pdf',
            bytes: Uint8List(applicantDocumentMaxBytes + 1)
              ..setAll(0, ascii.encode('%PDF-')),
          ),
        ),
        applicantDocumentSizeMessage,
      );
      expect(
        problem(
          PickedApplicantDocument(name: 'a.docx', bytes: _pdf, fromFile: true),
        ),
        applicantDocumentTypeMessage,
      );
      expect(
        problem(
          PickedApplicantDocument(
            name: 'a.pdf',
            bytes: Uint8List.fromList(ascii.encode('<html>')),
            fromFile: true,
          ),
        ),
        applicantDocumentTypeMessage,
      );
    });
  });

  group('screen', () {
    late _Server server;
    late _Picker picker;
    late LocalDatabase db;
    late OperationRecordStore records;
    late _Auth auth;

    setUp(() {
      server = _Server();
      picker = _Picker();
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
      auth = _Auth();
    });
    tearDown(() => db.close());

    Future<void> pump(
      WidgetTester tester, {
      Size size = const Size(800, 3000),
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
          operationRecordStoreProvider.overrideWithValue(records),
          applicantDocumentPickerProvider.overrideWithValue(picker),
          authStateProvider.overrideWith(() => auth),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: const MaterialApp(home: ApplicantOnboardingScreen()),
        ),
      );
      await tester.pumpAndSettle();
    }

    Finder field(String label) => find.descendant(
      of: find.widgetWithText(FieldLabel, label),
      matching: find.byType(TextField),
    );

    Future<void> tap(WidgetTester tester, String text) async {
      final target = find.text(text).last;
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    Future<void> fillDetails(WidgetTester tester) async {
      for (final (label, value) in [
        ('Registered business name', 'Example Trading'),
        ('TIN', '123-456-789'),
        ('RDO (Revenue District Office)', 'RDO 39'),
        ('Registered address', '1 Example St'),
        ('Mobile or phone', '0917 000 0000'),
      ]) {
        await tester.ensureVisible(field(label));
        await tester.enterText(field(label), value);
      }
      final size = find.byKey(const ValueKey('applicant-taxpayerSize'));
      await tester.ensureVisible(size);
      await tester.pumpAndSettle();
      await tester.tap(size);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Small').last);
      await tester.pumpAndSettle();
    }

    Future<List<OperationRecord>> saved() =>
        db.select(db.operationRecords).get();

    testWidgets('a draft starts on the details, with the contact person '
        'from the account', (tester) async {
      await pump(tester);
      expect(find.text('Your onboarding application'), findsOneWidget);
      expect(find.text('Draft'), findsOneWidget);
      expect(find.text('1. Business details'), findsOneWidget);
      expect(find.text('owner@example.com'), findsOneWidget);
      final contact = tester.widget<TextField>(field('Contact person'));
      expect(contact.controller!.text, 'Olive Owner');
      // An applicant sends no workspace header.
      expect(
        server.requests.single.headers.keys.where(
          (name) => name.toLowerCase().startsWith('x-workspace'),
        ),
        isEmpty,
      );
    });

    testWidgets('Next checks the required details first, and sends nothing', (
      tester,
    ) async {
      await pump(tester);
      await tap(tester, 'Next: documents');
      expect(server.writes, isEmpty);
      expect(
        find.text('Check the highlighted details before continuing.'),
        findsOneWidget,
      );
      expect(find.text('TIN is required.'), findsOneWidget);
      expect(
        find.text('Registered business name is required.'),
        findsOneWidget,
      );
    });

    testWidgets('Save draft sends the version and details under the saved '
        'record\'s key, without checking them', (tester) async {
      await pump(tester);
      await tester.enterText(field('Trade name (optional)'), ' Shop ');
      await tap(tester, 'Save draft');
      final save = server.writes.single;
      expect((save.method, save.uri.path), ('PUT', _base));
      expect((save.data as Map)['version'], 3);
      expect((save.data as Map)['details'], {
        'contactName': 'Olive Owner',
        'tradeName': 'Shop',
      });
      final record = (await saved()).single;
      expect(save.headers['Idempotency-Key'], record.operationUuid);
      expect(record.kind, 'applicant.save');
      expect(record.state, OperationState.confirmed.name);
      expect(find.text('Draft saved.'), findsOneWidget);
    });

    testWidgets('details, documents, review and submit', (tester) async {
      await pump(tester);
      await fillDetails(tester);
      await tap(tester, 'Next: documents');
      expect(server.writes.single.method, 'PUT');
      expect(find.text('2. Documents'), findsOneWidget);

      // Required documents first.
      await tap(tester, 'Next: review and submit');
      expect(find.text(applicantMissingDocumentsMessage), findsOneWidget);

      // Upload one file to each required category.
      final adds = find.text('Add a file');
      await tester.ensureVisible(adds.at(0));
      await tester.tap(adds.at(0));
      await tester.pumpAndSettle();
      await tap(tester, 'Choose file (PDF, JPG or PNG)');
      final upload = server.writes.last;
      expect(upload.uri.path, '$_base/documents');
      final form = upload.data as FormData;
      expect(Map.fromEntries(form.fields), {
        'kind': 'bir-registration',
        'version': '4',
      });
      expect(form.files.single.key, 'file');
      expect(form.files.single.value.filename, 'cor.pdf');
      expect(form.files.single.value.contentType.toString(), 'application/pdf');
      expect(find.text('cor.pdf'), findsOneWidget);

      await tester.ensureVisible(find.text('Add a file').at(1));
      await tester.tap(find.text('Add a file').at(1));
      await tester.pumpAndSettle();
      await tap(tester, 'Take photo');
      expect(find.text('image_picker_1.jpg'), findsOneWidget);

      // Remove sends the version.
      await tester.ensureVisible(find.byTooltip('Remove cor.pdf'));
      await tester.tap(find.byTooltip('Remove cor.pdf'));
      await tester.pumpAndSettle();
      final remove = server.writes.last;
      expect(
        (remove.method, remove.uri.path),
        ('DELETE', '$_base/documents/d1'),
      );
      expect(remove.data, {'version': 6});
      expect(find.text('cor.pdf'), findsNothing);
      await tester.ensureVisible(find.text('Add a file').at(0));
      await tester.tap(find.text('Add a file').at(0));
      await tester.pumpAndSettle();
      await tap(tester, 'Choose file (PDF, JPG or PNG)');

      await tap(tester, 'Next: review and submit');
      expect(find.text('3. Review and submit'), findsOneWidget);
      expect(find.text('Example Trading'), findsOneWidget);

      // Consent is required.
      final writes = server.writes.length;
      await tap(tester, 'Submit application');
      expect(server.writes, hasLength(writes));
      expect(
        find.text('Confirm the privacy notice before submitting.'),
        findsOneWidget,
      );
      await agreeToPrivacyPolicy(tester); // RON-397
      await tap(tester, 'Submit application');
      final submit = server.writes.last;
      expect((submit.method, submit.uri.path), ('POST', '$_base/submit'));
      expect(submit.data, {'version': 8, 'consent': true});
      expect(find.text('Under review'), findsWidgets);
      // RON-398: the page updates by itself.
      expect(find.text('Refresh status'), findsNothing);
      expect((await saved()).map((record) => record.kind).toSet(), {
        'applicant.save',
        'applicant.uploadDocument',
        'applicant.removeDocument',
        'applicant.submit',
      });
    });

    group('a lost answer is checked before any retry', () {
      setUp(() {
        server =
            _Server(
                documents: [
                  _doc('d1', 'bir-registration'),
                  _doc('d2', 'representative-id'),
                ],
              )
              ..app['details'] = {
                'legalName': 'Example Trading',
                'tin': '123456789',
                'rdo': 'RDO 39',
                'address': '1 Example St',
                'contactName': 'Olive Owner',
                'phone': '0917',
                'taxpayerSize': 'Small',
              };
      });

      Future<void> toReview(WidgetTester tester) async {
        await pump(tester);
        await tap(tester, 'Next: documents');
        await tap(tester, 'Next: review and submit');
        await agreeToPrivacyPolicy(tester); // RON-397
      }

      testWidgets('a submission that went through is settled by the re-read, '
          'never sent again', (tester) async {
        await toReview(tester);
        server.loseNextAnswer = true;
        final reads = server.reads;
        await tap(tester, 'Submit application');
        expect(
          server.writes.where((w) => w.uri.path.endsWith('/submit')),
          hasLength(1),
        );
        expect(server.reads, reads + 1);
        expect(find.text('Under review'), findsWidgets);
        final submit = (await saved()).last;
        expect(submit.kind, 'applicant.submit');
        expect(submit.state, OperationState.confirmed.name);
      });

      testWidgets('a submission that did not happen is resent with the same '
          'key only by Try again', (tester) async {
        await toReview(tester);
        server.dropNextWrite = true;
        await tap(tester, 'Submit application');
        expect(find.text('We couldn’t confirm that change'), findsOneWidget);
        expect(find.text('Try again'), findsOneWidget);
        final first = server.writes.last;
        await tap(tester, 'Try again');
        final second = server.writes.last;
        expect(second.uri.path, '$_base/submit');
        expect(
          second.headers['Idempotency-Key'],
          first.headers['Idempotency-Key'],
        );
        expect(second.data, first.data);
        expect(find.text('Under review'), findsWidgets);
      });
    });

    testWidgets('a 409 locks the form until the saved application is '
        'reloaded', (tester) async {
      await pump(tester);
      server.app['version'] = 9;
      await tap(tester, 'Save draft');
      expect(
        find.text(
          'This application changed since you opened it. Reload the saved '
          'version before making more changes.',
        ),
        findsOneWidget,
      );
      final record = (await saved()).single;
      expect(record.state, OperationState.refused.name);
      await tap(tester, 'Save draft');
      expect(server.writes, hasLength(1));
      await tap(tester, 'Reload saved application');
      await tap(tester, 'Save draft');
      expect(server.writes, hasLength(2));
      expect((server.writes.last.data as Map)['version'], 9);
    });

    testWidgets('a refusal shows the app\'s words, never the server\'s', (
      tester,
    ) async {
      await pump(tester);
      server.refuseNext = 400;
      await tap(tester, 'Save draft');
      expect(find.text('server words'), findsNothing);
      expect(
        find.text('Some details were not accepted. Check them and save again.'),
        findsOneWidget,
      );
    });

    testWidgets('changes requested shows the reviewer\'s note and the form', (
      tester,
    ) async {
      server = _Server(status: 'changes_requested')
        ..app['reviewNote'] = 'Upload a clearer ID.';
      await pump(tester);
      // RON-395: the note also opens in a message first, as on the web.
      await tap(tester, 'Update my application');
      expect(find.text('Changes requested'), findsOneWidget);
      expect(find.text('Changes requested by our team'), findsOneWidget);
      expect(find.text('Upload a clearer ID.'), findsOneWidget);
      expect(find.text('Save draft'), findsOneWidget);
    });

    testWidgets('submitted is read-only and is read again by itself', (
      tester,
    ) async {
      server = _Server(
        status: 'submitted',
        documents: [_doc('d1', 'bir-registration', name: 'cor.pdf')],
      );
      await pump(tester);
      expect(find.text('Save draft'), findsNothing);
      // RON-398: the web's words and its 4 seconds.
      expect(find.textContaining('Our team is checking'), findsOneWidget);
      final reads = server.reads;
      await tester.pump(const Duration(seconds: 4));
      await tester.pumpAndSettle();
      expect(server.reads, reads + 1);
      await tap(tester, 'Submitted details and documents');
      expect(find.text('cor.pdf'), findsOneWidget);
      expect(find.byTooltip('Remove cor.pdf'), findsNothing);
    });

    testWidgets('approved offers the workspace, which reads the session '
        'again', (tester) async {
      server = _Server(status: 'approved');
      await pump(tester);
      // RON-398: the web's words.
      expect(find.text('Congratulations, you’re approved!'), findsOneWidget);
      await tap(tester, 'Open your workspace');
      expect(auth.refreshes, 1);
    });

    testWidgets('no application: the account goes to its workspace', (
      tester,
    ) async {
      server.noApplication = true;
      await pump(tester);
      expect(
        find.text('There’s no onboarding application for this account.'),
        findsOneWidget,
      );
      await tap(tester, 'Go to your workspace');
      expect(auth.refreshes, 1);
    });

    testWidgets('fits a small screen at 200 % text', (tester) async {
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await pump(tester, size: const Size(360, 640));
      expect(tester.takeException(), isNull);
      expect(find.text('Next: documents'), findsOneWidget);
    });
  });

  test('an applicant or a reviewer gets no workspace, and the app asks the '
      'server for none', () async {
    for (final user in const [
      UserModel(
        id: 'u1',
        name: 'A',
        email: 'a@x.test',
        restrictedRedirectPath: '/onboarding',
      ),
      UserModel(
        id: 'r1',
        name: 'R',
        email: 'r@x.test',
        isOnboardingAdmin: true,
      ),
    ]) {
      final server = _Server();
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
          currentUserProvider.overrideWithValue(user),
          workspaceInterceptorProvider.overrideWithValue(
            WorkspaceInterceptor(),
          ),
        ],
      );
      addTearDown(c.dispose);
      expect(
        await c.read(workspaceControllerProvider.future),
        isA<NoWorkspace>(),
      );
      expect(server.requests, isEmpty);
    }
  });

  // RON-321: replaces the "review is on the web" placeholder.
  testWidgets('a reviewer gets the review queue and sign out', (tester) async {
    final server = _Server();
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(Dio()..httpClientAdapter = server),
        currentUserProvider.overrideWithValue(
          const UserModel(
            id: 'r1',
            name: 'R',
            email: 'r@x.test',
            isOnboardingAdmin: true,
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: const MaterialApp(
          home: Scaffold(body: OnboardingApplicationsScreen(signOut: true)),
        ),
      ),
    );
    await tester.runAsync(() => Future<void>.delayed(Duration.zero));
    await tester.pumpAndSettle();
    expect(find.textContaining('Review submitted documents'), findsOneWidget);
    expect(find.text('Sign out'), findsOneWidget);
  });
}
