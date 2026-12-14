import 'package:flutter/material.dart';

/// REL-2 (small screens, 200 % text, the keyboard up): a fixed header above
/// an expanding body such as a PDF. The header takes at most [share] of the
/// height the two have and scrolls inside that cap, so a tall header never
/// pushes the body, or its own last action, off the screen.
class CappedHeader extends StatelessWidget {
  const CappedHeader({
    super.key,
    required this.header,
    required this.body,
    this.share = 0.45,
  });

  final Widget header;
  final Widget body;
  final double share;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: box.maxHeight.isFinite
                ? box.maxHeight * share
                : double.infinity,
          ),
          child: SingleChildScrollView(child: header),
        ),
        Expanded(child: body),
      ],
    ),
  );
}

/// The height the device's view has above the keyboard, in logical pixels.
/// Read from the view itself: inside a `Scaffold` body, `MediaQuery` has the
/// keyboard inset removed.
double viewHeightAboveKeyboard(BuildContext context) {
  final view = MediaQueryData.fromView(View.of(context));
  return view.size.height - view.viewInsets.bottom;
}

/// Builds with [viewHeightAboveKeyboard] and builds again whenever the
/// view's metrics change (the keyboard opens or closes, the window
/// resizes). A `Scaffold` body's `MediaQuery` does not change when the
/// keyboard opens, so a widget there would otherwise keep its old height.
///
/// [child] keeps its identity (a `GlobalKey`) when [builder] wraps it
/// differently, so a focused text field in it keeps its focus, and the
/// keyboard stays open, when the wrapper changes.
class ViewHeightBuilder extends StatefulWidget {
  const ViewHeightBuilder({
    super.key,
    required this.child,
    required this.builder,
  });

  final Widget child;
  final Widget Function(BuildContext context, double available, Widget child)
  builder;

  @override
  State<ViewHeightBuilder> createState() => _ViewHeightBuilderState();
}

class _ViewHeightBuilderState extends State<ViewHeightBuilder>
    with WidgetsBindingObserver {
  final _child = GlobalKey();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeMetrics() {
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) => widget.builder(
    context,
    viewHeightAboveKeyboard(context),
    KeyedSubtree(key: _child, child: widget.child),
  );
}

/// Hides [child] while the keyboard is up, so a pinned footer keeps only its
/// primary action (UX-001). The words stay readable to a screen reader.
class HiddenWithKeyboard extends StatelessWidget {
  const HiddenWithKeyboard({super.key, required this.child, this.label});

  final Widget child;

  /// What a screen reader hears while [child] is hidden.
  final String? label;

  @override
  Widget build(BuildContext context) => ViewHeightBuilder(
    child: child,
    builder: (context, _, child) =>
        MediaQueryData.fromView(View.of(context)).viewInsets.bottom > 0
        ? Semantics(label: label, child: const SizedBox.shrink())
        : child,
  );
}
