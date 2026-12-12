import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'downtime_paper_record.g.dart';

/// Why a paper record draft cannot be sent yet (checked on the phone; the
/// server checks again).
enum PaperDraftProblem {
  serial('Enter the booklet serial printed on the paper invoice.'),
  date('Pick the date printed on the paper invoice.'),
  time('Enter the printed time as HH:MM (24-hour), or leave it unknown.'),
  future('The printed date and time can’t be in the future.'),
  amount('Amounts are numbers with at most two decimals, like 1250.50.'),
  noAmount('Enter the invoice amounts.'),
  total(
    'The total must equal VATable amount plus VAT, exempt and zero-rated '
    'amounts.',
  ),
  tooLong('A field is longer than the server accepts.');

  const PaperDraftProblem(this.message);
  final String message;
}

final _serial = RegExp(r'^[A-Za-z0-9][A-Za-z0-9./-]*$');
final _money = RegExp(r'^\d{1,14}(\.\d{1,2})?$');
final _time = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$');

/// [value] in cents, exactly (P05: never a `double`). Blank is zero; null
/// when it is not an amount.
BigInt? paperCents(String value) {
  final text = value.trim();
  if (text.isEmpty) return BigInt.zero;
  if (!_money.hasMatch(text)) return null;
  final parts = text.split('.');
  final fraction = (parts.length > 1 ? parts[1] : '').padRight(2, '0');
  return BigInt.parse(parts[0]) * BigInt.from(100) + BigInt.parse(fraction);
}

String _amount(BigInt cents) {
  final whole = cents ~/ BigInt.from(100);
  final fraction = (cents % BigInt.from(100)).toString().padLeft(2, '0');
  return '$whole.$fraction';
}

/// The facts of one paper original as entered (M27, F7). The date is the
/// one printed on the paper; the time is only sent when the user entered
/// it. Nothing is ever filled in from the device clock (AC2).
class PaperRecordDraft {
  const PaperRecordDraft({
    required this.bookletSerial,
    required this.date,
    this.time = '',
    this.deviceId = '',
    this.customerName = '',
    this.customerTin = '',
    this.details = '',
    this.vatable = '',
    this.vat = '',
    this.exempt = '',
    this.zeroRated = '',
    this.total = '',
  });

  final String bookletSerial;

  /// The printed date (Manila), or null until the user picks one.
  final BusinessDate? date;

  /// `HH:MM` (Manila, 24-hour) when the paper shows a time; blank when the
  /// time is unknown, which keeps the record date-only.
  final String time;
  final String deviceId;
  final String customerName;
  final String customerTin;
  final String details;
  final String vatable;
  final String vat;
  final String exempt;
  final String zeroRated;

  /// Blank lets the server total the four amounts.
  final String total;

  bool get hasTime => time.trim().isNotEmpty;

  /// The printed instant as UTC, when a time was entered.
  DateTime? get issuedAt {
    final day = date;
    final match = _time.firstMatch(time.trim());
    if (day == null || match == null) return null;
    return DateTime.utc(
      day.year,
      day.month,
      day.day,
      int.parse(match.group(1)!),
      int.parse(match.group(2)!),
    ).subtract(const Duration(hours: 8));
  }

  BigInt? get _sum {
    var sum = BigInt.zero;
    for (final value in [vatable, vat, exempt, zeroRated]) {
      final cents = paperCents(value);
      if (cents == null) return null;
      sum += cents;
    }
    return sum;
  }

  /// What stops sending, checked against [now] (the device clock is used
  /// only to refuse a future date, never to fill one in).
  List<PaperDraftProblem> problems(DateTime now) {
    final out = <PaperDraftProblem>[];
    final serial = bookletSerial.trim();
    if (serial.isEmpty || serial.length > 40 || !_serial.hasMatch(serial)) {
      out.add(PaperDraftProblem.serial);
    }
    final day = date;
    if (day == null) {
      out.add(PaperDraftProblem.date);
    } else if (hasTime && !_time.hasMatch(time.trim())) {
      out.add(PaperDraftProblem.time);
    } else {
      final instant = issuedAt;
      final future = instant != null
          ? instant.isAfter(now.toUtc())
          : day.compareTo(BusinessDate.todayInManila(now)) > 0;
      if (future) out.add(PaperDraftProblem.future);
    }
    final sum = _sum;
    final totalCents = paperCents(total);
    if (sum == null || totalCents == null) {
      out.add(PaperDraftProblem.amount);
    } else if (sum <= BigInt.zero) {
      out.add(PaperDraftProblem.noAmount);
    } else if (total.trim().isNotEmpty && totalCents != sum) {
      out.add(PaperDraftProblem.total);
    }
    if (deviceId.trim().length > 64 ||
        customerName.trim().length > 160 ||
        customerTin.trim().length > 40 ||
        details.trim().length > 500) {
      out.add(PaperDraftProblem.tooLong);
    }
    return out;
  }

  /// The total shown in the confirmation: the entered one, or the sum.
  String? get totalLabel {
    final sum = _sum;
    if (sum == null) return null;
    return total.trim().isEmpty ? _amount(sum) : total.trim();
  }

  /// The exact body of `POST /einvoice/downtime-paper-invoices`. Exactly one
  /// of `issuedDate` (no time known: date-only) and `issuedAt` (the printed
  /// time as UTC). Blank optional fields are left out. Call only when
  /// [problems] is empty.
  Map<String, Object?> payload() {
    String? text(String value) => value.trim().isEmpty ? null : value.trim();
    final instant = issuedAt;
    return {
      'bookletSerial': bookletSerial.trim(),
      if (instant == null)
        'issuedDate': date!.toIso()
      else
        'issuedAt': '${instant.toIso8601String().substring(0, 19)}.000Z',
      if (text(deviceId) != null) 'deviceId': text(deviceId),
      if (text(customerName) != null) 'customerName': text(customerName),
      if (text(customerTin) != null) 'customerTin': text(customerTin),
      if (text(details) != null) 'details': text(details),
      if (text(vatable) != null) 'vatable': text(vatable),
      if (text(vat) != null) 'vat': text(vat),
      if (text(exempt) != null) 'exempt': text(exempt),
      if (text(zeroRated) != null) 'zeroRated': text(zeroRated),
      if (text(total) != null) 'total': text(total),
    };
  }
}

/// The server's answer: the kept record (a new one, or the same one again
/// for identical facts).
class PaperRecordResult {
  const PaperRecordResult(this.id, this.bookletSerial, this.total);

  final int id;
  final String bookletSerial;
  final String total;
}

/// The answer was not a paper record: its outcome is not confirmed.
class MalformedPaperRecord implements Exception {
  const MalformedPaperRecord();
}

PaperRecordResult parsePaperRecordResult(Object? data) {
  if (data is Map<String, dynamic> &&
      data['id'] is int &&
      data['bookletSerial'] is String &&
      data['total'] is String) {
    return PaperRecordResult(
      data['id'] as int,
      data['bookletSerial'] as String,
      data['total'] as String,
    );
  }
  throw const MalformedPaperRecord();
}

/// `einvoiceFunctional.recordDowntimePaperInvoice`, sent as the registered
/// write `downtime.paperRecord` with its `Idempotency-Key` (OFF-8).
class DowntimePaperRecordRepository {
  DowntimePaperRecordRepository(this._dio);

  final Dio _dio;

  Future<PaperRecordResult> record(
    Map<String, Object?> payload,
    String key,
  ) async {
    final response = await sendWrite(
      WriteOperation.downtimePaperRecord,
      (options) => _dio.post<Object?>(
        ApiConstants.downtimePaperInvoices,
        data: payload,
        options: options,
      ),
      key: key,
    );
    return parsePaperRecordResult(response.data);
  }
}

@riverpod
DowntimePaperRecordRepository downtimePaperRecordRepository(Ref ref) =>
    DowntimePaperRecordRepository(ref.watch(dioProvider));
