import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/format/business_date.dart';

/// The earliest and latest dates the calendar offers.
final calendarFirstDate = DateTime(1900);
final calendarLastDate = DateTime(2100);

/// Opens the Material calendar for a `YYYY-MM-DD` [current] value and returns
/// the picked day as `YYYY-MM-DD` (zero-padded), or `null` when dismissed.
///
/// The calendar opens on [current] when it is a real date, else today, held
/// inside [firstDate]..[lastDate] (default 1900..2100).
Future<String?> pickCalendarDate(
  BuildContext context, {
  String current = '',
  String? helpText,
  DateTime? firstDate,
  DateTime? lastDate,
}) async {
  final first = firstDate ?? calendarFirstDate;
  final last = lastDate ?? calendarLastDate;
  final parsed = BusinessDate.tryParse(current.trim());
  var initial = parsed == null
      ? DateTime.now()
      : DateTime(parsed.year, parsed.month, parsed.day);
  if (initial.isBefore(first)) initial = first;
  if (initial.isAfter(last)) initial = last;
  final picked = await showDatePicker(
    context: context,
    initialDate: initial,
    firstDate: first,
    lastDate: last,
    helpText: helpText,
  );
  return picked == null ? null : BusinessDate.fromPicked(picked).toIso();
}

/// A text field for a `YYYY-MM-DD` date with a calendar button.
///
/// It stays a typeable [TextFormField] on a [TextEditingController]: typing
/// works as before and a picked date is written into the same controller, so
/// anything listening to it (dirty tracking, error clearing) sees a pick like
/// an edit. [onChanged] is also called with the picked or cleared text, since
/// a field's own `onChanged` only fires for typing.
class CalendarDateField extends StatefulWidget {
  const CalendarDateField({
    super.key,
    required this.label,
    this.fieldKey,
    this.controller,
    this.initialValue,
    this.focusNode,
    this.helperText,
    this.helperMaxLines,
    this.errorText,
    this.errorMaxLines,
    this.maxLength,
    this.inputFormatters,
    this.enabled = true,
    this.readOnly = false,
    this.clearable = false,
    this.onChanged,
    this.firstDate,
    this.lastDate,
  });

  final String label;

  /// Key of the inner [TextFormField] (for scrolling to it, or tests).
  final Key? fieldKey;

  /// The text; when `null` the field keeps its own, starting at
  /// [initialValue].
  final TextEditingController? controller;
  final String? initialValue;
  final FocusNode? focusNode;
  final String? helperText;
  final int? helperMaxLines;
  final String? errorText;
  final int? errorMaxLines;
  final int? maxLength;
  final List<TextInputFormatter>? inputFormatters;

  /// `false` disables typing and the calendar.
  final bool enabled;

  /// `true` shows the date but offers no edit (typing, calendar or clear).
  final bool readOnly;

  /// Offers a clear button while there is text (for optional dates).
  final bool clearable;
  final ValueChanged<String>? onChanged;
  final DateTime? firstDate;
  final DateTime? lastDate;

  @override
  State<CalendarDateField> createState() => _CalendarDateFieldState();
}

class _CalendarDateFieldState extends State<CalendarDateField> {
  TextEditingController? _own;

  TextEditingController get _controller =>
      widget.controller ??
      (_own ??= TextEditingController(text: widget.initialValue));

  @override
  void dispose() {
    _own?.dispose();
    super.dispose();
  }

  bool get _editable => widget.enabled && !widget.readOnly;

  Future<void> _pick() async {
    final text = await pickCalendarDate(
      context,
      current: _controller.text,
      helpText: widget.label,
      firstDate: widget.firstDate,
      lastDate: widget.lastDate,
    );
    if (text == null || !mounted) return;
    _controller.text = text;
    widget.onChanged?.call(text);
  }

  void _clear() {
    _controller.clear();
    widget.onChanged?.call('');
  }

  @override
  Widget build(BuildContext context) {
    final controller = _controller;
    return TextFormField(
      key: widget.fieldKey,
      controller: controller,
      focusNode: widget.focusNode,
      enabled: widget.enabled,
      readOnly: widget.readOnly,
      maxLength: widget.maxLength,
      inputFormatters: widget.inputFormatters,
      keyboardType: TextInputType.datetime,
      onChanged: widget.onChanged,
      decoration: InputDecoration(
        labelText: widget.label,
        helperText: widget.helperText,
        helperMaxLines: widget.helperMaxLines,
        errorText: widget.errorText,
        errorMaxLines: widget.errorMaxLines,
        counterText: widget.maxLength == null ? null : '',
        border: const OutlineInputBorder(),
        suffixIcon: ListenableBuilder(
          listenable: controller,
          builder: (context, _) => Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.clearable && _editable && controller.text.isNotEmpty)
                IconButton(
                  tooltip: 'Clear ${widget.label}',
                  icon: const Icon(Icons.clear),
                  onPressed: _clear,
                ),
              IconButton(
                tooltip: 'Pick ${widget.label}',
                icon: const Icon(Icons.calendar_month_outlined),
                onPressed: _editable ? _pick : null,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
