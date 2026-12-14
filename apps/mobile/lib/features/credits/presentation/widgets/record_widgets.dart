import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

// The pieces the credit, refund and collection screens share (UIUX-P5):
// a lazily built hairline group, the step track of a request, fact groups
// and the notices beside an action.

/// One row of a hairline group that is built lazily (a `ListView.builder`
/// can't hold one `GroupedListCard`): the first row draws the group's top
/// corners, the last its bottom, the others an inset hairline above them.
class GroupSlice extends StatelessWidget {
  const GroupSlice({
    super.key,
    required this.first,
    required this.last,
    required this.child,
    this.dividerIndent = 68,
  });

  final bool first;
  final bool last;
  final Widget child;

  /// Where the hairline between rows starts (past the avatar).
  final double dividerIndent;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    const corner = Radius.circular(AppRadii.card);
    return CustomPaint(
      painter: _SlicePainter(
        fill: AppSurfaces.cardFill(colors),
        line: colors.outlineVariant,
        first: first,
        last: last,
        indent: dividerIndent,
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.vertical(
          top: first ? corner : Radius.zero,
          bottom: last ? corner : Radius.zero,
        ),
        // Its own Material, so a row's ink is painted over the fill.
        child: Material(type: MaterialType.transparency, child: child),
      ),
    );
  }
}

class _SlicePainter extends CustomPainter {
  const _SlicePainter({
    required this.fill,
    required this.line,
    required this.first,
    required this.last,
    required this.indent,
  });

  final Color fill;
  final Color line;
  final bool first;
  final bool last;
  final double indent;

  @override
  void paint(Canvas canvas, Size size) {
    const radius = AppRadii.card;
    // The whole group's outline, of which this row shows its own part.
    final outline = RRect.fromRectAndRadius(
      Rect.fromLTRB(
        0.5,
        first ? 0.5 : -radius - 2,
        size.width - 0.5,
        last ? size.height - 0.5 : size.height + radius + 2,
      ),
      const Radius.circular(radius),
    );
    final stroke = Paint()
      ..color = line
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    canvas
      ..save()
      ..clipRect(Offset.zero & size)
      ..drawRRect(outline, Paint()..color = fill)
      ..drawRRect(outline, stroke);
    if (!first) {
      canvas.drawLine(
        Offset(indent.clamp(0, size.width).toDouble(), 0.5),
        Offset(size.width - 1, 0.5),
        stroke,
      );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_SlicePainter old) =>
      old.fill != fill ||
      old.line != line ||
      old.first != first ||
      old.last != last ||
      old.indent != indent;
}

/// Where a request stands: Requested, Approved, Posted, drawn only from the
/// record's own status. A rejected request ends at "Rejected". Each step is
/// an icon and a word, and the whole track reads as one sentence.
class StepTrack extends StatelessWidget {
  const StepTrack({super.key, required this.reached, this.rejected = false});

  /// How many of the three steps are done (1 to 3).
  final int reached;

  /// The request was rejected: it ends after "Requested".
  final bool rejected;

  static const _steps = ['Requested', 'Approved', 'Posted'];

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final (dangerWash, dangerInk) = BrandColors.status(
      colors,
      StatusHue.danger,
    );
    final (doneWash, doneInk) = BrandColors.status(colors, StatusHue.info);
    final names = rejected ? const ['Requested', 'Rejected'] : _steps;
    bool done(int index) => rejected ? index == 0 : index < reached;
    bool ended(int index) => rejected && index == 1;

    Widget dot(int index) {
      final (fill, ink, icon) = ended(index)
          ? (dangerWash, dangerInk, LucideIcons.ban)
          : done(index)
          ? (doneWash, doneInk, LucideIcons.check)
          : (colors.surfaceContainer, colors.onSurfaceVariant, null);
      return Container(
        width: 28,
        height: 28,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: fill, shape: BoxShape.circle),
        child: icon == null
            ? Text(
                '${index + 1}',
                textScaler: TextScaler.noScaling,
                style: theme.textTheme.labelMedium?.copyWith(
                  color: ink,
                  fontWeight: FontWeight.w600,
                ),
              )
            : Icon(icon, size: 16, color: ink),
      );
    }

    TextStyle? word(int index) => theme.textTheme.labelMedium?.copyWith(
      fontWeight: FontWeight.w600,
      color: ended(index)
          ? dangerInk
          : done(index)
          ? colors.onSurface
          : colors.onSurfaceVariant,
    );

    final sentence = rejected
        ? 'Progress: requested, then rejected.'
        : 'Progress: ${[for (final (i, name) in _steps.indexed) '${name.toLowerCase()} ${done(i) ? 'done' : 'not yet'}'].join(', ')}.';

    final Widget track;
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      // Large text: the steps wrap, each still an icon and a word.
      track = Wrap(
        spacing: AppSpacing.s16,
        runSpacing: AppSpacing.s8,
        children: [
          for (final (i, name) in names.indexed)
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                dot(i),
                const SizedBox(width: AppSpacing.s8),
                Flexible(child: Text(name, style: word(i))),
              ],
            ),
        ],
      );
    } else {
      Widget rail(bool on) => Expanded(
        child: Container(
          height: 2,
          color: on ? doneInk.withValues(alpha: 0.4) : colors.outlineVariant,
        ),
      );
      track = Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (i, name) in names.indexed)
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      if (i == 0) const Spacer() else rail(done(i) || ended(i)),
                      dot(i),
                      if (i == names.length - 1)
                        const Spacer()
                      else
                        rail(done(i + 1) || ended(i + 1)),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.s8),
                  Text(
                    name,
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: word(i),
                  ),
                ],
              ),
            ),
        ],
      );
    }
    return Semantics(
      container: true,
      label: sentence,
      excludeSemantics: true,
      child: track,
    );
  }
}

/// One fact of a [FactGroup].
class Fact {
  const Fact(this.label, this.value, {this.strong = false});

  final String label;
  final String value;
  final bool strong;
}

/// Facts in one hairline card, under an optional group label. Each row
/// reads as one node: "label, value", or "label value" with [plain] (the
/// collection screens' own row sentence).
class FactGroup extends StatelessWidget {
  const FactGroup(this.rows, {super.key, this.plain = false});

  final List<Fact> rows;
  final bool plain;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final label = Theme.of(
      context,
    ).textTheme.bodyMedium?.copyWith(color: muted);
    return GroupedListCard(
      children: [
        for (final fact in rows)
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.s16,
              vertical: AppSpacing.s12,
            ),
            child: plain
                ? Semantics(
                    container: true,
                    label: '${fact.label} ${fact.value}',
                    excludeSemantics: true,
                    child: FactRow(
                      fact.label,
                      fact.value,
                      strong: fact.strong,
                      labelStyle: label,
                    ),
                  )
                : FactRow(
                    fact.label,
                    fact.value,
                    strong: fact.strong,
                    // A status is a word and an icon, not plain text.
                    status: fact.label == 'Status',
                    labelStyle: label,
                  ),
          ),
      ],
    );
  }
}

/// Why a control beside it is off, or a short note: an icon and the words,
/// announced when it appears.
class ReasonLine extends StatelessWidget {
  const ReasonLine(this.text, {super.key, this.icon = Icons.info_outline});

  final String text;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ExcludeSemantics(
            child: Padding(
              padding: const EdgeInsets.only(top: 1),
              child: Icon(
                icon,
                size: 16,
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.s8),
          Expanded(child: Text(text, style: AppTypography.helper(theme))),
        ],
      ),
    );
  }
}

/// A refusal or a failed check: an alert icon and the words on the danger
/// wash, announced when it appears.
class ErrorLine extends StatelessWidget {
  const ErrorLine(this.text, {super.key, this.action});

  final String text;

  /// Usually a Retry text button.
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (wash, ink) = BrandColors.status(theme.colorScheme, StatusHue.danger);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s12,
          vertical: AppSpacing.s8,
        ),
        decoration: BoxDecoration(
          color: wash,
          borderRadius: AppRadii.fieldRadius,
        ),
        child: Row(
          children: [
            ExcludeSemantics(
              child: Icon(Icons.error_outline, size: 20, color: ink),
            ),
            const SizedBox(width: AppSpacing.s8),
            Expanded(
              child: Text(
                text,
                style: theme.textTheme.bodyMedium?.copyWith(color: ink),
              ),
            ),
            ?action,
          ],
        ),
      ),
    );
  }
}

/// A write whose answer was lost (P08): its own neutral state, never red.
/// The words say what is known; the screen's primary action is Try again.
class UnknownOutcomeCard extends StatelessWidget {
  const UnknownOutcomeCard(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final copy = StateView.defaults(ViewState.unconfirmed);
    return Semantics(
      container: true,
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s16),
        decoration: AppSurfaces.card(colors),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (MediaQuery.textScalerOf(context).scale(1) <= 1.5) ...[
              Container(
                width: AppSizes.avatar,
                height: AppSizes.avatar,
                decoration: BoxDecoration(
                  color: colors.surfaceContainer,
                  shape: BoxShape.circle,
                ),
                child: ExcludeSemantics(
                  child: Icon(
                    copy.icon,
                    size: 20,
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.s12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(copy.title, style: AppTypography.rowTitle(theme)),
                  const SizedBox(height: AppSpacing.s4),
                  Text(
                    message,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The primary and secondary actions of a record, side by side in the
/// bottom bar (the secondary first, outlined); stacked at large text, the
/// primary on top. Either may be absent.
class ActionPair extends StatelessWidget {
  const ActionPair({super.key, this.primary, this.other});

  final Widget? primary;
  final Widget? other;

  @override
  Widget build(BuildContext context) {
    final main = primary;
    final second = other;
    if (main == null || second == null) {
      return main ?? second ?? const SizedBox.shrink();
    }
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          main,
          const SizedBox(height: AppSpacing.s8),
          second,
        ],
      );
    }
    return Row(
      children: [
        Expanded(child: second),
        const SizedBox(width: AppSpacing.s12),
        Expanded(flex: 2, child: main),
      ],
    );
  }
}

/// The styles of a bottom-bar action: 56 dp, as wide as its share.
ButtonStyle primaryActionStyle() => FilledButton.styleFrom(
  minimumSize: const Size.fromHeight(AppSizes.control),
);

ButtonStyle outlinedActionStyle({Color? foreground}) =>
    OutlinedButton.styleFrom(
      minimumSize: const Size.fromHeight(AppSizes.control),
      foregroundColor: foreground,
    );
