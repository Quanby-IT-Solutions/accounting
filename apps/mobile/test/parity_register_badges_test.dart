// The register's delivery badges: the web's `buyerDeliveryModes`.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';

RegisterRow _row(Map<String, Object?> extra) => parseRegisterRow({
  'id': 1,
  'source': 'electronic',
  'status': 'posted',
  'totalAmountDue': '100.00',
  'balanceDue': '0.00',
  ...extra,
});

void main() {
  test('a view supersedes share creation for the same history channel', () {
    final row = _row({
      'buyerDeliveryStatus': 'sent',
      'buyerAccessModes': ['email', 'qr', 'legacy'],
      'buyerCreatedModes': ['link', 'qr'],
    });
    expect(row.deliveryEntries.map((entry) => (entry.mode, entry.label)), [
      (DeliveryHistoryMode.email, 'Email received'),
      (DeliveryHistoryMode.email, 'Invoice viewed'),
      (DeliveryHistoryMode.link, 'Link created'),
      (DeliveryHistoryMode.qr, 'Invoice viewed'),
      (DeliveryHistoryMode.legacy, 'Invoice viewed'),
    ]);
    expect(
      _row({
        'buyerDeliveryStatus': 'failed',
        'buyerAccessModes': ['link'],
      }).deliveryBadges,
      ['Email failed', 'Invoice viewed'],
    );
  });

  test('a server that sends no openings leaves only the email badge', () {
    expect(_row({'buyerDeliveryStatus': 'sent'}).deliveryBadges, [
      'Email sent',
    ]);
    expect(_row({}).deliveryBadges, isEmpty);
  });
}
