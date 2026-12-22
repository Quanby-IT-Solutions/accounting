// RON-454: From / To dates and presets on the accounting audit trail, as the
// web's Audit Trail page (web f12b34ac): Manila dates, "From cannot be after
// To.", and the dates follow the list, CSV, print and PDF requests.
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';

class _Adapter implements HttpClientAdapter {
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<List<int>>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    requests.add(options);
    final body = options.method == 'GET'
        ? {'rows': <Object?>[], 'total': 0, 'truncated': false}
        : {'id': 1, 'content': 'x', 'recordCount': 0};
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

BusinessDate _d(String iso) => BusinessDate.tryParse(iso)!;

void main() {
  group('presets (Manila dates)', () {
    // 2026-12-22 is a Tuesday. 23:30 UTC on the 21st is 07:30 on the 22nd.
    final now = DateTime.utc(2026, 12, 21, 23, 30);

    AccountingAuditDateRange of(AccountingAuditDatePreset p) => p.rangeFor(now);

    test('Today is the Manila day, not the UTC day', () {
      final r = of(AccountingAuditDatePreset.today);
      expect(r.dateFrom, '2026-12-22');
      expect(r.dateTo, '2026-12-22');
    });

    test('This week starts on Monday', () {
      final r = of(AccountingAuditDatePreset.thisWeek);
      expect(r.dateFrom, '2026-12-21');
      expect(r.dateTo, '2026-12-22');
      // A Sunday belongs to the week that began six days before.
      final sunday = DateTime.utc(2026, 12, 27, 4);
      expect(
        AccountingAuditDatePreset.thisWeek.rangeFor(sunday).dateFrom,
        '2026-12-21',
      );
    });

    test('This month starts on the 1st; Last 30 days spans 30 days', () {
      expect(of(AccountingAuditDatePreset.thisMonth).dateFrom, '2026-12-01');
      final last = of(AccountingAuditDatePreset.last30Days);
      expect(last.dateFrom, '2026-11-23');
      expect(last.dateTo, '2026-12-22');
    });

    test('labels are the web\u2019s', () {
      expect(
        [for (final p in AccountingAuditDatePreset.values) p.label],
        ['Today', 'This week', 'This month', 'Last 30 days'],
      );
    });
  });

  group('range', () {
    test('From after To is the web\u2019s error and sends no dates', () {
      final r = AccountingAuditDateRange(
        from: _d('2026-12-10'),
        to: _d('2026-12-01'),
      );
      expect(r.rangeError, 'From cannot be after To.');
      expect(r.isValid, isFalse);
      expect(r.dateFrom, isNull);
      expect(r.dateTo, isNull);
    });

    test('one end alone, or the same day, is valid', () {
      expect(
        AccountingAuditDateRange(from: _d('2026-12-10')).rangeError,
        isNull,
      );
      expect(
        AccountingAuditDateRange(to: _d('2026-12-10')).dateTo,
        '2026-12-10',
      );
      expect(
        AccountingAuditDateRange(
          from: _d('2026-12-10'),
          to: _d('2026-12-10'),
        ).rangeError,
        isNull,
      );
      expect(const AccountingAuditDateRange().isEmpty, isTrue);
    });
  });

  group('requests carry the dates', () {
    late _Adapter adapter;
    late AccountingAuditRepository repository;

    setUp(() {
      adapter = _Adapter();
      repository = AccountingAuditRepository(
        Dio(BaseOptions(baseUrl: 'https://api.example.test'))
          ..httpClientAdapter = adapter,
      );
    });

    test('list, CSV and print/PDF use dateFrom and dateTo', () async {
      await repository.page(0, dateFrom: '2026-12-01', dateTo: '2026-12-22');
      expect(adapter.requests.last.queryParameters['dateFrom'], '2026-12-01');
      expect(adapter.requests.last.queryParameters['dateTo'], '2026-12-22');

      await repository
          .exportCsv(1, dateFrom: '2026-12-01', dateTo: '2026-12-22')
          .catchError((_) => (content: '', recordCount: 0));
      final csv = adapter.requests.last.data as Map;
      expect(csv['dateFrom'], '2026-12-01');
      expect(csv['dateTo'], '2026-12-22');

      await repository.recordOutput(
        print: true,
        recordCount: 3,
        branchId: 1,
        dateFrom: '2026-12-01',
        dateTo: '2026-12-22',
      );
      final out = (adapter.requests.last.data as Map)['filters'] as Map;
      expect(out['dateFrom'], '2026-12-01');
      expect(out['dateTo'], '2026-12-22');

      await repository.page(0);
      expect(
        adapter.requests.last.queryParameters.containsKey('dateFrom'),
        isFalse,
      );
    });
  });
}
