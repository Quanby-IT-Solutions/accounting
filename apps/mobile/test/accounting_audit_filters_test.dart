import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';

void main() {
  test(
    'audit search keeps tax identity out of the URL and reuses filters for outputs',
    () async {
      final requests = <RequestOptions>[];
      final generation = ContextGenerationInterceptor()..writesPaused = true;
      final dio = Dio();
      addTearDown(dio.close);
      dio.interceptors.add(generation);
      dio.interceptors.add(
        InterceptorsWrapper(
          onRequest: (request, handler) {
            requests.add(request);
            final path = request.uri.path;
            final data = path.endsWith('/export')
                ? {'content': 'fixture', 'recordCount': 0}
                : path.endsWith('/record-output')
                ? {'id': 1}
                : {'rows': [], 'total': 0, 'truncated': false};
            handler.resolve(Response(requestOptions: request, data: data));
          },
        ),
      );
      final repository = AccountingAuditRepository(dio).withFilters(
        AccountingAuditFilters(
          from: BusinessDate.tryParse('2026-12-19'),
          to: BusinessDate.tryParse('2026-12-20'),
          buyer: 'Audit Buyer',
          invoiceNo: 'INV-001',
          tin: '321-456-789-000',
        ),
      );
      final filters = {
        'dateFrom': '2026-12-19',
        'dateTo': '2026-12-20',
        'buyer': 'Audit Buyer',
        'invoiceNo': 'INV-001',
        'tin': '321-456-789-000',
      };
      await repository.page(50);
      final search = requests.single;
      expect(search.method, 'POST');
      expect(search.uri.path, endsWith('/accounting-audit-entries/search'));
      expect(search.uri.query, isEmpty);
      expect(search.data, {'limit': 50, 'offset': 50, ...filters});

      generation.writesPaused = false;
      await repository.exportCsv(3);
      await repository.recordOutput(print: true, recordCount: 0, branchId: 3);
      expect(requests[1].data, {'limit': 2000, 'branchId': 3, ...filters});
      expect(requests[2].data, {
        'format': 'print',
        'recordCount': 0,
        'filters': {'limit': 500, 'branchId': 3, ...filters},
      });
    },
  );
}
