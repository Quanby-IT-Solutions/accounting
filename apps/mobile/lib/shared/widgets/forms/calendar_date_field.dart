import 'package:flutter/material.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';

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

/// A field's label with an asterisk, read out as "required" (RON-399). For
/// [InputDecoration.label]; a long label is cut before its asterisk.
class RequiredLabel extends StatelessWidget {
  const RequiredLabel(this.label, {super.key});

  final String label;

  @override
  Widget build(BuildContext context) => Semantics(
    label: '$label, required',
    excludeSemantics: true,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Flexible(
          child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
        const SizedBox(width: AppSpacing.s4),
        const Text('*'),
      ],
    ),
  );
}

/// A picker field for a date (UX-025): it shows `Mar 5, 2026` and keeps
/// `YYYY-MM-DD` in its [TextEditingController], so what is sent is unchanged
/// and anything listening to it (dirty tracking, error clearing) sees a pick.
/// [onChanged] is called with the picked or cleared `YYYY-MM-DD` text. A
/// saved value that is not a real date is shown as it is.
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
    this.enabled = true,
    this.readOnly = false,
    this.clearable = true,
    this.onChanged,
    this.firstDate,
    this.lastDate,
    this.required = false,
  });

  final String label;

  /// Marks the label with an asterisk, read out as "required".
  final bool required;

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

  /// `false` disables the calendar.
  final bool enabled;

  /// `true` shows the date but offers no edit (calendar or clear).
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
  final _shown = TextEditingController();
  TextEditingController? _listened;

  TextEditingController get _controller =>
      widget.controller ??
      (_own ??= TextEditingController(text: widget.initialValue));

  void _show() {
    final value = _listened!.text;
    final text = BusinessDate.tryParse(value.trim())?.label ?? value;
    if (_shown.text != text) _shown.text = text;
  }

  void _listen() {
    final next = _controller;
    if (identical(next, _listened)) return;
    _listened?.removeListener(_show);
    _listened = next..addListener(_show);
    _show();
  }

  @override
  void initState() {
    super.initState();
    _listen();
  }

  @override
  void didUpdateWidget(CalendarDateField oldWidget) {
    super.didUpdateWidget(oldWidget);
    _listen();
  }

  @override
  void dispose() {
    _listened?.removeListener(_show);
    _shown.dispose();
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
      controller: _shown,
      focusNode: widget.focusNode,
      enabled: widget.enabled,
      readOnly: true,
      onTap: _editable ? _pick : null,
      decoration: InputDecoration(
        labelText: widget.required ? null : widget.label,
        label: widget.required ? RequiredLabel(widget.label) : null,
        helperText: widget.helperText,
        helperMaxLines: widget.helperMaxLines,
        errorText: widget.errorText,
        errorMaxLines: widget.errorMaxLines,
        // UIUX-P5: the theme's field (56 dp, radius 14); the buttons keep
        // their 48 dp targets inside it.
        constraints: const BoxConstraints(minHeight: AppSizes.control),
        suffixIcon: ListenableBuilder(
          listenable: controller,
          builder: (context, _) => Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (widget.clearable && _editable && controller.text.isNotEmpty)
                IconButton(
                  tooltip: 'Clear ${widget.label}',
                  icon: const Icon(Icons.clear, size: 20),
                  onPressed: _clear,
                ),
              IconButton(
                tooltip: 'Pick ${widget.label}',
                icon: const Icon(Icons.calendar_month_outlined),
                onPressed: _editable ? _pick : null,
              ),
              const SizedBox(width: AppSpacing.s4),
            ],
          ),
        ),
      ),
    );
  }
}
