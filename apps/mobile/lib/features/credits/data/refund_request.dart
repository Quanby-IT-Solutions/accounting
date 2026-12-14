import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'refund_request.g.dart';

/// How the tender is returned (`refundMethod`). Store credit is not a
/// refund (the server refuses it); nothing here moves money.
enum RefundMethod {
  cash('cash', 'Cash'),
  card('card', 'Card'),
  ewallet('ewallet', 'E-wallet'),
  bankTransfer('bank_transfer', 'Bank transfer'),
  check('check', 'Check');

  const RefundMethod(this.wire, this.label);
  final String wire;
  final String label;
}

/// The server's caps for a refund linked to one posted memo
/// (`invoiceCredits.refundableBalance`, AC1): decimal strings (P05).
class RefundCap {
  const RefundCap({
    required this.maximum,
    required this.creditRemaining,
    required this.refundableTender,
  });

  /// The most this refund may be: the lesser of the two below.
  final String maximum;

  /// What the memo still credits.
  final String creditRemaining;

  /// Recorded tender left to return (posted payments, CWT excluded).
  final String refundableTender;

  BigInt get maximumCents => scaledDecimal(maximum, moneyPlaces)!;
}

RefundCap parseRefundCap(Object? body) {
  if (body is! Map) throw const MalformedCreditHistory();
  String money(String key) {
    final value = body[key];
    if (value is String &&
        isDecimalString(value) &&
        scaledDecimal(value, moneyPlaces) != null) {
      return value;
    }
    throw const MalformedCreditHistory();
  }

  return RefundCap(
    maximum: money('maximum'),
    creditRemaining: money('creditRemaining'),
    refundableTender: money('refundableTender'),
  );
}

/// Whether [memo] may get a refund (AC2): posted, and no active refund is
/// linked to it yet (the server allows one per memo). A pending, approved or
/// rejected memo has none.
bool canRefund(CreditMemo memo, List<CreditRefund> refunds) =>
    memo.posted &&
    memo.status == CreditStatus.posted &&
    memo.linkedRefundRef == null &&
    !refunds.any(
      (r) =>
          r.linkedReturnRef == memo.returnNo &&
          r.status != CreditStatus.rejected,
    );

enum RefundDraftProblem {
  amount(
    'Enter a refund amount above zero and within the maximum shown '
    '(up to 2 decimal places).',
  ),
  reason('Enter a reason for the refund.'),
  nothing('Nothing can be refunded for this credit memo.');

  const RefundDraftProblem(this.message);
  final String message;
}

class RefundDraft {
  const RefundDraft({
    required this.invoiceId,
    required this.memo,
    required this.cap,
    required this.method,
    required this.amount,
    required this.reason,
  });

  final int invoiceId;
  final CreditMemo memo;
  final RefundCap cap;
  final RefundMethod method;
  final String amount;
  final String reason;

  BigInt? get amountCents => scaledDecimal(amount, moneyPlaces);

  List<RefundDraftProblem> get problems {
    if (cap.maximumCents <= BigInt.zero) {
      return const [RefundDraftProblem.nothing];
    }
    final value = amountCents;
    return [
      if (value == null || value <= BigInt.zero || value > cap.maximumCents)
        RefundDraftProblem.amount,
      if (reason.trim().isEmpty) RefundDraftProblem.reason,
    ];
  }

  /// The exact body of `invoiceCredits.requestRefund`, with [requestId] (the
  /// `operation_record` UUID). No VAT: a memo's refund doesn't reverse VAT
  /// again. Call only when [problems] is empty.
  Map<String, Object?> payload(String requestId) => {
    'requestId': requestId,
    'salesInvoiceId': invoiceId,
    'linkedReturnRef': memo.returnNo,
    'refundMethod': method.wire,
    'refundAmount': jsonNumber(amountCents!, moneyPlaces),
    'refundReason': reason.trim(),
  };
}

class RefundRequestRepository {
  RefundRequestRepository(this._dio);

  final Dio _dio;

  Future<RefundCap> cap(int invoiceId, String returnNo) async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.invoiceCredits}/refunds/refundable',
      queryParameters: {
        'salesInvoiceId': '$invoiceId',
        'linkedReturnRef': returnNo,
      },
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseRefundCap(response.data);
  }

  Future<CreditRefund> request(Map<String, Object?> payload, String key) async {
    final response = await sendWrite(
      WriteOperation.creditRefundRequest,
      (options) => _dio.post<Object?>(
        '${ApiConstants.invoiceCredits}/refunds',
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parseCreditRefund(response.data);
  }
}

@riverpod
RefundRequestRepository refundRequestRepository(Ref ref) =>
    RefundRequestRepository(ref.watch(dioProvider));
