// UIUX-P4 (F): the collection form is a form like any other, so the shell
// hides the navigation pill on it (P2).
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/core/navigation/shell/app_shell.dart';

void main() {
  test('the collection form hides the navigation pill, like every form '
      '(P2)', () {
    expect(hidesShellNav('/invoices/12/collect'), isTrue);
    // Reading stays in the shell.
    expect(hidesShellNav('/invoices/12/receipts'), isFalse);
    expect(hidesShellNav('/invoices/12/receipts/4'), isFalse);
    expect(hidesShellNav('/invoices/12'), isFalse);
  });
}
