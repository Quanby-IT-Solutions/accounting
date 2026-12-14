// RON-308: the web's "Sold to / TIN / Business address" lines in the notes.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_buyer.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/customers.dart';

void main() {
  test('a typed buyer is written under the notes, blank facts left out', () {
    expect(
      invoiceNotes(
        ' Deliver Friday ',
        BuyerPick.empty.typed('Ana Cruz').withTin('123'),
      ),
      'Deliver Friday\nSold to: Ana Cruz\nTIN: 123',
    );
  });

  test('a picked customer gives its saved TIN and address, and lines already '
      'there are not repeated', () {
    final buyer = BuyerPick.empty.pick(
      Customer({'id': '7', 'name': 'Acme', 'tin': '9', 'address': 'Legazpi'}),
    );
    const notes = 'Sold to: Acme\nTIN: 9\nBusiness address: Legazpi';
    expect(invoiceNotes('', buyer), notes);
    expect(invoiceNotes(notes, buyer), notes);
  });

  test('no buyer adds nothing', () {
    expect(invoiceNotes('x', BuyerPick.empty), 'x');
  });
}
