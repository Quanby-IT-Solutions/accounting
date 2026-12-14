// DSH-2: the CSV formula check that runs before an export is shared.
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/dashboard/data/csv_safety.dart';

Uint8List _bytes(String text, {bool bom = true}) =>
    Uint8List.fromList(utf8.encode('${bom ? '\uFEFF' : ''}$text'));

void main() {
  group('formula-leading cells (= + - @)', () {
    test('unsafe at the start, after spaces, tabs and control characters', () {
      for (final cell in [
        '=SUM(A1)',
        '+1',
        '-2',
        '@cmd',
        ' =1',
        '\t=1',
        '\u0000=1',
        '\u0085+1',
        '\uFEFF@x',
        '\u00A0-1',
        '\tplain',
        '\rplain',
        '\nplain',
      ]) {
        expect(isUnsafeCsvCell(cell), isTrue, reason: jsonEncode(cell));
      }
    });

    test("the server's quote prefix and ordinary cells are safe", () {
      for (final cell in [
        "'=SUM(A1)",
        "'-2",
        "' =1",
        "'\t",
        'ACME = Co',
        '0001',
        '1234.50',
        '',
        'Juan dela Cruz',
      ]) {
        expect(isUnsafeCsvCell(cell), isFalse, reason: jsonEncode(cell));
      }
    });
  });

  group('checkCsvExport', () {
    const header = 'Invoice number,Customer,Net invoiced\r\n';

    test(
      'a server file passes and keeps embedded commas, quotes and breaks',
      () {
        final check = checkCsvExport(
          _bytes(
            '$header'
            '0001,"Acme, Inc.",100.00\r\n'
            '0002,"Say ""hi""\r\nline two",5.00\r\n'
            "0003,'=HYPERLINK(),0.00\r\n",
          ),
          3,
        );
        expect(check.safe, isTrue);
        expect(check.records[1], ['0001', 'Acme, Inc.', '100.00']);
        expect(check.records[2][1], 'Say "hi"\r\nline two');
        expect(check.records[3][1], "'=HYPERLINK()");
      },
    );

    test('an unsafe cell anywhere, header included, refuses the file', () {
      for (final row in [
        '0001,=1+1,1.00',
        '0001,"=1+1",1.00',
        '0001," @x",1.00',
        '0001,"-5",1.00',
        '0001,"\tx",1.00',
      ]) {
        expect(
          checkCsvExport(_bytes('$header$row\r\n'), 1).rejection,
          CsvRejection.unsafeCell,
          reason: row,
        );
      }
      expect(
        checkCsvExport(_bytes('=Invoice,Customer,Net\r\n'), 0).rejection,
        CsvRejection.unsafeCell,
      );
    });

    test('the row count must match exactly', () {
      final text = '${header}0001,A,1.00\r\n0002,B,2.00\r\n';
      expect(checkCsvExport(_bytes(text), 2).safe, isTrue);
      expect(checkCsvExport(_bytes(text), 1).rejection, CsvRejection.rowCount);
      expect(checkCsvExport(_bytes(text), 3).rejection, CsvRejection.rowCount);
      expect(checkCsvExport(_bytes(header), 0).safe, isTrue);
    });

    test('ragged rows, stray quotes and bare line breaks are malformed', () {
      for (final text in [
        '${header}0001,A\r\n',
        '${header}0001,A,1.00,extra\r\n',
        '${header}00"01,A,1.00\r\n',
        '$header"0001"x,A,1.00\r\n',
        '$header"0001,A,1.00\r\n',
        '${header}0001,A,1.00\n',
        '${header}0001,A,1.00\r',
        '',
      ]) {
        expect(
          checkCsvExport(_bytes(text), 1).rejection,
          CsvRejection.malformed,
          reason: jsonEncode(text),
        );
      }
    });

    test('the BOM is optional; invalid UTF-8 is refused', () {
      expect(checkCsvExport(_bytes(header, bom: false), 0).safe, isTrue);
      expect(
        checkCsvExport(
          Uint8List.fromList([0xEF, 0xBB, 0xBF, 0xC3, 0x28]),
          0,
        ).rejection,
        CsvRejection.encoding,
      );
    });

    test('a last record without CRLF still counts', () {
      expect(checkCsvExport(_bytes('${header}0001,A,1.00'), 1).safe, isTrue);
      expect(parseCsv('a,""'), [
        ['a', ''],
      ]);
    });
  });
}
