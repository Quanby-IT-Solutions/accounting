import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/page_tour/presentation/tour_target.dart';

/// One step of the page tour: its words and the [TourTarget] it points at.
typedef TourStep = ({String title, String body, String target});

/// The Setup tab.
const _setup = '/more';

/// The web's `tourSteps`, in the phone's words: what the sidebar holds there
/// is a tab or under Setup here. Only pages this person can open are part of
/// their tour.
List<TourStep> tourSteps(Access access) {
  bool shows(String id) =>
      shellDestinations.any((d) => d.id == id && d.visible(access));
  return [
    if (shows('dashboard'))
      (
        title: 'Your dashboard',
        body:
            'See what you invoiced, what was paid and what is still owed, for '
            'any period you choose.',
        target: '/dashboard',
      ),
    if (shows('invoices'))
      (
        title: 'Invoices',
        body:
            'Create, issue, print and send invoices here. Every invoice you '
            'issue stays in this list.',
        target: '/invoices',
      ),
    if (shows('credit-memos'))
      (
        title: 'Credit memos',
        body:
            'An issued invoice can’t be edited. To correct or refund one, make '
            'a credit memo for it here.',
        target: '/credit-memos',
      ),
    // RON-416: the Audit Trail tab, the web's page.
    if (shows('accounting-audit'))
      (
        title: 'Audit trail',
        body: 'See who did what, and when. Records here can’t be changed.',
        target: '/more/accounting-audit',
      ),
    if (shellDestinations.any(
      (d) => d.group == DestinationGroup.setup && d.visible(access),
    ))
      (
        title: 'Setup',
        body:
            'Change your company details, invoice design, tax codes, branches, '
            'customers and products here.',
        target: _setup,
      ),
    (
      title: 'Choose your branch',
      body:
          '“All branches” is for reports. Pick one branch here before you '
          'issue an invoice.',
      target: TourTarget.branch,
    ),
    (
      title: 'Take this tour again',
      body: 'Open the tour from Setup any time.',
      target: _setup,
    ),
  ];
}

/// Opens the tour over the whole app. [onClose] runs when the user finishes,
/// skips or goes back, not when the app takes the tour away (a sign-out).
Future<void> showWorkspaceTour(
  BuildContext context, {
  required List<TourStep> steps,
  required VoidCallback onClose,
}) => showGeneralDialog<void>(
  context: context,
  // The tour paints its own shade, with a hole in it.
  barrierColor: Colors.transparent,
  transitionDuration: AppMotion.of(context, AppMotion.durationStandard),
  transitionBuilder: (context, animation, _, child) => FadeTransition(
    opacity: animation.drive(CurveTween(curve: AppMotion.decelerate)),
    child: child,
  ),
  pageBuilder: (_, _, _) => WorkspaceTour(steps: steps, onClose: onClose),
);

/// The page tour (RON-370): one card at a time beside the part it explains,
/// which stays lit while the rest is shaded.
class WorkspaceTour extends StatefulWidget {
  const WorkspaceTour({super.key, required this.steps, required this.onClose});

  final List<TourStep> steps;
  final VoidCallback onClose;

  @override
  State<WorkspaceTour> createState() => _WorkspaceTourState();
}

class _WorkspaceTourState extends State<WorkspaceTour> {
  int _index = 0;
  Rect? _target;

  TourStep get _step => widget.steps[_index];

  /// Everything the tour lies over.
  BuildContext get _page => Navigator.of(context, rootNavigator: true).context;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Also when the window changes: the tabs may have moved to the side.
    MediaQuery.sizeOf(context);
    _target = tourTargetRect(_page, _step.target);
    _measure();
  }

  void _measure() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!mounted) return;
    // A short window scrolls its side rail. Both are there at once.
    for (final part in tourTargets(_page, _step.target)) {
      for (final policy in const [
        ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
        ScrollPositionAlignmentPolicy.keepVisibleAtStart,
      ]) {
        Scrollable.ensureVisible(part, alignmentPolicy: policy).ignore();
      }
    }
    _aim();
    // What was scrolled is in its new place only after the next frame.
    WidgetsBinding.instance.addPostFrameCallback((_) => _aim());
  });

  void _aim() {
    if (!mounted) return;
    final target = tourTargetRect(_page, _step.target);
    if (target != _target) setState(() => _target = target);
  }

  void _show(int index) {
    setState(() {
      _index = index;
      _target = tourTargetRect(_page, _step.target);
    });
    _measure();
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final target = _target?.inflate(AppSpacing.s4);
    final shade = colors.scrim.withValues(alpha: 0.6);
    return PopScope<void>(
      // Back skips the tour, like its button.
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) widget.onClose();
      },
      child: Semantics(
        scopesRoute: true,
        namesRoute: true,
        explicitChildNodes: true,
        label: 'Page tour',
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (target == null)
              ColoredBox(color: shade)
            else
              TweenAnimationBuilder<Rect?>(
                // From one part to the next; the first is simply there.
                tween: RectTween(begin: target, end: target),
                duration: AppMotion.of(context, AppMotion.durationStandard),
                curve: AppMotion.standard,
                builder: (context, rect, _) => CustomPaint(
                  painter: _Spotlight(
                    rect: rect ?? target,
                    shade: shade,
                    ring: colors.primary,
                  ),
                ),
              ),
            CustomSingleChildLayout(
              delegate: _BesideTarget(
                target: target,
                padding: MediaQuery.paddingOf(context),
                // The tabs stand at the side: the card goes next to them.
                sideways: AppWidthClass.of(context) != AppWidthClass.compact,
              ),
              child: _card(context),
            ),
          ],
        ),
      ),
    );
  }

  Widget _card(BuildContext context) {
    final theme = Theme.of(context);
    final last = _index == widget.steps.length - 1;
    const tall = Size(48, AppSizes.controlSmall);
    void close() => Navigator.of(context).pop();
    return Material(
      color: AppSurfaces.cardFill(theme.colorScheme),
      shape: AppSurfaces.cardShape(theme.colorScheme),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Flexible(
              child: SingleChildScrollView(
                // Each step starts at its first line.
                key: ValueKey(_index),
                child: Semantics(
                  container: true,
                  liveRegion: true,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${_index + 1} of ${widget.steps.length}',
                        style: AppTypography.helper(theme),
                      ),
                      const SizedBox(height: AppSpacing.s4),
                      Semantics(
                        header: true,
                        child: Text(
                          _step.title,
                          style: AppTypography.sectionTitle(theme),
                        ),
                      ),
                      const SizedBox(height: AppSpacing.s8),
                      Text(
                        _step.body,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.s16),
            Wrap(
              alignment: last ? WrapAlignment.end : WrapAlignment.spaceBetween,
              spacing: AppSpacing.s8,
              runSpacing: AppSpacing.s8,
              children: [
                if (!last)
                  TextButton(
                    style: TextButton.styleFrom(minimumSize: tall),
                    onPressed: close,
                    child: const Text('Skip tour'),
                  ),
                Wrap(
                  spacing: AppSpacing.s8,
                  runSpacing: AppSpacing.s8,
                  children: [
                    if (_index > 0)
                      OutlinedButton(
                        style: OutlinedButton.styleFrom(minimumSize: tall),
                        onPressed: () => _show(_index - 1),
                        child: const Text('Back'),
                      ),
                    FilledButton(
                      key: const ValueKey('tour-next'),
                      autofocus: true,
                      style: FilledButton.styleFrom(minimumSize: tall),
                      onPressed: last ? close : () => _show(_index + 1),
                      child: Text(last ? 'Finish' : 'Next'),
                    ),
                  ],
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// The shade over the page, with [rect] left clear inside a ring.
class _Spotlight extends CustomPainter {
  const _Spotlight({
    required this.rect,
    required this.shade,
    required this.ring,
  });

  final Rect rect;
  final Color shade;
  final Color ring;

  @override
  void paint(Canvas canvas, Size size) {
    final hole = RRect.fromRectAndRadius(
      rect,
      const Radius.circular(AppRadii.card),
    );
    canvas
      ..drawPath(
        Path()
          ..fillType = PathFillType.evenOdd
          ..addRect(Offset.zero & size)
          ..addRRect(hole),
        Paint()..color = shade,
      )
      ..drawRRect(
        hole,
        Paint()
          ..color = ring
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2,
      );
  }

  @override
  bool shouldRepaint(_Spotlight old) =>
      old.rect != rect || old.shade != shade || old.ring != ring;
}

/// Puts the card beside [target] when the tabs are at the side, else under
/// it, else over it, always inside the safe area and off the target. Without
/// a target it is centred.
class _BesideTarget extends SingleChildLayoutDelegate {
  const _BesideTarget({
    required this.target,
    required this.padding,
    required this.sideways,
  });

  final Rect? target;
  final EdgeInsets padding;
  final bool sideways;

  static const double _width = 340;
  static const double _gap = AppSpacing.s12;

  Rect _room(Size size) =>
      (padding + const EdgeInsets.all(_gap)).deflateRect(Offset.zero & size);

  bool _beside(Size size) =>
      sideways &&
      target != null &&
      target!.right + _gap + _width <= _room(size).right;

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) {
    final size = constraints.biggest;
    final room = _room(size);
    final at = target;
    final width = math.min(_width, room.width);
    final height = at == null || _beside(size)
        ? room.height
        : math.max(at.top - _gap - room.top, room.bottom - at.bottom - _gap);
    return BoxConstraints(
      minWidth: width,
      maxWidth: width,
      maxHeight: math.max(0, height),
    );
  }

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    final room = _room(size);
    double within(double value, double low, double high) =>
        value.clamp(low, math.max(low, high));
    final lastLeft = room.right - childSize.width;
    final lastTop = room.bottom - childSize.height;
    final at = target;
    if (at == null) {
      return room.center - childSize.center(Offset.zero);
    }
    if (_beside(size)) {
      return Offset(at.right + _gap, within(at.top, room.top, lastTop));
    }
    final under = at.bottom + _gap;
    return Offset(
      within(at.center.dx - childSize.width / 2, room.left, lastLeft),
      under <= lastTop
          ? under
          : within(at.top - _gap - childSize.height, room.top, lastTop),
    );
  }

  @override
  bool shouldRelayout(_BesideTarget old) =>
      old.target != target ||
      old.padding != padding ||
      old.sideways != sideways;
}
