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
  test('only a known QR opening is labeled as a QR view', () {
    expect(
      _row({
        'buyerAccessModes': ['qr', 'legacy'],
      }).deliveryBadges,
      ['Invoice viewed through QR', 'Link / QR accessed'],
    );
    expect(
      BuyerAccessEvent(
        id: 1,
        channel: 'qr',
        occurredAt: DateTime.utc(2026, 12, 20),
      ).label,
      'Invoice viewed through QR',
    );
    expect(
      _row({
        'buyerCreatedModes': ['qr'],
      }).deliveryBadges,
      ['QR created'],
    );
  });

  test('provider evidence stays distinct from an invoice link opening', () {
    const sent = {'buyerDeliveryStatus': 'sent'};
    expect(_row(sent).emailDelivery, 'Email sent');
    expect(
      _row({...sent, 'buyerEmailProviderStatus': 'delivered'}).emailDelivery,
      'Email delivered',
    );
    expect(
      _row({...sent, 'buyerEmailProviderStatus': 'opened'}).emailDelivery,
      'Email opened',
    );
    expect(
      _row({
        ...sent,
        'buyerEmailProviderStatus': 'opened',
        'buyerAccessModes': ['email'],
      }).emailDelivery,
      'Received',
    );
    expect(
      _row({...sent, 'buyerEmailProviderStatus': 'unknown'}).emailDelivery,
      'Email sent',
    );
  });
}
