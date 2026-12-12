// Date fields are read-only pickers (UX-025): tests set the YYYY-MM-DD value
// a pick would store, and read it back from the same controller.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

CalendarDateField? _dateField(WidgetTester tester, Finder field) {
  final owner = find.ancestor(
    of: field,
    matching: find.byType(CalendarDateField),
  );
  return owner.evaluate().isEmpty
      ? null
      : tester.widget<CalendarDateField>(owner);
}

/// Sets a date field as a pick would; `false` when [field] is not one.
Future<bool> setDate(WidgetTester tester, Finder field, String value) async {
  final date = _dateField(tester, field);
  if (date == null) return false;
  date.controller?.text = value;
  date.onChanged?.call(value);
  await tester.pump();
  return true;
}

/// The stored text of a field: a date field's `YYYY-MM-DD`, else what it shows.
String fieldValue(WidgetTester tester, Finder field) =>
    _dateField(tester, field)?.controller?.text ??
    tester.widget<TextFormField>(field).controller!.text;
