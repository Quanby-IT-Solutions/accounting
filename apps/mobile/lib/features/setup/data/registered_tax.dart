import 'dart:convert';

/// SET-2: one registered-tax entry as printed on the Certificate of
/// Registration. The server keeps the list in `registeredTaxTypes` as a JSON
/// array and validates it (`company-cor-tax-details.ts`).

/// The most entries the server accepts.
const maxRegisteredTaxes = 50;

/// The columns of one entry: the server's key, the label and the longest
/// value the server accepts.
const registeredTaxColumns = <(String, String, int)>[
  ('taxType', 'Tax type', 160),
  ('formType', 'Form type', 80),
  ('filingStartDate', 'Filing start date', 10),
  ('filingFrequency', 'Filing frequency', 120),
  ('filingDueDate', 'Filing due date', 500),
];

class RegisteredTax {
  const RegisteredTax({required this.id, this.values = const {}});

  /// Unique within the list; letters, digits, `_` and `-`.
  final String id;

  /// By the server's key; a missing key is empty.
  final Map<String, String> values;

  String operator [](String key) => values[key] ?? '';

  RegisteredTax set(String key, String value) =>
      RegisteredTax(id: id, values: {...values, key: value});

  /// An added row nothing was typed in. The server drops it.
  bool get blank => values.values.every((value) => value.trim().isEmpty);

  Map<String, String> toJson() => {
    'id': id,
    for (final (key, _, _) in registeredTaxColumns) key: this[key].trim(),
  };
}

/// The saved list, from the JSON text the server answers with. Anything that
/// is not a list of objects reads as empty.
List<RegisteredTax> parseRegisteredTaxes(String saved) {
  Object? rows;
  try {
    rows = jsonDecode(saved);
  } on FormatException {
    return const [];
  }
  if (rows is! List) return const [];
  return [
    for (final row in rows)
      if (row is Map && row['id'] is String)
        RegisteredTax(
          id: row['id'] as String,
          values: {
            for (final (key, _, _) in registeredTaxColumns)
              if (row[key] is String) key: row[key] as String,
          },
        ),
  ];
}

/// What a save sends as `registeredTaxTypes`.
String encodeRegisteredTaxes(List<RegisteredTax> rows) =>
    jsonEncode([for (final row in rows) row.toJson()]);
