import 'dart:math' as math;

import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// A form as soft section cards over a scroll view, with an optional
/// banner at the top and a [StickyFormFooter] pinned at the bottom (spec
/// 2.7). Wrap the screen in UnsavedChangesGuard as today; this widget has
/// no state of its own.
class SectionedFormLayout extends StatelessWidget {
  const SectionedFormLayout({
    super.key,
    required this.sections,
    this.banner,
    this.footer,
    this.controller,
    this.padding = const EdgeInsets.fromLTRB(16, 16, 16, 24),
  });

  final List<Widget> sections;

  /// Usually a FormErrorBanner, in flow at the top.
  final Widget? banner;
  final Widget? footer;
  final ScrollController? controller;
  final EdgeInsetsGeometry padding;

  /// Below this body height (large text with the keyboard up) the footer
  /// scrolls with the form instead of covering it (REL-2).
  static const compactHeight = 320.0;

  @override
  Widget build(BuildContext context) {
    final top = banner;
    final bottom = footer;
    return LayoutBuilder(
      builder: (context, box) {
        final pinned = box.maxHeight >= compactHeight;
        // RON-382: centred at the content width, by padding, so the form
        // scrolls from its margins too.
        final gutter = math.max(
          0.0,
          (box.maxWidth - AppLayout.contentWidth) / 2,
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: ListView(
                controller: controller,
                padding: padding.add(
                  EdgeInsets.only(
                    left: gutter,
                    right: gutter,
                    bottom: pinned && bottom != null
                        ? 0
                        : MediaQuery.paddingOf(context).bottom,
                  ),
                ),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                children: [
                  if (top != null) ...[top, const SizedBox(height: 16)],
                  for (var i = 0; i < sections.length; i++) ...[
                    if (i > 0) const SizedBox(height: AppSpacing.s24),
                    sections[i],
                  ],
                  if (!pinned && bottom != null) ...[
                    const SizedBox(height: 16),
                    bottom,
                  ],
                ],
              ),
            ),
            if (pinned) ?bottom,
          ],
        );
      },
    );
  }
}

/// One section card of a [SectionedFormLayout]: title (16 / 700), an
/// optional one-line description, then the fields 16 dp apart.
class FormSection extends StatelessWidget {
  const FormSection({
    super.key,
    required this.title,
    required this.children,
    this.description,
  });

  final String title;
  final String? description;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final note = description;
    // Material, not a plain box: list tiles inside paint their ink on it.
    return Material(
      color: AppSurfaces.cardFill(theme.colorScheme),
      shape: AppSurfaces.cardShape(theme.colorScheme),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              header: true,
              child: Text(
                title,
                style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
              ),
            ),
            if (note != null) ...[
              const SizedBox(height: AppSpacing.s4),
              Text(note, style: AppTypography.helper(theme)),
            ],
            for (final child in children) ...[
              const SizedBox(height: AppSpacing.s16),
              child,
            ],
          ],
        ),
      ),
    );
  }
}

/// The footer pinned above the keyboard and safe area (spec 2.7): a live
/// status line ("All changes saved" / "Unsaved changes"), the primary
/// action (52 dp; null = disabled, as today's Save) and an optional
/// secondary such as Discard.
class StickyFormFooter extends StatelessWidget {
  const StickyFormFooter({
    super.key,
    required this.primaryLabel,
    required this.onPrimary,
    this.status,
    this.busy = false,
    this.secondaryLabel,
    this.onSecondary,
    this.quietSecondary = false,
  });

  final String primaryLabel;
  final VoidCallback? onPrimary;
  final String? status;
  final bool busy;
  final String? secondaryLabel;
  final VoidCallback? onSecondary;

  /// The secondary is a text button beside the status line, so the primary
  /// keeps the whole width (RON-374). The line is then read where it is, not
  /// announced when it changes. Both leave while the keyboard is up.
  final bool quietSecondary;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final line = status;
    final quiet = quietSecondary ? secondaryLabel : null;
    final secondary = quietSecondary ? null : secondaryLabel;
    return StickyActionBar(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (quiet != null)
            HiddenWithKeyboard(
              child: Padding(
                padding: const EdgeInsets.only(bottom: AppSpacing.s4),
                child: Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  spacing: AppSpacing.s8,
                  children: [
                    if (line != null)
                      Text(line, style: AppTypography.helper(theme)),
                    TextButton(
                      onPressed: busy ? null : onSecondary,
                      child: Text(quiet),
                    ),
                  ],
                ),
              ),
            )
          else if (line != null)
            HiddenWithKeyboard(
              label: line,
              child: Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Semantics(
                  liveRegion: true,
                  container: true,
                  child: Text(line, style: AppTypography.helper(theme)),
                ),
              ),
            ),
          Row(
            children: [
              if (secondary != null) ...[
                Expanded(
                  child: OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(AppSizes.control),
                    ),
                    onPressed: busy ? null : onSecondary,
                    child: Text(secondary),
                  ),
                ),
                const SizedBox(width: 12),
              ],
              Expanded(
                flex: secondary == null ? 1 : 2,
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(AppSizes.control),
                  ),
                  onPressed: busy ? null : onPrimary,
                  child: busy
                      ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            semanticsLabel: 'Saving',
                          ),
                        )
                      : Text(primaryLabel, textAlign: TextAlign.center),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// The pinned strip under a screen's scroll view that holds its primary
/// action: surface, a hairline on top, clear of the safe area. Its content
/// lines up with the page above it at [AppLayout.contentWidth] (RON-382).
class StickyActionBar extends StatelessWidget {
  const StickyActionBar({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Material(
      color: colors.surface,
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: colors.outlineVariant)),
        ),
        child: SafeArea(
          top: false,
          child: ContentWidth.bar(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}

/// A scroll view over its [actions]: pinned in a [StickyActionBar] while
/// there is room, else the last items of the list (large text, short
/// screens, REL-2). [builder] gets the items to append to the list.
class ActionFooterLayout extends StatelessWidget {
  const ActionFooterLayout({
    super.key,
    required this.actions,
    required this.builder,
  });

  /// Null or empty: no footer.
  final List<Widget> actions;
  final Widget Function(BuildContext context, List<Widget> inline) builder;

  /// The smallest screen height that keeps a pinned footer.
  static const compactHeight = 480.0;

  @override
  // The screen's height, not a LayoutBuilder or a metrics observer: both can
  // break Flutter's semantics pass while a dialog above the body closes.
  Widget build(BuildContext context) => Builder(
    builder: (context) {
      final height = MediaQuery.sizeOf(context).height;
      final pinned =
          height >= compactHeight &&
          MediaQuery.textScalerOf(context).scale(1) <= 1.5;
      final column = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: actions,
      );
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            // A pinned footer already clears the bottom inset (the floating
            // pill included), so the list above it doesn't pad for it again.
            child: MediaQuery.removePadding(
              context: context,
              removeBottom: pinned && actions.isNotEmpty,
              // Its own semantics node: without it Flutter's semantics pass
              // can fail while the screen above pops.
              child: Semantics(
                container: true,
                child: Builder(
                  builder: (context) => builder(context, [
                    if (!pinned && actions.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      column,
                    ],
                  ]),
                ),
              ),
            ),
          ),
          if (pinned && actions.isNotEmpty) StickyActionBar(child: column),
        ],
      );
    },
  );
}
