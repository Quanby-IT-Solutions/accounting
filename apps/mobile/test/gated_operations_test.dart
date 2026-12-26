// REL-1 (guide §8, P15): no route or action in the app reaches a gated
// operation, though a contract method exists for each.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/navigation/app_router.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/auth/data/models/session_model.dart';
import 'package:mobile/features/credits/data/credit_request.dart';

import 'gated_operations.dart';

class _SignedOut implements AuthRepository {
  @override
  Future<SessionModel?> getSession() async => null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Every full path in the app's route table.
List<String> _paths(List<RouteBase> routes, [String parent = '']) {
  final out = <String>[];
  for (final route in routes) {
    var base = parent;
    if (route is GoRoute) {
      base = route.path.startsWith('/')
          ? route.path
          : '${parent == '/' ? '' : parent}/${route.path}';
      out.add(base);
    }
    out.addAll(_paths(route.routes, base));
  }
  return out;
}

/// The app's Dart sources (generated files included), path → text.
Map<String, String> _sources() => {
  for (final file in Directory('lib').listSync(recursive: true))
    if (file is File && file.path.endsWith('.dart'))
      file.path: file.readAsStringSync(),
};

/// The source without `//` comments, so a doc comment that names a gated
/// operation (to say it is not called) is not counted as a call.
String _code(String source) => source
    .split('\n')
    .map((line) {
      final at = line.indexOf('//');
      return at < 0 ? line : line.substring(0, at);
    })
    .join('\n');

void main() {
  group('the gated list is real', () {
    final contract =
        (jsonDecode(
                  File(
                    '../../packages/contracts/mobile/orpc-contract.json',
                  ).readAsStringSync(),
                )
                as Map<String, dynamic>)['procedures']
            as Map<String, dynamic>;

    test('every gated operation exists in the pinned contract with its '
        'method and path', () {
      for (final operation in gatedOperations) {
        final procedure =
            contract[operation.procedure] as Map<String, dynamic>?;
        expect(procedure, isNotNull, reason: operation.procedure);
        expect(procedure!['method'], operation.method);
        expect(procedure['path'], '/v1${operation.path}');
      }
    });

    test('a request matches its gated operation by method and path only', () {
      expect(
        gatedOperationFor(
          'POST',
          '/api/v1/bir-eis/submissions/abc/retry',
        )?.procedure,
        'birEis.retry',
      );
      expect(
        gatedOperationFor('GET', '/api/v1/bir-eis/submissions')?.procedure,
        'birEis.list',
      );
      expect(
        gatedOperationFor('POST', '/api/v1/einvoice/offline-blocks')?.procedure,
        'einvoiceFunctional.reserveOfflineBlock',
      );
      // Reading the historical blocks is allowed (OFF-6).
      expect(
        gatedOperationFor('GET', '/api/v1/einvoice/offline-blocks'),
        isNull,
      );
      expect(
        gatedOperationFor('GET', '/api/v1/einvoice/downtime-invoices'),
        isNull,
      );
    });
  });

  group('AC1: no route or action calls a gated operation', () {
    final sources = _sources();

    test('no source file names a gated-only path', () {
      final hits = <String>[];
      for (final MapEntry(key: path, value: text) in sources.entries) {
        final code = _code(text);
        for (final fragment in gatedPathFragments) {
          if (code.contains(fragment)) hits.add('$path: $fragment');
        }
      }
      expect(hits, isEmpty);
    });

    test(
      'nothing writes to the offline number blocks (reservation, REL-1)',
      () {
        final write = RegExp(
          r'\.(post|put|patch|delete)\s*<[^;]*?(offline-blocks|offlineBlocks)',
          dotAll: true,
        );
        final hits = [
          for (final MapEntry(key: path, value: text) in sources.entries)
            if (write.hasMatch(_code(text))) path,
        ];
        expect(hits, isEmpty);
        expect(
          sources.values.any((t) => _code(t).contains('reserveOfflineBlock')),
          isFalse,
        );
      },
    );

    test('the route table and the destinations name no gated feature', () {
      final c = ProviderContainer(
        overrides: [authRepositoryProvider.overrideWithValue(_SignedOut())],
      );
      addTearDown(c.dispose);
      final paths = _paths(c.read(appRouterProvider).configuration.routes);
      // The table is the real one, with its deep screens.
      expect(paths, contains('/more/downtime-report/record'));
      expect(paths, contains('/more/reconciliation/notices/:notice'));
      expect(paths.length, greaterThan(40));
      expect(paths.where(gatedRouteWords.hasMatch), isEmpty);
      expect(
        shellDestinations.where(
          (d) =>
              gatedRouteWords.hasMatch(d.id) ||
              gatedRouteWords.hasMatch(d.path) ||
              gatedRouteWords.hasMatch(d.label),
        ),
        isEmpty,
      );
    });

    test('no visible text offers a gated action', () {
      final offer = RegExp(
        r"""['"][^'"\n]*(Submit to BIR|BIR submission|Export JSON|"""
        // RON-456 opened number reservations; old block reservation stays.
        r"""Reserve block|CWT correction|"""
        r"""Subscription|Second approver|Stock movement|Record payment|"""
        r"""Record collection)[^'"\n]*['"]""",
        caseSensitive: false,
      );
      final hits = [
        for (final MapEntry(key: path, value: text) in sources.entries)
          // The web's own words (the Resource Guide names "subscriptions"
          // as something to invoice): informational, not an offered action
          // (owner, 2026-12-26).
          if (!path.endsWith('marketing_content.g.dart'))
            for (final match in offer.allMatches(_code(text)))
              '$path: ${match.group(0)}',
      ];
      expect(hits, isEmpty);
    });

    test('credit memos offer only quantity returns and price reductions '
        '(no CWT-only memo, item 2)', () {
      expect(CreditKind.values.map((k) => k.wire), [
        'quantity_return',
        'price_reduction',
      ]);
    });
  });
}
