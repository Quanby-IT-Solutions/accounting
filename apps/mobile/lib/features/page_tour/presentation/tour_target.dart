import 'package:flutter/material.dart';

/// Marks a part of the screen the page tour can point at (RON-370). It draws
/// nothing and changes nothing. Parts with the same [id] count as one.
class TourTarget extends StatelessWidget {
  const TourTarget(this.id, {super.key, required this.child});

  /// The workspace's name and Switch in the header.
  static const branch = 'branch';

  /// A tab's path, or [branch].
  final String id;
  final Widget child;

  @override
  Widget build(BuildContext context) => child;
}

/// The parts with [id] now under [root].
List<Element> tourTargets(BuildContext root, String id) {
  final found = <Element>[];
  void visit(Element element) {
    final widget = element.widget;
    if (widget is TourTarget && widget.id == id) {
      found.add(element);
    } else {
      element.visitChildren(visit);
    }
  }

  (root as Element).visitChildren(visit);
  return found;
}

/// The box around the parts with [id] in [root]'s coordinates, or `null`
/// when none is on screen.
Rect? tourTargetRect(BuildContext root, String id) {
  final area = root.findRenderObject();
  Rect? all;
  for (final element in tourTargets(root, id)) {
    final box = element.renderObject;
    if (box is! RenderBox || !box.attached || !box.hasSize) continue;
    if (box.size.isEmpty) continue;
    final rect = MatrixUtils.transformRect(
      box.getTransformTo(area),
      Offset.zero & box.size,
    );
    all = all?.expandToInclude(rect) ?? rect;
  }
  return all;
}
