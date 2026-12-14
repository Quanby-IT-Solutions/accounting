import 'package:flutter/material.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';

enum AdminFieldKind { text, multiline, choice, checks, date, dateTime }

/// One field of an admin record form, with the web's limit and pattern.
class AdminField {
  const AdminField(
    this.name,
    this.label, {
    this.kind = AdminFieldKind.text,
    this.maxLength,
    this.options = const {},
    this.optional = false,
    this.pattern,
    this.help,
    this.initial = '',
    this.visible,
    this.lastDate,
  });

  /// The key in the values handed to `submit`.
  final String name;
  final String label;
  final AdminFieldKind kind;
  final int? maxLength;

  /// Wire value to label, for [AdminFieldKind.choice] and `checks`.
  final Map<String, String> options;
  final bool optional;
  final String? pattern;
  final String? help;
  final String initial;

  /// Hidden (and not required or sent) while this answers false.
  final bool Function(Map<String, String> values)? visible;
  final DateTime? lastDate;
}

final _time = RegExp(r'^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$');

/// A Philippine-time date and `HH:MM[:SS]` as the UTC instant the server
/// takes, or null when either is missing or unreadable (P06).
String? manilaInstant(String date, String time) {
  final day = BusinessDate.tryParse(date);
  if (day == null || !_time.hasMatch(time)) return null;
  final parts = time.split(':').map(int.parse).toList();
  return DateTime.utc(
    day.year,
    day.month,
    day.day,
    parts[0],
    parts[1],
    parts.length > 2 ? parts[2] : 0,
  ).subtract(const Duration(hours: 8)).toIso8601String();
}

/// The values to send: trimmed; hidden and empty fields left out; a
/// date-and-time as its UTC instant; checks joined with commas. Null while a
/// required field is missing or a field does not fit its pattern.
Map<String, String>? adminFormValues(
  List<AdminField> fields,
  Map<String, String> raw,
) {
  final values = <String, String>{};
  for (final field in fields) {
    if (field.visible?.call(raw) == false) continue;
    var value = (raw[field.name] ?? '').trim();
    if (field.kind == AdminFieldKind.dateTime) {
      final time = (raw['${field.name}.time'] ?? '').trim();
      if (value.isNotEmpty || time.isNotEmpty) {
        final instant = manilaInstant(value, time);
        if (instant == null) return null;
        value = instant;
      }
    }
    if (value.isEmpty) {
      if (field.optional) continue;
      return null;
    }
    final pattern = field.pattern;
    if (pattern != null && !RegExp(pattern, unicode: true).hasMatch(value)) {
      return null;
    }
    values[field.name] = value;
  }
  return values;
}

/// Opens a record form; true once [submit] succeeded. [submit] answers null
/// on success, otherwise the sentence to show, and the form stays open.
Future<bool> showAdminForm(
  BuildContext context, {
  required String title,
  required String action,
  String? intro,
  required List<AdminField> fields,
  required Future<String?> Function(Map<String, String> values) submit,
}) async {
  final raw = {
    for (final field in fields)
      if (field.initial.isNotEmpty) field.name: field.initial,
  };
  final done = await showDialog<bool>(
    context: context,
    barrierDismissible: false,
    builder: (_) => AdminFormDialog(
      title: title,
      action: action,
      intro: intro,
      canSubmit: () => adminFormValues(fields, raw) != null,
      fields: (enabled, changed) => [
        for (final field in fields)
          if (field.visible?.call(raw) != false)
            Padding(
              key: ValueKey(field.name),
              padding: const EdgeInsets.only(bottom: AppSpacing.s12),
              child: _input(field, raw, enabled, changed),
            ),
      ],
      submit: () => submit(adminFormValues(fields, raw)!),
    ),
  );
  return done == true;
}

Widget _input(
  AdminField field,
  Map<String, String> raw,
  bool enabled,
  VoidCallback changed,
) {
  final label = field.optional ? '${field.label} (optional)' : field.label;
  void set(String key, String value) {
    raw[key] = value;
    changed();
  }

  final value = raw[field.name] ?? '';
  final mismatched =
      field.pattern != null &&
      value.trim().isNotEmpty &&
      !RegExp(field.pattern!, unicode: true).hasMatch(value.trim());

  switch (field.kind) {
    case AdminFieldKind.text || AdminFieldKind.multiline:
      final multiline = field.kind == AdminFieldKind.multiline;
      return TextFormField(
        initialValue: value,
        enabled: enabled,
        maxLength: field.maxLength,
        minLines: multiline ? 3 : 1,
        maxLines: multiline ? 6 : 1,
        keyboardType: multiline ? TextInputType.multiline : null,
        decoration: InputDecoration(
          labelText: label,
          helperText: field.help,
          helperMaxLines: 4,
          errorText: mismatched ? 'Check the characters used.' : null,
        ),
        onChanged: (text) => set(field.name, text),
      );
    case AdminFieldKind.choice:
      return DropdownButtonFormField<String>(
        initialValue: value.isEmpty ? null : value,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: label,
          helperText: field.help,
          helperMaxLines: 4,
        ),
        items: [
          for (final option in field.options.entries)
            DropdownMenuItem(value: option.key, child: Text(option.value)),
        ],
        onChanged: enabled ? (next) => set(field.name, next ?? '') : null,
      );
    case AdminFieldKind.checks:
      final chosen = value.split(',').where((v) => v.isNotEmpty).toSet();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label),
          for (final option in field.options.entries)
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: chosen.contains(option.key),
              title: Text(option.value),
              onChanged: enabled
                  ? (on) {
                      on == true
                          ? chosen.add(option.key)
                          : chosen.remove(option.key);
                      // In the options' order, so the same choice is the
                      // same request.
                      set(
                        field.name,
                        field.options.keys.where(chosen.contains).join(','),
                      );
                    }
                  : null,
            ),
        ],
      );
    case AdminFieldKind.date:
      return CalendarDateField(
        label: label,
        initialValue: value,
        enabled: enabled,
        lastDate: field.lastDate,
        onChanged: (next) => set(field.name, next),
      );
    case AdminFieldKind.dateTime:
      final time = raw['${field.name}.time'] ?? '';
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          CalendarDateField(
            label: label,
            initialValue: value,
            enabled: enabled,
            lastDate: field.lastDate,
            onChanged: (next) => set(field.name, next),
          ),
          const SizedBox(height: AppSpacing.s8),
          TextFormField(
            initialValue: time,
            enabled: enabled,
            keyboardType: TextInputType.datetime,
            decoration: InputDecoration(
              labelText: '${field.label} time (HH:MM)',
              helperText: 'Philippine time, 24-hour',
              errorText: time.isNotEmpty && !_time.hasMatch(time.trim())
                  ? 'Enter a time such as 14:30.'
                  : null,
            ),
            onChanged: (text) => set('${field.name}.time', text.trim()),
          ),
        ],
      );
  }
}
