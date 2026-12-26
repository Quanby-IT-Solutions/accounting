// RON-451: provider evidence maps to the register's buyer delivery statuses.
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
  test('provider reports map to Email sent or Email failed', () {
    for (final (status, label) in const [
      ('delivered', 'Email sent'),
      ('delayed', 'Email sent'),
      ('opened', 'Email sent'),
      ('bounced', 'Email failed'),
      ('complained', 'Email sent'),
    ]) {
      final row = _row({
        'buyerDeliveryStatus': 'sent',
        'buyerEmailProviderStatus': status,
      });
      expect(row.emailDelivery, label, reason: status);
      expect(row.deliveryBadges, [label], reason: status);
    }
  });

  test('no provider status, or an unknown one, keeps "Email sent"', () {
    expect(_row({'buyerDeliveryStatus': 'sent'}).emailDelivery, 'Email sent');
    expect(
      _row({
        'buyerDeliveryStatus': 'sent',
        'buyerEmailProviderStatus': 'unheard-of',
      }).emailDelivery,
      'Email sent',
    );
  });

  test('a failed delivery and a recorded invoice view are both shown', () {
    final row = _row({
      'buyerDeliveryStatus': 'sent',
      'buyerEmailProviderStatus': 'bounced',
      'buyerAccessModes': ['email'],
    });
    expect(row.emailDelivery, 'Email failed');
    expect(row.deliveryBadges, ['Email failed', 'Invoice viewed']);
  });

  test('a provider status never overrides a pending or failed send', () {
    expect(
      _row({
        'buyerDeliveryStatus': 'failed',
        'buyerEmailProviderStatus': 'delivered',
      }).emailDelivery,
      'Email failed',
    );
    expect(
      _row({
        'buyerDeliveryStatus': 'pending',
        'buyerEmailProviderStatus': 'delivered',
      }).emailDelivery,
      'Email sending',
    );
  });
}
