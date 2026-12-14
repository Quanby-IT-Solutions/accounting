// ACC-6: own profile, avatar and signature (M03).
import 'dart:convert';
import 'dart:ui' as ui;

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/account/data/account_image.dart';
import 'package:mobile/features/account/presentation/screens/account_screen.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/api/session_interceptor.dart';

import 'support/date_field.dart';

/// A 1x1 PNG, so previews decode.
final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

const _uploadedUrl = '/upload/file?key=companies%2Fc1%2Fx.png';

class _Server implements HttpClientAdapter {
  Map<String, Object?> user = {
    'id': 'u1',
    'email': 'staff@example.com',
    'name': 'Sam Staff',
    'firstname': 'Sam',
    'lastname': 'Staff',
    'fullname': null,
    'phoneNumber': '0917',
    'address': '1 Example St',
    'nationality': null,
    'birthdate': null,
    'gender': null,
    'image': null,
  };
  String? esign;
  final requests = <RequestOptions>[];
  final bodies = <String>[];

  /// The next write's answer: (status, body), an exception, or null.
  Object? writeAnswer;
  bool failEsignOnce = false;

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
    if (requestStream != null) {
      final bytes = <int>[];
      await for (final chunk in requestStream) {
        bytes.addAll(chunk);
      }
      bodies.add(latin1.decode(bytes));
    }
    final path = options.uri.path;
    if (failEsignOnce && options.method == 'POST' && path.endsWith('/esign')) {
      failEsignOnce = false;
      throw DioException.receiveTimeout(
        timeout: const Duration(seconds: 1),
        requestOptions: options,
      );
    }
    if (options.method != 'GET') {
      final answer = writeAnswer;
      writeAnswer = null;
      if (answer is Exception) throw answer;
      if (answer is (int, Object?)) return _json(answer.$2, status: answer.$1);
    }
    if (path == '/api/v1/users/u1' && options.method == 'GET') {
      return _json(user);
    }
    if (path == '/api/v1/users/u1' && options.method == 'PATCH') {
      user = {...user, ...(options.data as Map).cast<String, Object?>()};
      return _json(user);
    }
    if (path == '/api/v1/users/u1/esign') {
      if (options.method == 'POST') {
        esign = (options.data as Map)['esign'] as String?;
      }
      return _json({'esign': esign});
    }
    if (path == '/api/v1/upload/single') {
      return _json({'key': 'x', 'url': _uploadedUrl}, status: 201);
    }
    if (path == '/api/v1/upload/content') {
      return ResponseBody.fromBytes(_png, 200);
    }
    return _json({'message': 'unexpected $path'}, status: 404);
  }

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  @override
  void close({bool force = false}) {}
}

class _Picker implements AccountImagePicker {
  bool cameraDenied = false;
  Uint8List bytes = _png;

  @override
  Future<Uint8List?> takePhoto(double maxSide) async {
    if (cameraDenied) {
      throw captureProblemOf(PlatformException(code: 'camera_access_denied'));
    }
    return bytes;
  }

  @override
  Future<Uint8List?> choosePhoto(double maxSide) async => bytes;

  @override
  Future<Uint8List?> chooseFile() async => bytes;

  @override
  Future<Uint8List> convertHeic(Uint8List heic) async => heic;
}

class _Idle extends ResumeRevalidation {
  @override
  RevalidationState build() => RevalidationState.idle;
}

AccessFacts _facts({bool readOnly = false, bool grant = true}) => AccessFacts(
  allowedRoutes: {if (grant) '/account'},
  isReadOnlyWorkspace: readOnly,
  isFirmAdmin: false,
  isAdmin: false,
  workspaceRole: null,
  isClientWorkspace: false,
  hasWorkspace: true,
  concreteBranch: true,
);

void main() {
  late _Server server;
  late _Picker picker;
  var revoked = 0;
  setUp(() {
    server = _Server();
    picker = _Picker();
    revoked = 0;
  });

  Future<void> pump(
    WidgetTester tester, {
    AccessFacts? facts,
    Size size = const Size(800, 4000),
    double textScale = 1,
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final f = facts ?? _facts();
    final sessions = SessionInterceptor()..onRevoked = () => revoked++;
    final c = ProviderContainer(
      overrides: [
        dioProvider.overrideWithValue(
          Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
            ..httpClientAdapter = server
            ..interceptors.add(IdempotencyInterceptor())
            ..interceptors.add(sessions),
        ),
        accessProvider.overrideWith(
          (ref) async => Access(f, computeCapabilities(f)),
        ),
        resumeRevalidationProvider.overrideWith(_Idle.new),
        currentUserProvider.overrideWithValue(
          const UserModel(
            id: 'u1',
            name: 'Sam Staff',
            email: 'staff@example.com',
          ),
        ),
        accountImagePickerProvider.overrideWithValue(picker),
        signatureCleanerProvider.overrideWithValue((image) async => image),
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
    addTearDown(c.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: const Scaffold(body: AccountScreen()),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  Finder field(String label) => find.widgetWithText(TextFormField, label);
  String textOf(WidgetTester tester, String label) =>
      fieldValue(tester, field(label));

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text));
    await tester.tap(find.text(text));
    await tester.pumpAndSettle();
  }

  Future<void> edit(WidgetTester tester, String label, String value) async {
    if (await setDate(tester, field(label), value)) return;
    await tester.enterText(field(label), value);
    await tester.pump();
  }

  testWidgets('AC1: a save sends only the changed own fields, keyed, and the '
      'session stays', (tester) async {
    await pump(tester);
    expect(textOf(tester, 'Display name'), 'Sam Staff');
    await edit(tester, 'Phone number', ' 0999 ');
    await tap(tester, 'Save profile');

    final save = server.writes.single;
    expect(save.method, 'PATCH');
    expect(save.uri.path, '/api/v1/users/u1');
    expect(save.data, {'phoneNumber': '0999'});
    expect(save.headers['Idempotency-Key'], isA<String>());
    expect(find.text('Profile saved'), findsOneWidget);
    expect(revoked, 0);
  });

  testWidgets('an empty name or a malformed birth date is not sent', (
    tester,
  ) async {
    await pump(tester);
    await edit(tester, 'Display name', '');
    await edit(tester, 'Birth date', '1/2/1990');
    await tap(tester, 'Save profile');
    expect(find.text('Enter your display name.'), findsOneWidget);
    expect(find.text('Use YYYY-MM-DD.'), findsOneWidget);
    expect(server.writes, isEmpty);
  });

  testWidgets('AC2: a signature is uploaded, then set for the signed-in user '
      'only; there is no user picker', (tester) async {
    await pump(tester);
    await tap(tester, 'Choose signature file');
    expect(server.writes, isEmpty, reason: 'nothing is sent before Save');
    await tap(tester, 'Save signature');

    final [upload, set] = server.writes;
    expect(upload.uri.path, '/api/v1/upload/single');
    expect(upload.uri.queryParameters['folder'], 'signatures');
    expect(upload.headers['content-type'], startsWith('multipart/form-data'));
    expect(upload.headers['Idempotency-Key'], isA<String>());
    expect(server.bodies.first, contains('name="file"'));
    expect(server.bodies.first, contains('image/png'));
    expect(set.uri.path, '/api/v1/users/u1/esign');
    expect(set.data, {'esign': _uploadedUrl});
    expect(set.headers['Idempotency-Key'], isA<String>());
    expect(find.text('Signature saved.'), findsOneWidget);
    expect(
      server.requests.where((r) => r.uri.path.startsWith('/api/v1/users/')),
      everyElement(
        predicate<RequestOptions>((r) => r.uri.pathSegments[3] == 'u1'),
      ),
    );
    expect(find.byType(DropdownButtonFormField<String>), findsNothing);
  });

  testWidgets('an avatar is uploaded to the profile folder and saved with '
      'users.update; removing it asks first', (tester) async {
    await pump(tester);
    await tap(tester, 'Choose photo');
    await tap(tester, 'Save photo');
    final [upload, update] = server.writes;
    expect(upload.uri.queryParameters['folder'], 'profile');
    expect(update.method, 'PATCH');
    expect(update.data, {'image': _uploadedUrl});

    await tap(tester, 'Remove photo');
    expect(server.writes, hasLength(2));
    await tap(tester, 'Remove');
    expect(server.writes.last.data, {'image': null});
    expect(find.text('No photo saved.'), findsOneWidget);
  });

  testWidgets('a saved signature is shown from the authorised download and can '
      'be removed', (tester) async {
    server.esign = _uploadedUrl;
    await pump(tester);
    final download = server.requests.singleWhere(
      (r) => r.uri.path == '/api/v1/upload/content',
    );
    expect(download.uri.queryParameters['key'], 'companies/c1/x.png');
    await tap(tester, 'Remove signature');
    await tap(tester, 'Remove');
    expect(server.writes.single.data, {'esign': null});
  });

  testWidgets('AC3: a temporary failure keeps the entries and does not read as '
      'an expired session; saving again reuses the key', (tester) async {
    await pump(tester);
    await edit(tester, 'Address', '2 New St');
    server.writeAnswer = DioException.receiveTimeout(
      timeout: const Duration(seconds: 1),
      requestOptions: RequestOptions(),
    );
    await tap(tester, 'Save profile');
    expect(find.textContaining('No answer from the server'), findsOneWidget);
    expect(find.textContaining('session has expired'), findsNothing);
    expect(textOf(tester, 'Address'), '2 New St');
    expect(revoked, 0);

    await tap(tester, 'Save profile');
    final keys = [for (final w in server.writes) w.headers['Idempotency-Key']];
    expect(keys, hasLength(2));
    expect(keys.first, keys.last);
    expect(find.text('Profile saved'), findsOneWidget);
  });

  testWidgets('AC3: a 5xx keeps the picked image and the retry succeeds', (
    tester,
  ) async {
    await pump(tester);
    await tap(tester, 'Choose signature file');
    server.writeAnswer = (503, {'message': 'down'});
    await tester.ensureVisible(find.text('Save signature'));
    await tester.tap(find.text('Save signature'));
    await tester.pumpAndSettle();
    expect(find.textContaining('temporary problem'), findsOneWidget);
    expect(find.text('Not saved yet.'), findsOneWidget);
    await tap(tester, 'Save signature');
    expect(find.text('Signature saved.'), findsOneWidget);
    expect(
      server.writes.where((r) => r.uri.path.endsWith('/upload/single')),
      hasLength(2),
      reason: 'the first upload failed, so it is sent again',
    );
  });

  testWidgets('after a lost answer to setEsign the retry saves the same '
      'upload with the same key', (tester) async {
    await pump(tester);
    await tap(tester, 'Choose signature file');
    server.failEsignOnce = true;
    await tap(tester, 'Save signature');
    expect(find.textContaining('No answer from the server'), findsOneWidget);
    await tap(tester, 'Save signature');
    final uploads = server.writes.where(
      (r) => r.uri.path.endsWith('/upload/single'),
    );
    final sets = server.writes.where((r) => r.uri.path.endsWith('/esign'));
    expect(uploads, hasLength(1));
    expect(sets, hasLength(2));
    expect(
      sets.first.headers['Idempotency-Key'],
      sets.last.headers['Idempotency-Key'],
    );
  });

  testWidgets('a refusal shows the server\'s reason', (tester) async {
    await pump(tester);
    await tap(tester, 'Choose signature file');
    server.writeAnswer = (400, {'message': 'Use a PNG, JPEG or WebP image'});
    await tap(tester, 'Save signature');
    expect(
      find.text('Not saved: Use a PNG, JPEG or WebP image'),
      findsOneWidget,
    );
  });

  for (final (name, facts, reason) in [
    ('a read-only workspace', _facts(readOnly: true), readOnlyReason),
    (
      'a missing account.profile.manage',
      _facts(grant: false),
      accountViewOnlyReason,
    ),
  ]) {
    testWidgets('AC4: $name shows read-only fields and no write control', (
      tester,
    ) async {
      server.esign = _uploadedUrl;
      await pump(tester, facts: facts);
      expect(textOf(tester, 'Display name'), 'Sam Staff');
      expect(
        tester.widget<TextFormField>(field('Display name')).enabled,
        isFalse,
      );
      expect(find.text(reason), findsOneWidget);
      expect(find.text('Save profile'), findsNothing);
      expect(find.textContaining('Choose'), findsNothing);
      expect(find.textContaining('Take'), findsNothing);
      expect(find.textContaining('Remove'), findsNothing);
      expect(server.writes, isEmpty);
    });
  }

  testWidgets('a denied camera says so and a file still works', (tester) async {
    picker.cameraDenied = true;
    await pump(tester);
    await tap(tester, 'Take photo now');
    expect(find.textContaining('Camera access is off'), findsOneWidget);
    await tap(tester, 'Choose photo file');
    expect(find.text('Save photo'), findsOneWidget);
  });

  testWidgets('a file that is not an image is refused before upload', (
    tester,
  ) async {
    picker.bytes = Uint8List.fromList(utf8.encode('%PDF-1.7'));
    await pump(tester);
    await tap(tester, 'Choose signature file');
    expect(find.text('Use a JPEG, PNG or WebP image.'), findsOneWidget);
    expect(find.text('Save signature'), findsNothing);
  });

  testWidgets('320 px wide at 200% text: no overflow', (tester) async {
    await pump(tester, size: const Size(320, 9000), textScale: 2);
    expect(tester.takeException(), isNull);
  });

  group('images', () {
    Future<Uint8List> png(int paper) async {
      // 4x1: one dark stroke pixel, three paper pixels.
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      canvas.drawRect(
        const Rect.fromLTWH(0, 0, 4, 1),
        Paint()..color = Color.fromARGB(255, paper, paper, paper),
      );
      canvas.drawRect(
        const Rect.fromLTWH(0, 0, 1, 1),
        Paint()..color = const Color(0xFF203080),
      );
      final image = await recorder.endRecording().toImage(4, 1);
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      return data!.buffer.asUint8List();
    }

    test('a signature on white paper becomes black on transparent', () async {
      final cleaned = await cleanSignature(
        PreparedImage(bytes: await png(255), type: AccountImageType.png),
      );
      final codec = await ui.instantiateImageCodec(cleaned.bytes);
      final image = (await codec.getNextFrame()).image;
      final data = await image.toByteData(
        format: ui.ImageByteFormat.rawStraightRgba,
      );
      final pixels = data!.buffer.asUint8List();
      expect(pixels.sublist(0, 4), [0, 0, 0, 255]);
      expect(pixels[7], 0);
    });

    test('a photo of greyish paper is left as picked', () async {
      final bytes = await png(180);
      final image = PreparedImage(bytes: bytes, type: AccountImageType.png);
      expect(await cleanSignature(image), same(image));
    });

    test('only uploaded files and image data URLs are previewed', () {
      expect(uploadedFileKey('/upload/file?key=a%2Fb.png'), 'a/b.png');
      expect(uploadedFileKey('https://elsewhere.example/a.png'), isNull);
      expect(inlineImageBytes('data:image/png;base64,AAAA'), hasLength(3));
      expect(inlineImageBytes('data:text/html;base64,AAAA'), isNull);
    });

    test('over 5 MB is refused', () {
      final big = Uint8List(accountImageMaxBytes + 1)
        ..setAll(0, const [0xff, 0xd8, 0xff]);
      expect(
        prepareAccountImage(big, convertHeic: (b) async => b),
        throwsA(isA<AccountImageProblem>()),
      );
    });
  });

  test('the Account destination needs the /account grant', () {
    final account = shellDestinations.firstWhere((d) => d.id == 'account');
    final f = _facts(grant: false);
    expect(account.visible(Access(f, computeCapabilities(f))), isFalse);
  });
}
