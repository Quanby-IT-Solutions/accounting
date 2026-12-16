// The register's delivery badges: the web's `buyerDeliveryModes`.
import 'package:flutter_test/flutter_test.dart';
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
  test('an opening wins over a creation and over the send status', () {
    expect(
      _row({
        'buyerDeliveryStatus': 'sent',
        'buyerAccessModes': ['email', 'qr', 'legacy'],
        'buyerCreatedModes': ['link', 'qr'],
      }).deliveryBadges,
      [
        'Email link accessed',
        'Link created',
        'QR accessed',
        'Link / QR accessed',
      ],
    );
    expect(
      _row({
        'buyerDeliveryStatus': 'failed',
        'buyerAccessModes': ['link'],
      }).deliveryBadges,
      ['Email failed', 'Link accessed'],
    );
  });

  test('a server that sends no openings leaves only the email badge', () {
    expect(_row({'buyerDeliveryStatus': 'sent'}).deliveryBadges, [
      'Email accepted',
    ]);
    expect(_row({}).deliveryBadges, isEmpty);
  });
}
