import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/dashboard/data/dashboard_report.dart';
import 'package:mobile/features/delivery/data/buyer_delivery.dart';
import 'package:mobile/features/delivery/data/public_buyer_invoice.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/invoices/data/invoice_register.dart';

RegisterRow _row(Map<String, Object?> delivery) => parseRegisterRow({
  'id': 1,
  'source': 'electronic',
  'status': 'posted',
  'totalAmountDue': '100.00',
  'balanceDue': '0.00',
  ...delivery,
});

void main() {
  test('email receipt is a link click and does not imply an invoice view', () {
    expect(
      _row({
        'buyerDeliveryStatus': 'sent',
        'buyerEmailProviderStatus': 'opened',
      }).deliveryBadges,
      ['Email sent'],
    );
    expect(
      _row({
        'buyerDeliveryStatus': 'sent',
        'buyerEmailReceived': true,
      }).deliveryBadges,
      ['Email received'],
    );
  });

  test('the latest failure and an earlier view are both visible', () {
    expect(
      _row({
        'buyerDeliveryStatus': 'failed',
        'buyerEmailReceived': true,
        'buyerAccessModes': ['email'],
      }).deliveryBadges,
      ['Email failed', 'Invoice viewed'],
    );
    expect(
      _row({
        'buyerDeliveryStatus': 'sent',
        'buyerEmailReceived': true,
        'buyerEmailProviderStatus': 'bounced',
      }).deliveryBadges,
      ['Email failed'],
    );
    expect(
      _row({
        'buyerDeliveryStatus': 'pending',
        'buyerEmailReceived': true,
        'buyerAccessModes': ['email'],
      }).deliveryBadges,
      ['Email sending', 'Invoice viewed'],
    );
  });

  test('views keep the right history channel even with the same status', () {
    final row = _row({
      'buyerAccessModes': ['email', 'link', 'qr', 'legacy'],
      'buyerCreatedModes': ['link', 'qr'],
    });
    expect(row.deliveryEntries.map((entry) => (entry.mode, entry.label)), [
      (DeliveryHistoryMode.email, 'Email received'),
      (DeliveryHistoryMode.email, 'Invoice viewed'),
      (DeliveryHistoryMode.link, 'Invoice viewed'),
      (DeliveryHistoryMode.qr, 'Invoice viewed'),
      (DeliveryHistoryMode.legacy, 'Invoice viewed'),
    ]);
  });

  test('history distinguishes the email click from views in every channel', () {
    Map<String, Object?> event(int id, String status, String channel) => {
      'id': id,
      'status': status,
      'channel': channel,
      'occurredAt': '2026-12-20T00:00:00Z',
    };

    final history = parseBuyerHistory([
      event(1, 'received', 'email-link'),
      event(2, 'accessed', 'email-link'),
      event(3, 'accessed', 'link'),
      event(4, 'accessed', 'qr'),
      event(5, 'accessed', 'link-or-qr'),
    ]);
    expect(history.emails, isEmpty);
    expect(history.accesses.reversed.map((event) => event.label), [
      'Email received',
      'Invoice viewed',
      'Invoice viewed',
      'Invoice viewed',
      'Invoice viewed',
    ]);
  });

  testWidgets('delivery history shows the status and channel separately', (
    tester,
  ) async {
    final date = DateTime.utc(2026, 12, 20);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: BuyerAccessGroup(
            events: [
              BuyerAccessEvent(
                id: 1,
                channel: 'email-link',
                occurredAt: date,
                emailReceived: true,
              ),
              BuyerAccessEvent(id: 2, channel: 'qr', occurredAt: date),
              BuyerAccessEvent(id: 3, channel: 'link', occurredAt: date),
            ],
          ),
        ),
      ),
    );
    expect(find.text('Email received'), findsOneWidget);
    expect(find.text('Invoice viewed'), findsNWidgets(2));
    expect(find.text('QR'), findsOneWidget);
    expect(find.text('Link'), findsOneWidget);
  });

  testWidgets('provider failure is shown separately from the send attempt', (
    tester,
  ) async {
    final history = parseBuyerHistory([
      {
        'id': 2,
        'status': 'failed',
        'channel': 'provider',
        'errorCategory': 'transport',
        'occurredAt': '2026-12-20T00:01:00Z',
      },
      {
        'id': 1,
        'status': 'sent',
        'channel': 'smtp',
        'occurredAt': '2026-12-20T00:00:00Z',
      },
    ]);
    final attempts = attemptsOf(history.emails);
    expect(attempts.single.status, DeliveryStatus.smtpAccepted);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Column(
            children: [
              EmailAttemptList(attempts: attempts),
              EmailProviderFailureList(events: history.providerFailures),
            ],
          ),
        ),
      ),
    );
    expect(find.text('Email sent'), findsOneWidget);
    expect(find.text('Email failed'), findsOneWidget);
    expect(
      find.text(
        'The mail provider reported that the email could not be delivered.',
      ),
      findsOneWidget,
    );
  });

  test('analytics can report all-channel views and accept QR-only data', () {
    const counts = {
      'emailSent': 9,
      'emailPending': 0,
      'emailFailed': 1,
      'received': 6,
      'qrViewed': 2,
    };
    const analytics = {
      'appliedPayments': '0.00',
      'fullySettledCount': 0,
      'openBalanceCount': 0,
      'daily': <Object?>[],
      'delivery': counts,
    };
    expect(parseReportAnalytics(analytics).delivery?.invoiceViewed, isNull);
    expect(
      parseReportAnalytics({
        ...analytics,
        'delivery': {...counts, 'invoiceViewed': 5},
      }).delivery?.invoiceViewed,
      5,
    );
  });

  test('the native viewer requests metadata before the document', () async {
    final dio = Dio();
    addTearDown(dio.close);
    final requests = <RequestOptions>[];
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (request, handler) {
          requests.add(request);
          handler.resolve(
            Response(
              requestOptions: request,
              data: request.path.endsWith('/pdf')
                  ? {'filename': 'invoice-123.pdf', 'pdfBase64': 'JVBERi0='}
                  : {
                      'invoiceNo': '123',
                      'expiresAt': '2126-12-20T00:00:00Z',
                      'html': '',
                    },
            ),
          );
        },
      ),
    );
    final repository = PublicBuyerRepository(dio);
    const token = 'synthetic-buyer-link-fixture';
    expect((await repository.invoice(token)).invoiceNo, '123');
    expect((await repository.pdf(token)).fileName, 'invoice-123.pdf');
    expect(requests[0].uri.queryParameters, {'metadataOnly': 'true'});
    expect(requests[1].uri.queryParameters, isEmpty);
  });
}
