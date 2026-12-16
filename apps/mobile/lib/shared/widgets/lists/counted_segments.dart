import 'package:flutter/material.dart';

/// The views of one list as a segmented control (RON-379), each with how
/// many rows it has when [segments] gives a count. The count drops under the
/// name when both don't fit; at large text the control scrolls sideways
/// instead of breaking a word.
class CountedSegments<T extends Object> extends StatelessWidget {
  const CountedSegments({
    super.key,
    required this.segments,
    required this.selected,
    required this.onChanged,
  });

  final List<(T value, String label, int? count)> segments;
  final T selected;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) {
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final control = SegmentedButton<T>(
      showSelectedIcon: false,
      style: const ButtonStyle(
        minimumSize: WidgetStatePropertyAll(Size(48, 48)),
        padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 8)),
      ),
      expandedInsets: large ? null : EdgeInsets.zero,
      segments: [
        for (final (value, label, count) in segments)
          ButtonSegment(
            value: value,
            label: count == null
                ? Text(label)
                : Wrap(
                    alignment: WrapAlignment.center,
                    children: [Text(label), Text(' · $count')],
                  ),
          ),
      ],
      selected: {selected},
      onSelectionChanged: (chosen) => onChanged(chosen.first),
    );
    return large
        ? SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: control,
          )
        : control;
  }
}
