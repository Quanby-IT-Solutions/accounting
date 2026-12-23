// RON-451: the register shows what the email provider reported for the latest
// buyer email (web fad53a2a, `buyerEmailProviderLabels`).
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
  test('each provider status has the web\u2019s badge', () {
    for (final (status, label) in const [
      ('delivered', 'Email delivered'),
      ('delayed', 'Delivery delayed'),
      ('opened', 'Email opened'),
      ('bounced', 'Email bounced'),
      ('complained', 'Marked as spam'),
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

  test('"Received" still wins over a provider status', () {
    final row = _row({
      'buyerDeliveryStatus': 'sent',
      'buyerEmailProviderStatus': 'bounced',
      'buyerAccessModes': ['email'],
    });
    expect(row.emailDelivery, 'Received');
    expect(row.deliveryBadges.first, 'Received');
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
