import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';

void main() {
  late InvoiceDraftController draft;

  setUp(() {
    draft = InvoiceDraftController(
      send: (_) async => throw StateError('No totals preview expected'),
      workspace: null,
      previews: false,
    );
  });

  tearDown(() => draft.dispose());

  Map<String, Object?> body() => draft.offlineBody('company', 1);

  test('a new draft can distinguish online and physical sales', () {
    expect(body(), isNot(contains('salesChannel')));

    draft.setSalesChannel(InvoiceSalesChannel.online);
    expect(body()['salesChannel'], 'online');
    draft.setSalesChannel(InvoiceSalesChannel.physical);
    expect(body()['salesChannel'], 'physical');
    draft.setSalesChannel(InvoiceSalesChannel.unclassified);
    expect(body(), isNot(contains('salesChannel')));
  });

  test('loads the saved classification and only writes explicit changes', () {
    draft.loadDraft(
      parseEditableDraft({
        'id': 5,
        'companyId': 'company',
        'branchId': 1,
        'lineItems': <Object?>[],
        'salesChannel': 'physical',
      }),
      BuyerPick.empty,
    );

    expect(draft.salesChannel, InvoiceSalesChannel.physical);
    expect(body(), isNot(contains('salesChannel')));

    draft.setSalesChannel(InvoiceSalesChannel.online);
    expect(body()['salesChannel'], 'online');

    draft.setSalesChannel(InvoiceSalesChannel.unclassified);
    expect(body(), containsPair('salesChannel', null));

    draft.setSalesChannel(InvoiceSalesChannel.physical);
    draft.startOver();
    expect(draft.salesChannel, InvoiceSalesChannel.unclassified);
    expect(body(), isNot(contains('salesChannel')));
  });
}
