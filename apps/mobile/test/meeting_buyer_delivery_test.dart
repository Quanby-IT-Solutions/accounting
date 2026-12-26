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
  test('QR and legacy openings keep their own history channels', () {
    final row = _row({
      'buyerAccessModes': ['qr', 'legacy'],
    });
    expect(row.deliveryEntries.map((entry) => (entry.mode, entry.label)), [
      (DeliveryHistoryMode.qr, 'Invoice viewed'),
      (DeliveryHistoryMode.legacy, 'Invoice viewed'),
    ]);
    final qrView = BuyerAccessEvent(
      id: 1,
      channel: 'qr',
      occurredAt: DateTime.utc(2026, 12, 20),
    );
    expect(qrView.label, 'Invoice viewed');
    expect(qrView.channelLabel, 'QR');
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
      'Email sent',
    );
    expect(
      _row({...sent, 'buyerEmailProviderStatus': 'opened'}).emailDelivery,
      'Email sent',
    );
    expect(
      _row({
        ...sent,
        'buyerEmailProviderStatus': 'opened',
        'buyerAccessModes': ['email'],
      }).deliveryBadges,
      ['Email received', 'Invoice viewed'],
    );
    expect(
      _row({...sent, 'buyerEmailProviderStatus': 'unknown'}).emailDelivery,
      'Email sent',
    );
  });
}
