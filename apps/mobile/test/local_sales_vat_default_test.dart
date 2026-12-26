import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';

const _exemptDefault = TaxOption(
  id: 'exempt',
  code: 'VATEX',
  name: 'VAT exempt',
  taxType: 'vat_exempt',
  rate: '0',
  isDefault: true,
);
const _localVat = TaxOption(
  id: 'local',
  code: 'VAT12',
  name: 'VAT on local sales',
  taxType: 'vatable',
  rate: '0.12',
);

void main() {
  test('a VAT seller starts a new item with VAT on local sales', () {
    expect(defaultTaxOption([_exemptDefault, _localVat], 'vat'), _localVat);
  });

  test('blank invoice lines receive the VAT default', () {
    final draft = InvoiceDraftController(
      form: true,
      previews: false,
      send: (_) => throw StateError('No totals request expected'),
      workspace: null,
    );
    addTearDown(draft.dispose);

    final (:allowed, :nonVatDefault, :vatDefault) = sellerTaxes([
      _exemptDefault,
      _localVat,
    ], 'vat');
    draft.setAllowedTaxes(
      allowed,
      nonVatDefault: nonVatDefault,
      vatDefault: vatDefault,
    );
    expect(draft.lines.single.taxConfigId, 'local');
    expect(draft.dirty, isFalse);

    draft.setLineTax(0, 'exempt');
    draft.addBlankLine();
    expect(draft.lines.map((line) => line.taxConfigId), ['exempt', 'local']);
  });
}
