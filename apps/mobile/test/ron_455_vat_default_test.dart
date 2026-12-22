import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_tax.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';

// RON-455: a VAT seller's untaxed line starts as the company's default VAT
// code, else 12% VAT (web f12b34ac); non-VAT sellers keep their own rule.

const _vat12 = TaxOption(
  id: '1',
  code: 'VAT12',
  name: 'VAT 12%',
  taxType: 'vatable',
  rate: '12.00',
);
const _vatDefault = TaxOption(
  id: '2',
  code: 'VATX',
  name: 'VAT default',
  taxType: 'vatable',
  rate: '12.00',
  isDefault: true,
);
const _zero = TaxOption(
  id: '3',
  code: 'ZR',
  name: 'Zero rated',
  taxType: 'zero_rated',
  rate: '0.00',
);
const _vatZeroRate = TaxOption(
  id: '4',
  code: 'V0',
  name: 'VAT 0',
  taxType: 'vatable',
  rate: '0.00',
);

CatalogItem _rice() => CatalogItem({
  'id': '1',
  'name': 'Rice 5kg',
  'unit': 'piece',
  'unitPrice': '120.00',
  'status': 'Active',
});

Workspace _workspace() => Workspace(
  userId: 'u1',
  companyId: 'c1',
  companyName: 'North',
  branchId: 1,
  branchName: 'Head Office',
  canSwitchCompany: true,
  canSwitchBranch: false,
);

InvoiceDraftController _controller() => InvoiceDraftController(
  send: (_) async => throw StateError('no preview'),
  workspace: _workspace(),
  debounce: const Duration(milliseconds: 5),
);

void main() {
  test('defaultVatTaxId prefers the default code, then a positive 12% one', () {
    expect(defaultVatTaxId([_zero, _vat12, _vatDefault]), '2');
    expect(defaultVatTaxId([_zero, _vatZeroRate, _vat12]), '1');
    expect(defaultVatTaxId([_zero, _vatZeroRate]), isNull);
  });

  test('a VAT seller gets the default VAT code; non-VAT gets none of it', () {
    final vat = sellerTaxes([_vat12, _vatDefault, _zero], 'vat');
    expect(vat.vatDefault, '2');
    final nonVat = sellerTaxes([_vat12, _zero], 'non_vat');
    expect(nonVat.vatDefault, isNull);
  });

  test('untaxed lines take the VAT default; a chosen tax is kept', () {
    final draft = _controller();
    addTearDown(draft.dispose);
    draft.addItem(_rice());
    draft.addItem(_rice());
    draft.setLineTax(1, '3');
    // Lines exist before the taxes are known (online and offline forms).
    draft.setAllowedTaxes({'1', '2', '3'}, vatDefault: '2');
    expect(draft.lines[0].taxConfigId, '2');
    expect(draft.lines[1].taxConfigId, '3');
    // A line added later starts with it too.
    draft.addItem(_rice());
    expect(draft.lines[2].taxConfigId, '2');
    // A new default never overwrites what is already set.
    draft.setAllowedTaxes({'1', '2', '3'}, vatDefault: '1');
    expect(draft.lines[0].taxConfigId, '2');
    expect(draft.lines[1].taxConfigId, '3');
  });
}
