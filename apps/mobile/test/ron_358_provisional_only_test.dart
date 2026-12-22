/// RON-457 (reversing RON-358, owner decision 2026-12-22):
/// Mobile now supports reserving official invoice numbers from the Offline
/// invoice number pool and issuing offline invoices that sync through
/// `POST /einvoice/offline-issued-invoices`. Normal invoice create routes
/// still never carry `reservedOfficialNumber`.
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

void main() {
  test(
    'RON-457: reserved number reservation and offline-issued sync routes are wired',
    () {
      expect(
        ApiConstants.offlineNumberReservations,
        endsWith('/einvoice/offline-number-reservations'),
      );
      expect(
        ApiConstants.offlineIssuedInvoices,
        endsWith('/einvoice/offline-issued-invoices'),
      );
      expect(
        WriteOperation.values,
        containsAll([
          WriteOperation.offlineNumberReserve,
          WriteOperation.offlineIssuedInvoice,
        ]),
      );
      expect(WriteOperation.offlineNumberReserve.replaySafe, isTrue);
      expect(WriteOperation.offlineIssuedInvoice.replaySafe, isTrue);
    },
  );

  test('RON-457: normal invoice create never sends reservedOfficialNumber', () {
    final invoiceFiles = Directory('lib/features/invoices')
        .listSync(recursive: true)
        .whereType<File>()
        .where((f) => f.path.endsWith('.dart'));
    for (final file in invoiceFiles) {
      final text = file.readAsStringSync();
      expect(
        text,
        isNot(contains('reservedOfficialNumber')),
        reason:
            '${file.path} must never send reservedOfficialNumber on normal create',
      );
    }
  });
}
