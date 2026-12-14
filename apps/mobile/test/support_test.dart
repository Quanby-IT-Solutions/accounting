// SUP-1 and SUP-2: support tickets and service notices, web parity. Every
// write saves its operation_record first and sends its UUID as the
// Idempotency-Key; a lost answer is never resent on its own.
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/support/data/service_notices.dart';
import 'package:mobile/features/support/data/support_tickets.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

const _workspace = Workspace(
  userId: 'u1',
  companyId: 'north',
  companyName: 'North Trading Demo',
  branchId: 1,
  branchName: 'North Branch',
  canSwitchCompany: false,
  canSwitchBranch: false,
);

Access _access({bool hasWorkspace = true}) {
  final facts = AccessFacts(
    allowedRoutes: const {'/dashboard'},
    isReadOnlyWorkspace: false,
    isFirmAdmin: false,
    isAdmin: false,
    workspaceRole: null,
    isClientWorkspace: false,
    hasWorkspace: hasWorkspace,
    concreteBranch: true,
  );
  return Access(facts, computeCapabilities(facts));
}

Map<String, Object?> _ticket(
  String id, {
  String status = 'open',
  String? acknowledged,
  bool mine = false,
  String subject = 'Cannot open invoice',
}) => {
  'id': id,
  'subject': subject,
  'body': 'The PDF does not load.',
  'status': status,
  'createdAt': '2026-12-10T02:00:00.000Z',
  'firstResponseAt': acknowledged,
  'openedByCurrentUser': mine,
};

Map<String, Object?> _notice(String id, {bool active = true, String? ack}) => {
  'id': id,
  'kind': 'outage',
  'title': 'Planned maintenance',
  'body': 'Issuance pauses at 22:00.',
  'active': active,
  'createdAt': '2026-12-10T02:00:00.000Z',
  'acknowledgedAt': ack,
  'receiptCount': null,
};

class _Server implements HttpClientAdapter {
  final requests = <RequestOptions>[];
  bool canSubmit = true;
  bool canResolve = false;
  List<Map<String, Object?>> tickets = [];
  List<Map<String, Object?>> notices = [];
  String? nextCursor;

  /// The next write's answer: a status, or null for a lost answer.
  final answers = <int?>[];

  List<RequestOptions> get writes =>
      requests.where((r) => r.method != 'GET').toList();

  ResponseBody _json(Object? data, {int status = 200}) =>
      ResponseBody.fromString(
        jsonEncode(data),
        status,
        headers: {
          Headers.contentTypeHeader: [Headers.jsonContentType],
        },
      );

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final path = options.uri.path;
    if (options.method == 'GET' && path.endsWith('/support-tickets')) {
      return _json({
        'tickets': tickets,
        'nextCursor': nextCursor,
        'contacts': {
          'channels': 'support@example.invalid',
          'hours': 'Weekdays 08:00-17:00',
          'escalation': '',
        },
        'canSubmit': canSubmit,
        'canResolve': canResolve,
        'canEditContacts': false,
      });
    }
    if (options.method == 'GET' && path.endsWith('/service-notices')) {
      return _json({
        'entries': notices,
        'nextCursor': null,
        'canPublish': false,
      });
    }
    final answer = answers.isEmpty ? 200 : answers.removeAt(0);
    if (answer == null) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'lost',
      );
    }
    if (answer != 200) {
      return _json({
        'message': 'Server words https://example.invalid/x',
      }, status: answer);
    }
    if (options.method == 'POST' && path.endsWith('/support-tickets')) {
      final body = options.data as Map;
      tickets = [
        _ticket('9', mine: true, subject: body['subject'] as String)
          ..['body'] = body['body'],
        ...tickets,
      ];
      return _json({'id': '9'}, status: 201);
    }
    final ack = RegExp(r'/support-tickets/(\d+)/acknowledge$').firstMatch(path);
    if (ack != null) {
      for (final t in tickets) {
        if (t['id'] == ack[1]) t['firstResponseAt'] = '2026-12-11T00:00:00Z';
      }
      return _json({'ok': true});
    }
    final resolve = RegExp(r'/support-tickets/(\d+)/resolve$').firstMatch(path);
    if (resolve != null) {
      for (final t in tickets) {
        if (t['id'] == resolve[1]) t['status'] = 'resolved';
      }
      return _json({'ok': true});
    }
    final notice = RegExp(
      r'/service-notices/(\d+)/acknowledge$',
    ).firstMatch(path);
    if (notice != null) {
      for (final n in notices) {
        if (n['id'] == notice[1]) n['acknowledgedAt'] = '2026-12-11T00:00:00Z';
      }
      return _json({'ok': true});
    }
    return _json({'message': 'not found'}, status: 404);
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  group('parsing and rules', () {
    test('a page is checked field by field', () {
      final page = parseSupportPage({
        'tickets': [_ticket('3', acknowledged: '2026-12-11T00:00:00Z')],
        'nextCursor': '3',
        'contacts': {'channels': ' ', 'hours': null},
        'canSubmit': true,
        'canResolve': false,
      });
      expect(page.tickets.single.id, '3');
      expect(page.tickets.single.firstResponseAt, isNotNull);
      expect(page.nextCursor, '3');
      expect(page.contacts.isEmpty, isTrue);
      expect(page.canSubmit, isTrue);
      expect(
        () => parseSupportPage({
          'tickets': [_ticket('0')],
          'contacts': <String, Object?>{},
        }),
        throwsFormatException,
      );
      expect(() => parseSupportPage({'tickets': []}), throwsFormatException);
    });

    test('subject and description follow the server limits', () {
      expect(supportTicketProblem(' ', 'x'), isNotNull);
      expect(supportTicketProblem('a' * 161, 'x'), contains('160'));
      expect(supportTicketProblem('a', 'b' * 4001), contains('4000'));
      expect(supportTicketProblem('a' * 160, 'b' * 4000), isNull);
    });

    test('notice kinds read as the web labels them', () {
      final page = parseServiceNoticePage({
        'entries': [
          _notice('4'),
          {..._notice('5', active: false), 'kind': 'transition'},
        ],
        'nextCursor': null,
      });
      expect(page.entries.first.kindLabel, 'Service disruption');
      expect(page.entries.first.canAcknowledge, isTrue);
      expect(page.entries.last.kindLabel, 'Service transition');
      expect(page.entries.last.canAcknowledge, isFalse);
    });

    test('a lost answer is unknown, a refusal never is', () {
      final options = RequestOptions(path: '/x');
      expect(
        supportWriteOutcomeFor(
          DioException.connectionError(requestOptions: options, reason: 'x'),
        ),
        SupportWriteOutcome.unknown,
      );
      expect(
        supportWriteOutcomeFor(
          DioException.connectionTimeout(
            requestOptions: options,
            timeout: Duration.zero,
          ),
        ),
        SupportWriteOutcome.offline,
      );
      for (final (status, outcome) in [
        (400, SupportWriteOutcome.invalid),
        (403, SupportWriteOutcome.denied),
        (404, SupportWriteOutcome.gone),
        (500, SupportWriteOutcome.failed),
      ]) {
        expect(
          supportWriteOutcomeFor(
            DioException.badResponse(
              statusCode: status,
              requestOptions: options,
              response: Response(requestOptions: options, statusCode: status),
            ),
          ),
          outcome,
        );
      }
    });

    test('none of the support writes is replay-safe', () {
      for (final op in [
        WriteOperation.supportTicketOpen,
        WriteOperation.supportTicketAcknowledge,
        WriteOperation.supportTicketResolve,
        WriteOperation.serviceNoticeAcknowledge,
      ]) {
        expect(op.replaySafe, isFalse, reason: op.name);
      }
    });

    test('Support and Service Notices open in any company workspace', () {
      final ids = {
        for (final d in shellDestinations)
          if (d.visible(_access())) d.id,
      };
      expect(ids, containsAll(['support', 'service-notices']));
      final none = {
        for (final d in shellDestinations)
          if (d.visible(_access(hasWorkspace: false))) d.id,
      };
      expect(none.intersection({'support', 'service-notices'}), isEmpty);
    });
  });

  group('screens', () {
    late _Server server;
    late LocalDatabase db;
    late OperationRecordStore records;

    setUp(() {
      server = _Server();
      db = LocalDatabase(NativeDatabase.memory());
      records = OperationRecordStore(database: (_) async => db);
    });
    tearDown(() => db.close());

    Future<ProviderContainer> pump(WidgetTester tester, Widget screen) async {
      tester.view.physicalSize = const Size(800, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final c = ProviderContainer(
        overrides: [
          dioProvider.overrideWithValue(
            Dio(BaseOptions(baseUrl: 'http://10.0.2.2:3000/api'))
              ..httpClientAdapter = server
              ..interceptors.add(IdempotencyInterceptor()),
          ),
          accessProvider.overrideWith((ref) async => _access()),
          currentWorkspaceProvider.overrideWithValue(_workspace),
          operationRecordStoreProvider.overrideWithValue(records),
        ],
      );
      addTearDown(c.dispose);
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(home: Scaffold(body: screen)),
        ),
      );
      await tester.runAsync(() => Future<void>.delayed(Duration.zero));
      await tester.pumpAndSettle();
      return c;
    }

    Future<void> tap(WidgetTester tester, Finder finder) async {
      await tester.ensureVisible(finder);
      await tester.runAsync(() async {
        await tester.tap(finder);
        for (var i = 0; i < 10; i++) {
          await Future<void>.delayed(const Duration(milliseconds: 10));
        }
      });
      await tester.pumpAndSettle();
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 20)),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('lists own tickets and contacts read-only', (tester) async {
      server.tickets = [_ticket('3', mine: true)];
      await pump(tester, const SupportScreen());
      expect(find.text('Your tickets'), findsOneWidget);
      expect(find.text('#3 Cannot open invoice'), findsOneWidget);
      expect(find.text('support@example.invalid'), findsOneWidget);
      expect(find.text('Open a ticket'), findsOneWidget);
      // Not an administrator: no ticket actions.
      expect(find.text('Acknowledge ticket'), findsNothing);
      expect(find.text('Resolve ticket'), findsNothing);
      // Contacts are never editable here.
      expect(find.textContaining('Save contacts'), findsNothing);
    });

    testWidgets('without canSubmit there is no form', (tester) async {
      server.canSubmit = false;
      await pump(tester, const SupportScreen());
      expect(find.text('Open a ticket'), findsNothing);
      expect(find.widgetWithText(FilledButton, 'Open ticket'), findsNothing);
      expect(find.text('No support tickets.'), findsOneWidget);
    });

    testWidgets('opening a ticket saves the record first and sends its key', (
      tester,
    ) async {
      await pump(tester, const SupportScreen());
      await tester.enterText(
        find.widgetWithText(TextField, 'Subject'),
        'Need help',
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Description'),
        'Cannot sign in on the branch phone.',
      );
      await tap(tester, find.widgetWithText(FilledButton, 'Open ticket'));
      final post = server.writes.single;
      expect(post.method, 'POST');
      expect(post.data, {
        'subject': 'Need help',
        'body': 'Cannot sign in on the branch phone.',
      });
      final key = post.headers['Idempotency-Key'] as String;
      final saved = await tester.runAsync(
        () => records.find(CacheContext.of(_workspace), key),
      );
      expect(saved?.state, OperationState.confirmed.name);
      expect(find.text('Your support ticket is open.'), findsOneWidget);
      expect(find.text('#9 Need help'), findsOneWidget);
    });

    testWidgets('an empty form is refused before anything is saved', (
      tester,
    ) async {
      await pump(tester, const SupportScreen());
      await tap(tester, find.widgetWithText(FilledButton, 'Open ticket'));
      expect(server.writes, isEmpty);
      expect(find.text('Enter a subject and a description.'), findsOneWidget);
    });

    testWidgets('administrators acknowledge and resolve as the web allows', (
      tester,
    ) async {
      server.canResolve = true;
      server.tickets = [
        _ticket('3'),
        _ticket('4', mine: true),
        _ticket('5', acknowledged: '2026-12-10T03:00:00Z'),
        _ticket('6', status: 'resolved'),
      ];
      await pump(tester, const SupportScreen());
      expect(find.text('Company tickets'), findsOneWidget);
      // Acknowledge: someone else's open ticket nobody acknowledged.
      expect(find.text('Acknowledge ticket'), findsOneWidget);
      // Resolve: every open ticket.
      expect(find.text('Resolve ticket'), findsNWidgets(3));
      await tap(tester, find.text('Acknowledge ticket'));
      final patch = server.writes.single;
      expect(patch.method, 'PATCH');
      expect(patch.uri.path, endsWith('/support-tickets/3/acknowledge'));
      expect(patch.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Support ticket #3 was acknowledged.'), findsOneWidget);
      expect(find.text('Acknowledge ticket'), findsNothing);

      await tap(tester, find.text('Resolve ticket').first);
      expect(server.writes.last.uri.path, endsWith('/3/resolve'));
      expect(find.text('Support ticket #3 was resolved.'), findsOneWidget);
    });

    testWidgets('a lost answer is unknown; Try again resends the same key', (
      tester,
    ) async {
      server.canResolve = true;
      server.tickets = [_ticket('3')];
      server.answers.add(null);
      await pump(tester, const SupportScreen());
      await tap(tester, find.text('Resolve ticket'));
      expect(server.writes, hasLength(1));
      expect(find.textContaining('may or may not have been saved'), findsOne);
      // Locked until it settles: no second write starts.
      final resolve = tester.widget<OutlinedButton>(
        find.ancestor(
          of: find.text('Resolve ticket'),
          matching: find.byWidgetPredicate((w) => w is OutlinedButton),
        ),
      );
      expect(resolve.onPressed, isNull);
      final key = server.writes.single.headers['Idempotency-Key'];
      await tap(tester, find.text('Try again'));
      expect(server.writes, hasLength(2));
      expect(server.writes.last.headers['Idempotency-Key'], key);
      expect(find.text('Support ticket #3 was resolved.'), findsOneWidget);
    });

    testWidgets('a refusal shows fixed words, never the server text', (
      tester,
    ) async {
      server.canResolve = true;
      server.tickets = [_ticket('3')];
      server.answers.add(403);
      await pump(tester, const SupportScreen());
      await tap(tester, find.text('Resolve ticket'));
      expect(
        find.text(
          'Only a company administrator can do this in this workspace.',
        ),
        findsOneWidget,
      );
      expect(find.textContaining('example.invalid/x'), findsNothing);
      expect(find.text('Try again'), findsNothing);
    });

    testWidgets('older tickets page with beforeId', (tester) async {
      server.tickets = [_ticket('30', mine: true)];
      server.nextCursor = '30';
      await pump(tester, const SupportScreen());
      await tap(tester, find.text('Older tickets'));
      final last = server.requests.last;
      expect(last.method, 'GET');
      expect(last.uri.queryParameters['beforeId'], '30');
      expect(find.text('Latest tickets'), findsOneWidget);
    });

    testWidgets('service notices are acknowledged once', (tester) async {
      server.notices = [
        _notice('4'),
        _notice('5', ack: '2026-12-11T00:00:00Z'),
        _notice('6', active: false),
      ];
      await pump(tester, const ServiceNoticesScreen());
      expect(find.text('Active notices'), findsOneWidget);
      expect(find.text('Withdrawn'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Acknowledge'), findsOne);
      expect(find.textContaining('Publish'), findsNothing);
      await tap(tester, find.widgetWithText(OutlinedButton, 'Acknowledge'));
      final post = server.writes.single;
      expect(post.method, 'POST');
      expect(post.uri.path, endsWith('/service-notices/4/acknowledge'));
      expect(post.headers['Idempotency-Key'], isA<String>());
      expect(find.text('Acknowledgment recorded.'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Acknowledge'), findsNothing);
    });

    testWidgets('no service notices', (tester) async {
      await pump(tester, const ServiceNoticesScreen());
      expect(find.text('No service notices.'), findsOneWidget);
      expect(find.text('Contact support'), findsOneWidget);
    });
  });
}
