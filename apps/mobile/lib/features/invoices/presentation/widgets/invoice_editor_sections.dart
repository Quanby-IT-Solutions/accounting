import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The units the web's line offers (`invoiceUnitOptions`).
const invoiceUnitOptions = [
  'unit',
  'pc',
  'pcs',
  'set',
  'hour',
  'day',
  'month',
  'service',
];

/// A text field that shows [value] and follows it when it changes from
/// outside (a picked record, a switch, a loaded draft).
class SyncedTextField extends StatefulWidget {
  const SyncedTextField({
    super.key,
    required this.value,
    required this.onChanged,
    required this.decoration,
    this.keyboardType,
    this.maxLength,
    this.readOnly = false,
    this.enabled,
    this.minLines,
    this.maxLines = 1,
    this.inputFormatters,
  });

  final bool readOnly;
  final bool? enabled;
  final int? minLines;
  final int? maxLines;
  final List<TextInputFormatter>? inputFormatters;

  final String value;
  final ValueChanged<String> onChanged;
  final InputDecoration decoration;
  final TextInputType? keyboardType;
  final int? maxLength;

  @override
  State<SyncedTextField> createState() => _SyncedTextFieldState();
}

class _SyncedTextFieldState extends State<SyncedTextField> {
  late final _controller = TextEditingController(text: widget.value);

  @override
  void didUpdateWidget(SyncedTextField old) {
    super.didUpdateWidget(old);
    if (_controller.text != widget.value) _controller.text = widget.value;
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
    controller: _controller,
    onChanged: widget.onChanged,
    keyboardType: widget.keyboardType,
    maxLength: widget.maxLength,
    readOnly: widget.readOnly,
    enabled: widget.enabled,
    minLines: widget.minLines,
    maxLines: widget.maxLines,
    inputFormatters: widget.inputFormatters,
    decoration: widget.decoration,
  );
}

/// The copy above the preview's totals.
const previewLabel =
    'Preview only. Nothing is saved. The server works out these totals.';
const previewRefusedText =
    'The server could not price this invoice. Check the marked entries.';
const previewFailedText = 'The preview could not be loaded.';

/// INV-9 AC4: shown over totals that answer earlier entries while the
/// server prices the current ones. Only the server's figures are posted.
const previewStaleText =
    'Estimate: these totals are for your earlier entries. The server is '
    'updating them, and only its figures are posted.';
