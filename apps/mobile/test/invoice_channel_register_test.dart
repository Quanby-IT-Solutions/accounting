import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';

void main() {
  test(
    'register displays the saved channel without classifying earlier rows',
    () {
      final invoice = {
        'id': 15,
        'source': 'electronic',
        'status': 'posted',
        'totalAmountDue': '112.00',
        'balanceDue': '112.00',
      };

      expect(parseRegisterRow(invoice).salesChannelLabel, isNull);
      expect(
        parseRegisterRow({
          ...invoice,
          'salesChannel': 'online',
        }).salesChannelLabel,
        'Online store',
      );
      expect(
        parseRegisterRow({
          ...invoice,
          'salesChannel': 'physical',
        }).salesChannelLabel,
        'Physical store',
      );
    },
  );
}
