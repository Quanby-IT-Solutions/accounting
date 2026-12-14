import 'dart:convert';
import 'dart:typed_data';

/// Checks the server's invoice-report CSV before it is shared (DSH-2).
///
/// The server already neutralises formula-leading cells by prefixing a `'`
/// (`invoiceReportCsv` in `@repo/contracts`). The app does not rewrite the
/// file: it checks the exact bytes and refuses to share them if any cell
/// could still run as a spreadsheet formula, or if the file is not the
/// report it asked for. Fail closed: a file that cannot be checked is never
/// written or shared.
///
/// A cell is unsafe when, after any leading whitespace, control characters
/// or byte order marks, it starts with `=`, `+`, `-` or `@`, or when it
/// starts with a tab, carriage return or line feed (the server's rule).
bool isUnsafeCsvCell(String cell) =>
    _formulaLeading.hasMatch(cell) || _breakLeading.hasMatch(cell);

final _formulaLeading = RegExp(
  r'^[\s\u0000-\u001f\u007f-\u009f\uFEFF]*[=+\-@]',
  unicode: true,
);
final _breakLeading = RegExp(r'^[\t\r\n]');

/// Why a CSV was refused.
enum CsvRejection {
  /// Not valid UTF-8.
  encoding,

  /// Not well-formed RFC 4180 (stray quote, bare line break, ragged rows).
  malformed,

  /// The number of data rows differs from what the server said.
  rowCount,

  /// A cell could run as a formula.
  unsafeCell,
}

/// The result of [checkCsvExport]: `null` rejection means it may be shared.
class CsvCheck {
  const CsvCheck._(this.rejection, this.records);

  final CsvRejection? rejection;

  /// The parsed records (header first) when the file parsed.
  final List<List<String>> records;

  bool get safe => rejection == null;
}

/// Checks [bytes]: strict UTF-8 (a leading BOM is allowed and kept in the
/// file), RFC 4180 with CRLF records, one header plus exactly [rowCount]
/// data rows of the same width, and no unsafe cell (header included).
CsvCheck checkCsvExport(Uint8List bytes, int rowCount) {
  final String text;
  try {
    text = const Utf8Decoder(allowMalformed: false).convert(bytes);
  } on FormatException {
    return const CsvCheck._(CsvRejection.encoding, []);
  }
  final records = parseCsv(
    text.startsWith('\uFEFF') ? text.substring(1) : text,
  );
  if (records == null || records.isEmpty) {
    return const CsvCheck._(CsvRejection.malformed, []);
  }
  final width = records.first.length;
  if (records.any((record) => record.length != width)) {
    return CsvCheck._(CsvRejection.malformed, records);
  }
  if (records.length != rowCount + 1) {
    return CsvCheck._(CsvRejection.rowCount, records);
  }
  for (final record in records) {
    if (record.any(isUnsafeCsvCell)) {
      return CsvCheck._(CsvRejection.unsafeCell, records);
    }
  }
  return CsvCheck._(null, records);
}

/// Parses RFC 4180 text whose records end in CRLF (the last one may omit
/// it). Quoted cells may hold commas, quotes (`""`) and line breaks. Returns
/// `null` for a stray quote, text after a closing quote, an unclosed quote,
/// or a bare CR or LF outside quotes.
List<List<String>>? parseCsv(String text) {
  final records = <List<String>>[];
  var record = <String>[];
  final cell = StringBuffer();
  var quoted = false; // inside a quoted cell
  var closed = false; // just after a quoted cell's closing quote
  var i = 0;
  void endCell() {
    record.add(cell.toString());
    cell.clear();
    closed = false;
  }

  while (i < text.length) {
    final c = text[i];
    if (quoted) {
      if (c == '"') {
        if (i + 1 < text.length && text[i + 1] == '"') {
          cell.write('"');
          i += 2;
          continue;
        }
        quoted = false;
        closed = true;
      } else {
        cell.write(c);
      }
      i++;
      continue;
    }
    if (c == ',') {
      endCell();
    } else if (c == '\r') {
      if (i + 1 >= text.length || text[i + 1] != '\n') return null;
      endCell();
      records.add(record);
      record = <String>[];
      i++;
    } else if (c == '\n') {
      return null;
    } else if (closed) {
      return null;
    } else if (c == '"') {
      if (cell.isNotEmpty) return null;
      quoted = true;
    } else {
      cell.write(c);
    }
    i++;
  }
  if (quoted) return null;
  // A last record without its CRLF.
  if (cell.isNotEmpty || closed || record.isNotEmpty) {
    endCell();
    records.add(record);
  }
  return records;
}
