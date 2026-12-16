// INV-8: Save & Post on a saved draft, and recovery of a saved but unposted
// create (AC1-AC3), on the editor's controller.
import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/invoices/data/invoice_documents.dart';
import 'package:mobile/features/invoices/data/invoice_draft_edit.dart';
import 'package:mobile/features/invoices/data/invoice_editor.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_draft_edit_section.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_edit_entry.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/services/local_db/local_database.dart';
import 'package:mobile/services/local_db/operation_records.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

Map<String, Object?> _previewJson() => {
  'preview': true,
  'transactionDate': '2026-12-11',
  'sellerVatRegistrationType': 'vat',
  'grossAmount': '240.00',
  'discountAmount': '0.00',
  'vatableAmount': '214.29',
  'vatExemptAmount': '0.00',
  'zeroRatedAmount': '0.00',
  'outputVatAmount': '25.71',
  'netAmount': '214.29',
  'statutoryDiscountAmount': '0.00',
  'withholdingTax': '0.00',
  'amountDue': '240.00',
  'lines': <Object?>[],
};

PostedInvoice _posted(int id) => parsePostedInvoice({
  'id': id,
  'invoiceNo': 'SI-B001-000000$id',
  'status': 'posted',
  'transactionDate': '2026-12-11',
  'totalAmountDue': '240.00',
});

EditableDraft _draft() => parseEditableDraft({
  'id': 41,
  'companyId': 'c1',
  'branchId': 1,
  'customerId': null,
  'notes': 'Deliver Monday',
  'lineItems': [
    {
      'lineNo': 1,
      'productServiceId': 3,
      'description': 'Rice 5kg',
      'unit': 'piece',
      'quantity': '2',
      'unitPrice': '120.00',
    },
  ],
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

DioException _answer(int status, Object? body) => DioException(
  requestOptions: RequestOptions(path: '/invoices'),
  type: DioExceptionType.badResponse,
  response: Response(
    requestOptions: RequestOptions(path: '/invoices'),
    statusCode: status,
    data: body,
  ),
);

DioException _lost() => DioException(
  requestOptions: RequestOptions(path: '/invoices'),
  type: DioExceptionType.connectionError,
);

void main() {
  late LocalDatabase db;
  late OperationRecordStore records;
  late List<(Map<String, Object?>, String)> creates;
  late List<(int, Map<String, Object?>, String)> updates;
  late List<(int, String)> posts;
  late Future<PostedInvoice> Function() createAnswer;
  late Future<SavedDraft> Function(int) updateAnswer;
  late Future<PostedInvoice> Function(int) postAnswer;
  late InvoiceDraftController draft;

  CacheContext ctx() => CacheContext.of(_workspace());

  setUp(() {
    db = LocalDatabase(NativeDatabase.memory());
    records = OperationRecordStore(database: (_) async => db);
    creates = [];
    updates = [];
    posts = [];
    createAnswer = () async => throw const SavedUnpostedDraft(41);
    updateAnswer = (id) async => SavedDraft(id: id, status: 'draft');
    postAnswer = (id) async => _posted(id);
    draft = InvoiceDraftController(
      send: (_) async => parseInvoicePreview(_previewJson()),
      workspace: _workspace(),
      debounce: const Duration(milliseconds: 10),
      create: (body, key) {
        creates.add((body, key));
        return createAnswer();
      },
      records: () => records,
      update: (id, body, key) {
        updates.add((id, body, key));
        return updateAnswer(id);
      },
      post: (id, key) {
        posts.add((id, key));
        return postAnswer(id);
      },
    );
  });

  tearDown(() async {
    draft.dispose();
    await db.close();
  });

  Future<void> settle() =>
      Future<void>.delayed(const Duration(milliseconds: 40));

  Future<void> opened() async {
    // RON-405: a draft with no customer has no buyer name.
    draft.loadDraft(_draft(), BuyerPick.empty);
    await settle();
    expect(draft.phase, PreviewPhase.ready);
  }

  test('AC1: a create answered with a saved draft keeps that record ID in '
      'Save & Post mode; no second create is offered', () async {
    draft
      ..setBuyer(const BuyerPick(name: 'Juan dela Cruz'))
      ..addItem(_draft().lines.single.toPick().item);
    await settle();
    await draft.createAndPost();
    expect(creates, hasLength(1));
    expect(draft.recordId, 41);
    expect(draft.recovered, isTrue);
    expect(draft.submitPhase, SubmitPhase.saved);
    expect(draft.canCreateAndPost, isFalse);
    expect(draft.canSaveAndPost, isTrue);
    expect(draft.lines, hasLength(1));
    final record = await records.find(ctx(), creates.single.$2);
    expect(record!.state, 'confirmed');
    expect(record.serverRecordId, '41');
    // Save & Post posts the same record; nothing changed, so no update.
    await draft.saveAndPost();
    expect(creates, hasLength(1));
    expect(updates, isEmpty);
    expect(posts.single.$1, 41);
    expect(draft.posted?.id, 41);
  });

  test('a loaded draft opens with its entries, not dirty, in Save & Post '
      'mode', () async {
    await opened();
    expect(draft.recordId, 41);
    expect(draft.notes, 'Deliver Monday');
    expect(draft.lines.single.quantity, '2');
    expect(draft.dirty, isFalse);
    expect(draft.hasUnsavedEdits, isFalse);
    expect(draft.canSaveDraft, isFalse);
    expect(draft.canSaveAndPost, isTrue);
    expect(draft.canCreateAndPost, isFalse);
  });

  test('AC2: Save sends update for the same record ID with the stored '
      'operation; the draft stays open', () async {
    await opened();
    draft.setQuantity(0, '3');
    expect(draft.dirty, isTrue);
    await settle();
    expect(draft.canSaveDraft, isTrue);
    await draft.saveDraft();
    final (id, body, key) = updates.single;
    expect(id, 41);
    expect(body['id'], 41);
    expect((body['lineItems'] as List).single, containsPair('quantity', '3'));
    final record = await records.find(ctx(), key);
    expect(record!.kind, 'invoice.update');
    expect(record.payloadJson, jsonEncode(body));
    expect(record.state, 'confirmed');
    expect(record.serverRecordId, '41');
    expect(posts, isEmpty);
    expect(draft.submitPhase, SubmitPhase.saved);
    expect(draft.dirty, isFalse);
    expect(draft.canSaveDraft, isFalse);
  });

  test('AC3: when post fails, the record ID and entries stay, and the next '
      'Save & Post posts the same record without saving again', () async {
    await opened();
    draft.setNotes('Changed');
    await settle();
    postAnswer = (_) async => throw const InvoicePreviewRefused([
      PreviewFieldError(message: 'Setup is not finished.'),
    ]);
    await draft.saveAndPost();
    expect(updates, hasLength(1));
    expect(posts, hasLength(1));
    expect(draft.submitPhase, SubmitPhase.refused);
    expect(draft.lastWrite, WriteOperation.invoicePost);
    expect(draft.submitErrors, ['Setup is not finished.']);
    expect(draft.recordId, 41);
    expect(draft.notes, 'Changed');
    postAnswer = (id) async => _posted(id);
    await draft.saveAndPost();
    expect(updates, hasLength(1));
    expect(posts, hasLength(2));
    expect(posts.every((p) => p.$1 == 41), isTrue);
    // Each attempt is its own operation.
    expect(posts[0].$2, isNot(posts[1].$2));
    expect(draft.posted?.id, 41);
  });

  test('a refused update keeps the entries and never posts', () async {
    await opened();
    draft.setNotes('Changed');
    await settle();
    updateAnswer = (_) async => throw _answer(400, {
      'message': 'Only draft invoices can be edited directly.',
    });
    await draft.saveAndPost();
    expect(posts, isEmpty);
    expect(draft.submitPhase, SubmitPhase.refused);
    expect(draft.lastWrite, WriteOperation.invoiceUpdate);
    expect(draft.notes, 'Changed');
    expect(draft.hasUnsavedEdits, isTrue);
  });

  test(
    'AC5 on the phone: a 403 shows the refusal and keeps the record',
    () async {
      await opened();
      postAnswer = (_) async => throw _answer(403, {'message': 'Forbidden'});
      await draft.saveAndPost();
      expect(draft.submitPhase, SubmitPhase.denied);
      expect(draft.recordId, 41);
    },
  );

  test('a lost post answer is unknown; only Try again resends it, with the '
      'same key', () async {
    await opened();
    postAnswer = (_) async => throw _lost();
    await draft.saveAndPost();
    expect(draft.submitPhase, SubmitPhase.unknown);
    expect(draft.locked, isTrue);
    expect(posts, hasLength(1));
    final record = await records.find(ctx(), posts.single.$2);
    expect(record!.state, 'unknown');
    expect(record.kind, 'invoice.post');
    postAnswer = (id) async => _posted(id);
    await draft.retryWrite();
    expect(posts, hasLength(2));
    expect(posts[1].$2, posts[0].$2);
    expect(draft.posted?.id, 41);
  });

  test('a lost update answer in Save & Post: Try again resends the update '
      'with the same key, then posts', () async {
    await opened();
    draft.setNotes('Changed');
    await settle();
    final hold = Completer<SavedDraft>();
    updateAnswer = (_) => hold.future;
    final done = draft.saveAndPost();
    await Future<void>.delayed(Duration.zero);
    hold.completeError(_lost());
    await done;
    expect(draft.submitPhase, SubmitPhase.unknown);
    expect(posts, isEmpty);
    updateAnswer = (id) async => SavedDraft(id: id, status: 'draft');
    await draft.retryWrite();
    expect(updates, hasLength(2));
    expect(updates[1].$3, updates[0].$3);
    expect(posts.single.$1, 41);
    expect(draft.posted?.id, 41);
  });

  group('screens', () {
    InvoiceDetail detail(String status) => parseInvoiceDetail({
      'id': 41,
      'status': status,
      'invoiceNo': status == 'draft' ? null : 'SI-1',
      'customerId': null,
      'lineItems': <Object?>[],
      'grossAmount': '0.00',
      'discountAmount': '0.00',
      'outputVatAmount': '0.00',
      'netAmount': '0.00',
      'withholdingTax': '0.00',
      'totalAmountDue': '0.00',
      'amountPaid': '0.00',
      'balanceDue': '0.00',
    });

    testWidgets('AC4: a posted invoice offers no edit and points to credit '
        'memos (P10)', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            home: Scaffold(body: InvoiceEditEntry(invoice: detail('posted'))),
          ),
        ),
      );
      expect(find.byKey(const ValueKey('invoice-credit-memo-note')), findsOne);
      expect(find.textContaining('credit memo'), findsOne);
      expect(find.text(editDraftLabel), findsNothing);
      expect(detail('draft').source, InvoiceSource.draft);
    });

    testWidgets('the edit section offers Save & Post for the saved record, '
        'and says when a create was saved without posting', (tester) async {
      await tester.runAsync(() async {
        draft
          ..setBuyer(const BuyerPick(name: 'Juan dela Cruz'))
          ..addItem(_draft().lines.single.toPick().item);
        await settle();
        await draft.createAndPost();
      });
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ListenableBuilder(
              listenable: draft,
              builder: (_, _) =>
                  InvoiceDraftEditSection(controller: draft, canPost: true),
            ),
          ),
        ),
      );
      expect(find.text(savedDraftLabel(41)), findsOne);
      expect(find.byKey(const ValueKey('invoice-recovered')), findsOne);
      final button = tester.widget<FilledButton>(
        find.byKey(const ValueKey('invoice-save-post')),
      );
      expect(button.onPressed, isNotNull);
      final save = tester.widget<OutlinedButton>(
        find.byKey(const ValueKey('invoice-save-draft')),
      );
      expect(save.onPressed, isNull);
    });

    testWidgets('without invoice.post.write nothing can be sent', (
      tester,
    ) async {
      await tester.runAsync(opened);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: InvoiceDraftEditSection(controller: draft, canPost: false),
          ),
        ),
      );
      final button = tester.widget<FilledButton>(
        find.byKey(const ValueKey('invoice-save-post')),
      );
      expect(button.onPressed, isNull);
    });
  });
}
