import 'package:flutter/material.dart';
import 'package:mobile/shared/widgets/layout/capped_header.dart';
import 'package:mobile/shared/widgets/lists/list_filter_bar.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/features/workspace/presentation/widgets/workspace_banner.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/shared/widgets/display/connection_indicator.dart';
import 'package:mobile/shared/widgets/theme_mode_toggle.dart';
import 'package:mobile/features/page_tour/presentation/tour_target.dart';

/// The tab roots, where the header shows the workspace pill and the page
/// shows one large [AppScreenTitle] (spec 2.2, C3).
const tabRootPaths = {
  '/dashboard',
  '/invoices',
  '/credit-memos',
  '/more/accounting-audit', // RON-416
  '/more',
};

bool isTabRoot(String location) => tabRootPaths.contains(location);

/// The large in-body title of a tab root, as (plain, emphasised) parts:
/// the pilot's "Invoice **dashboard**". Null off a tab root.
({String lead, String emphasis})? tabRootTitle(String location) =>
    switch (location) {
      '/dashboard' => (lead: 'Invoice ', emphasis: 'dashboard'),
      '/invoices' => (lead: '', emphasis: 'Invoices'),
      '/credit-memos' => (lead: '', emphasis: 'Credit Memos'),
      '/more/accounting-audit' => (lead: '', emphasis: 'Audit Trail'),
      '/more' => (lead: '', emphasis: 'Setup'),
      _ => null,
    };

/// The shell's top bar (spec 2.2), always a real [AppBar].
///
/// Tab roots: the workspace pill (with Switch when switching is allowed)
/// and the theme toggle. Sub-screens: ← (when [showBack]) and one title.
class AppCompactHeader extends StatelessWidget implements PreferredSizeWidget {
  const AppCompactHeader({
    super.key,
    required this.tabRoot,
    required this.title,
    required this.showBack,
    required this.refreshing,
    this.toolbarHeight = kToolbarHeight,
  }) : leading = null,
       leadingWidth = null,
       actions = const [],
       implyLeading = false,
       isSub = false;

  /// The bar of a screen that owns its header: ← and one title, with the
  /// same top gap as the shell's (UX-006). [leading] replaces the implied ←.
  const AppCompactHeader.sub({
    super.key,
    required this.title,
    this.leading,
    this.leadingWidth,
    this.actions = const [],
    this.implyLeading = true,
  }) : tabRoot = false,
       showBack = false,
       refreshing = false,
       toolbarHeight = kToolbarHeight,
       isSub = true;

  final Widget? leading;

  /// For a [leading] wider than an icon (a logo).
  final double? leadingWidth;
  final List<Widget> actions;
  final bool implyLeading;

  /// A screen's own bar, with no refreshing line under it.
  final bool isSub;
  final bool tabRoot;
  final String title;
  final bool showBack;
  final bool refreshing;
  final double toolbarHeight;

  /// The breathing room between the status bar and the bar's content.
  static const double topGap = 12;

  /// The bar grows with large text so the two-line pill never clips.
  static double toolbarHeightFor(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    final lines = scaler.scale(14) * 1.43 + scaler.scale(12) * 1.34 + 12;
    return lines > kToolbarHeight ? lines : kToolbarHeight;
  }

  @override
  Size get preferredSize =>
      Size.fromHeight(topGap + toolbarHeight + (isSub ? 0 : 4));

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    final bar = AppBar(
      toolbarHeight: toolbarHeight,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      backgroundColor: theme.colorScheme.surface,
      automaticallyImplyLeading: implyLeading,
      titleSpacing: tabRoot ? AppSpacing.s16 : null,
      leading: showBack
          ? BackButton(
              onPressed: () => GoRouter.of(context).routerDelegate.popRoute(),
            )
          : leading,
      leadingWidth: leadingWidth,
      title: tabRoot
          ? const TourTarget(TourTarget.branch, child: WorkspacePill())
          : _BarTitle(title),
      // Online or offline, then light or dark.
      actions: tabRoot
          ? const [
              ConnectionIndicator(),
              ThemeModeIconButton(),
              SizedBox(width: AppSpacing.s8),
            ]
          : actions,
      bottom: isSub
          ? null
          : PreferredSize(
              preferredSize: const Size.fromHeight(4),
              child: RefreshingIndicator(active: refreshing),
            ),
    );
    // The AppBar insets its content by the top padding and paints behind
    // it, so adding the gap there keeps one surface up to the screen edge.
    return MediaQuery(
      data: media.copyWith(
        padding: media.padding.copyWith(top: media.padding.top + topGap),
      ),
      child: bar,
    );
  }
}

/// The workspace pill in the tab-root header: store (or reporting) icon in
/// a white circle, company and "branch · name", and Switch + chevron when
/// [switchChoices] allows it. Same semantics as [WorkspaceBanner].
class WorkspacePill extends ConsumerWidget {
  const WorkspacePill({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final workspace = ref.watch(currentWorkspaceProvider);
    if (workspace == null) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final reporting = workspace.branchId == null;
    final foreground = colors.onSurface;
    final canSwitch = switchChoices(ref, workspace).any;
    final (avatarFill, avatarInk) = BrandColors.avatar(colors);
    // UIUX-P5: the company is the header (Xero, Mercury, Shopify): its
    // avatar, its name and the branch, with no slab behind them.
    return Row(
      children: [
        Container(
          width: AppSizes.avatar,
          height: AppSizes.avatar,
          decoration: BoxDecoration(
            color: reporting ? colors.surfaceContainerHigh : avatarFill,
            shape: BoxShape.circle,
          ),
          child: Icon(
            reporting ? LucideIcons.chartBar : LucideIcons.store,
            size: 20,
            color: reporting ? colors.onSurfaceVariant : avatarInk,
          ),
        ),
        const SizedBox(width: AppSpacing.s12),
        Expanded(
          child: Semantics(
            container: true,
            label:
                'Workspace: ${workspace.companyName}, '
                '${workspace.branchBannerLabel}',
            excludeSemantics: true,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  workspace.companyName,
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: foreground,
                  ),
                  overflow: TextOverflow.ellipsis,
                  maxLines: 1,
                ),
                Text(
                  workspace.branchBannerLabel,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                  overflow: TextOverflow.ellipsis,
                  maxLines: 1,
                ),
              ],
            ),
          ),
        ),
        if (canSwitch)
          TextButton(
            onPressed: () => openWorkspaceSwitcher(context, ref),
            style: TextButton.styleFrom(
              foregroundColor: foreground,
              backgroundColor: colors.surfaceContainer,
              minimumSize: const Size(48, 48),
              tapTargetSize: MaterialTapTargetSize.padded,
              padding: const EdgeInsets.symmetric(horizontal: 14),
            ),
            child: const Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Spoken as "Switch workspace, button".
                Text('Switch', semanticsLabel: 'Switch workspace'),
                SizedBox(width: 2),
                ExcludeSemantics(
                  child: Icon(LucideIcons.chevronDown, size: 16),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// A sub-screen's title in the bar: one line. A title a little too long
/// for the bar (an invoice number) is scaled down to stay whole
/// (UIUX-P5); only one that would get too small is cut with an ellipsis.
class _BarTitle extends StatelessWidget {
  const _BarTitle(this.title);

  final String title;

  /// The smallest the title is drawn before it is cut instead.
  static const double _minScale = 0.72;

  @override
  Widget build(BuildContext context) {
    final style = AppTypography.subScreenTitle(Theme.of(context));
    final text = Text(
      title,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: style,
    );
    return LayoutBuilder(
      builder: (context, box) {
        if (!box.maxWidth.isFinite) return text;
        final painter = TextPainter(
          text: TextSpan(text: title, style: style),
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
          maxLines: 1,
        )..layout();
        final width = painter.width;
        painter.dispose();
        if (width <= box.maxWidth || width * _minScale > box.maxWidth) {
          return text;
        }
        return FittedBox(
          fit: BoxFit.scaleDown,
          alignment: AlignmentDirectional.centerStart,
          child: Text(title, maxLines: 1, softWrap: false, style: style),
        );
      },
    );
  }
}

/// A tab root's one large title (spec 2.2, 1.4): optional kicker, then
/// the title (28 px, [emphasis] bold), an optional trailing action;
/// announced as a header. 16 dp margins.
class AppScreenTitle extends StatelessWidget {
  const AppScreenTitle({
    super.key,
    this.lead = '',
    required this.emphasis,
    this.kicker,
    this.trailing,
    this.dateline,
  });

  /// A sentence-case line above the title (the Dashboard's date).
  final String? dateline;

  /// The plain part before the emphasised word ("Invoice ").
  final String lead;
  final String emphasis;
  final String? kicker;
  final Widget? trailing;

  String get text => '$lead$emphasis';

  /// REL-4: with little height above the keyboard (large text, a short
  /// phone), the title stays but is compact (one line, the sub-screen
  /// style, no kicker or date line), so the page below keeps its room.
  @override
  Widget build(BuildContext context) => ViewHeightBuilder(
    child: const SizedBox.shrink(),
    builder: (context, available, _) =>
        _title(context, compact: available < ListFilterBar.compactHeight),
  );

  Widget _title(BuildContext context, {required bool compact}) {
    final theme = Theme.of(context);
    final style = compact
        ? AppTypography.subScreenTitle(theme)
        : AppTypography.screenTitle(theme);
    final top = compact ? null : kicker;
    final line = compact ? null : dateline;
    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.s16,
        compact ? AppSpacing.s4 : AppSpacing.s12,
        AppSpacing.s16,
        compact ? AppSpacing.s4 : AppSpacing.s8,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: Semantics(
              header: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (top != null)
                    Text(
                      top.toUpperCase(),
                      semanticsLabel: top,
                      style: AppTypography.kicker(theme),
                    ),
                  if (line != null)
                    Text(
                      line,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                  Text.rich(
                    TextSpan(
                      children: [
                        if (lead.isNotEmpty) TextSpan(text: lead),
                        TextSpan(
                          text: emphasis,
                          style: TextStyle(
                            fontWeight: lead.isEmpty
                                ? FontWeight.w600
                                : AppTypography.screenTitleEmphasis,
                          ),
                        ),
                      ],
                    ),
                    style: style,
                    maxLines: compact ? 1 : null,
                    overflow: compact ? TextOverflow.ellipsis : null,
                  ),
                ],
              ),
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

/// Titles that screens under the shell give its bar, by location: the ones
/// that need loaded data, such as "Invoice 000001" (UX-001).
class ShellTitles extends ValueNotifier<Map<String, String>> {
  ShellTitles() : super(const {});

  void set(String location, String title) {
    if (value[location] == title) return;
    value = {...value, location: title};
  }

  void clear() => value = const {};
}

/// Provided by the shell to the screens inside it.
class ShellTitleScope extends InheritedWidget {
  const ShellTitleScope({
    super.key,
    required this.titles,
    required super.child,
  });

  /// Null where a screen draws its own heading: a record beside its list
  /// (RON-382).
  final ShellTitles? titles;

  static ShellTitles? of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ShellTitleScope>()?.titles;

  @override
  bool updateShouldNotify(ShellTitleScope oldWidget) =>
      titles != oldWidget.titles;
}

/// A screen's heading, shown once (UX-001, UX-018): inside the shell the
/// bar carries it, so nothing is drawn here; elsewhere [child] shows.
class ShellHeading extends StatelessWidget {
  const ShellHeading({
    super.key,
    required this.child,
    this.location,
    this.title,
  });

  final Widget child;

  /// With [title], names the bar at this location.
  final String? location;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final titles = ShellTitleScope.of(context);
    if (titles == null) return child;
    final at = location;
    final name = title;
    if (at != null && name != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) titles.set(at, name);
      });
    }
    return const SizedBox.shrink();
  }
}
