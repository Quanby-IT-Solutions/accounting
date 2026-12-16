import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:mobile/features/offline/presentation/offline_draft_screens.dart';
import 'package:mobile/features/offline/presentation/offline_status.dart';
import 'package:mobile/features/offline/presentation/queued_writes_section.dart';
import 'package:mobile/core/app_info/app_update_gate.dart';
import 'package:mobile/features/about/presentation/about_screen.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/public_info/presentation/public_info_links.dart';
import 'package:mobile/features/public_info/presentation/public_info_pages.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/navigation/shell/app_navigation_rail.dart';
import 'package:mobile/core/navigation/shell/floating_pill_nav.dart';
import 'package:mobile/core/navigation/unsaved_changes.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/layout/list_detail.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/app_loading_skeleton.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/features/offline/presentation/sign_out_with_drafts.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/page_tour/presentation/page_tour_host.dart';

/// The signed-in shell (FND-4): Dashboard, Invoices, Credit Memos and More,
/// each tab shown only when its `*.view` key is granted.
///
/// Grants are re-read on resume ([ResumeRevalidation], WSP-4) and when a tab
/// is tapped. If a refresh takes away the destination on screen, the shell
/// leaves it for the first allowed tab and says why (AC4). While the resume
/// check runs the page stays, marked refreshing; if it cannot finish, an
/// offline (or failed) notice with Retry says the app is read-only.
class AppShell extends ConsumerStatefulWidget {
  const AppShell({
    super.key,
    required this.child,
    this.formOpen,
    this.sideRail = false,
  });

  final Widget child;

  /// Whether the tabs move to a side rail from [AppWidthClass.medium] up
  /// (RON-382). The app's router turns it on; without it the shell keeps the
  /// bottom bar at every width.
  final bool sideRail;

  /// True while a form is pushed on the shell's navigator. The form brings
  /// its own app bar and ←, so the shell's ← steps aside (U1).
  final ValueListenable<bool>? formOpen;

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  /// Holds the whole shell for keyboard traversal; never focused itself.
  final _focusRoot = FocusNode(
    debugLabel: 'AppShell',
    skipTraversal: true,
    canRequestFocus: false,
  );

  final _titles = ShellTitles();

  /// Whether the tab root's list is scrolled, so its title is put away
  /// (UX-008). [_scrolledAt] is the screen it belongs to.
  final _scrolled = ValueNotifier(false);
  String? _scrolledAt;

  /// Collapses past this offset, and only when the list is long enough to
  /// stay scrolled once the title's height is given back to it.
  static const _collapseAfter = 24.0;
  static const _collapseRoom = 200.0;

  bool _onScroll(ScrollNotification n, String location) {
    if (n.depth != 0 || n.metrics.axis != Axis.vertical) return false;
    if (n.metrics.pixels <= 0) {
      _scrolled.value = false;
    } else if (n.metrics.pixels > _collapseAfter &&
        n.metrics.maxScrollExtent > _collapseRoom) {
      _scrolled.value = isTabRoot(location);
    }
    return false;
  }

  @override
  void dispose() {
    _scrolled.dispose();
    _titles.dispose();
    _focusRoot.dispose();
    super.dispose();
  }

  void _leaveIfDenied(Access? previous, Access next) {
    final location = shellLocation(context);
    final destination = destinationFor(location);
    if (destination == null) return;
    // Only a destination that WAS allowed is left. A first load (no previous
    // access) of a hidden one stays and shows the denied state (AC2).
    final wasVisible = previous != null && destination.visible(previous);
    if (destination.visible(next) || !wasVisible) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        content: Text('You no longer have access to ${destination.label}.'),
      ),
    );
    context.go(firstVisibleTab(next));
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<AsyncValue<Access?>>(accessProvider, (previous, next) {
      final now = next.value;
      if (now != null && !next.isLoading) _leaveIfDenied(previous?.value, now);
    });
    // A title set for one workspace never names a screen of another (P03).
    ref.listen(
      currentWorkspaceProvider.select((w) => w?.generation),
      (_, _) => _titles.clear(),
    );
    final access = ref.watch(accessProvider);
    final location = shellLocation(context);
    final current = access.value;
    if (_scrolledAt != location) {
      _scrolledAt = location;
      _scrolled.value = false;
    }

    final tabs = current == null
        ? const <Destination>[]
        : shellDestinations
              .where(
                (d) => d.group == DestinationGroup.tab && d.visible(current),
              )
              .toList();
    final items = [
      for (final tab in tabs)
        (path: tab.path, label: tab.label, icon: tab.icon),
      (path: '/more', label: 'More', icon: LucideIcons.ellipsis),
    ];
    final selected = items.indexWhere(
      (item) => location == item.path || location.startsWith('${item.path}/'),
    );

    final Widget body;
    if (current == null && access.hasError) {
      body = StateView(
        viewStateForError(access.error),
        onRetry: () => ref.invalidate(accessProvider),
      );
    } else if (current == null) {
      body = const StateView(ViewState.loading);
    } else {
      body = widget.child;
    }

    // Back on a tab root other than the first tab goes to the first tab;
    // Back there leaves the app (U1). Sub-screens pop inside the shell
    // before this is asked.
    final home = current == null ? null : firstVisibleTab(current);
    final atHome = home == null || location == home;
    return PopScope<Object?>(
      canPop: atHome,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && home != null) _leaveTo(home);
      },
      child: Focus(
        focusNode: _focusRoot,
        child: Actions(
          actions: {
            NextFocusIntent: _ShellTraversal(_focusRoot, forward: true),
            PreviousFocusIntent: _ShellTraversal(_focusRoot, forward: false),
          },
          // RON-370: the welcome after setup, and a new account's tour.
          child: PageTourHost(
            location: location,
            child: _scaffold(
              context,
              access,
              location,
              current,
              items,
              selected,
              body,
            ),
          ),
        ),
      ),
    );
  }

  /// Whether [location] was pushed over a screen that is not its list (a
  /// memo over its invoice): then it is a full screen with its own title and
  /// ←, not a pane (RON-379).
  bool _pushedElsewhere(BuildContext context, String location) {
    final config = GoRouter.of(context).routerDelegate.currentConfiguration;
    return config.matches.isNotEmpty &&
        config.last is ImperativeRouteMatch &&
        config.uri.path != listPaneRoot(location);
  }

  /// Goes to [path], asking first when a form holds unsaved input (U2).
  Future<void> _leaveTo(String path) async {
    if (ref.read(unsavedChangesProvider).isNotEmpty) {
      if (!await confirmDiscardChanges(context) || !mounted) return;
      ref.read(unsavedChangesProvider.notifier).discardAll();
    }
    if (mounted) context.go(path);
  }

  Widget _scaffold(
    BuildContext context,
    AsyncValue<Access?> access,
    String location,
    Access? current,
    List<({String path, String label, IconData icon})> items,
    int selected,
    Widget body,
  ) {
    return ValueListenableBuilder<bool>(
      valueListenable: widget.formOpen ?? _never,
      builder: (context, formOpen, _) => _scaffoldFor(
        context,
        access,
        location,
        current,
        items,
        selected,
        body,
        formOpen: formOpen,
      ),
    );
  }

  static final ValueListenable<bool> _never = ValueNotifier(false);

  Widget _scaffoldFor(
    BuildContext context,
    AsyncValue<Access?> access,
    String location,
    Access? current,
    List<({String path, String label, IconData icon})> items,
    int selected,
    Widget body, {
    required bool formOpen,
  }) {
    // RON-382: on a wide window the tabs stand at the side, and a list and
    // its open record share the page under the list's own header.
    final width = AppWidthClass.of(context);
    // RON-379: a form beside its list is the right pane, not a page that
    // takes the shell's place.
    final forms = widget.formOpen;
    if (formOpen &&
        width == AppWidthClass.expanded &&
        forms is ShellFormObserver &&
        forms.besideList) {
      formOpen = false;
    }
    // Forms and editors hide the pill (spec 2.1, U2): more room, and no
    // accidental tab tap out of a half-filled form.
    final showNav = current != null && !formOpen && !hidesShellNav(location);
    final showRail =
        showNav && widget.sideRail && width != AppWidthClass.compact;
    final paneRoot =
        formOpen ||
            width != AppWidthClass.expanded ||
            current == null ||
            _pushedElsewhere(context, location)
        ? null
        : listPaneRoot(location);
    final heading = paneRoot ?? location;
    final pageWidth = paneRoot != null
        ? double.infinity
        // RON-378: a new invoice has its summary beside the form.
        : width == AppWidthClass.expanded &&
              !formOpen &&
              location == '/invoices/new'
        ? AppLayout.formWithPanelWidth
        : AppLayout.contentWidth;
    final navIndex = selected < 0 ? items.length - 1 : selected;
    void openTab(int index) {
      ref.invalidate(accessProvider);
      _leaveTo(items[index].path);
    }

    final phase = ref.watch(resumeRevalidationProvider).phase;
    // With a form open the notice is the first thing under the status bar;
    // otherwise the bar above (or the form's own) takes that inset.
    final noticeOnTop = formOpen && phase == RevalidationPhase.unconfirmed;
    final scaffold = Scaffold(
      // The body runs under the pill, so only the pill is painted over the
      // page. Scroll views clear it with AppLayout.scrollPadding.
      extendBody: true,
      // A pushed form owns the only bar (UX-005).
      appBar: formOpen
          ? null
          : _ShellHeader(
              titles: _titles,
              location: heading,
              toolbarHeight: AppCompactHeader.toolbarHeightFor(context),
              tabRoot: isTabRoot(heading) || location == '/',
              refreshing:
                  (access.isLoading && current != null) ||
                  phase == RevalidationPhase.checking,
            ),
      body: SafeArea(
        top: !formOpen,
        bottom: !showNav || showRail,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SafeArea(
              top: noticeOnTop,
              bottom: false,
              left: false,
              right: false,
              child: const _UnconfirmedAccessNotice(),
            ),
            // Always in the tree (empty off a tab root), so the page below
            // keeps its place and its state when the title comes and goes.
            _CollapsingTitle(
              collapsed: _scrolled,
              child: ContentWidth.bar(
                maxWidth: pageWidth,
                child: TabRootTitleSlot(heading),
              ),
            ),
            Expanded(
              // Its own semantics container: the nested navigator's route
              // blocks the semantics of whatever is painted before it in the
              // same container, which would hide the title from screen
              // readers (WSP-1).
              child: Builder(
                builder: (context) => MediaQuery.removePadding(
                  context: context,
                  removeTop: noticeOnTop,
                  child: Semantics(
                    container: true,
                    // A new subtree per context generation: nothing built
                    // for the previous workspace survives a switch (P03).
                    child: KeyedSubtree(
                      key: ValueKey(
                        ref.watch(currentWorkspaceProvider)?.generation,
                      ),
                      child: ShellTitleScope(
                        titles: _titles,
                        child: NotificationListener<ScrollNotification>(
                          // Two panes scroll apart; the title stays.
                          onNotification: (n) =>
                              paneRoot == null && _onScroll(n, location),
                          child: ContentWidth(maxWidth: pageWidth, child: body),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: !showNav || showRail
          ? null
          : FloatingPillBottomNav(
              items: items,
              selectedIndex: navIndex,
              onSelected: openTab,
            ),
    );
    // The same widgets with and without the rail, so the page keeps its
    // State when the window changes size.
    return Row(
      children: [
        if (showRail)
          AppNavigationRail(
            items: items,
            selectedIndex: navIndex,
            onSelected: openTab,
          ),
        Expanded(
          key: const ValueKey('shell-page'),
          child: MediaQuery.removePadding(
            context: context,
            removeLeft: showRail,
            child: scaffold,
          ),
        ),
      ],
    );
  }
}

/// The shell's bar: the location's title, or the one its screen gave.
class _ShellHeader extends StatelessWidget implements PreferredSizeWidget {
  const _ShellHeader({
    required this.titles,
    required this.location,
    required this.toolbarHeight,
    required this.tabRoot,
    required this.refreshing,
  });

  final ShellTitles titles;
  final String location;
  final double toolbarHeight;
  final bool tabRoot;
  final bool refreshing;

  @override
  Size get preferredSize =>
      Size.fromHeight(AppCompactHeader.topGap + toolbarHeight + 4);

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: titles,
    builder: (context, named, _) => AppCompactHeader(
      toolbarHeight: toolbarHeight,
      tabRoot: tabRoot,
      title:
          named[location] ??
          routeTitle(location) ??
          destinationFor(location)?.label ??
          'More',
      // A sub-screen shows ←, which works like system Back (U1).
      showBack: showsShellBack(location),
      refreshing: refreshing,
    ),
  );
}

/// Puts [child] away while [collapsed] is true. It stays in the tree.
class _CollapsingTitle extends StatelessWidget {
  const _CollapsingTitle({required this.collapsed, required this.child});

  final ValueListenable<bool> collapsed;
  final Widget child;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<bool>(
    valueListenable: collapsed,
    child: child,
    builder: (context, hidden, child) => ClipRect(
      child: AnimatedAlign(
        duration: MediaQuery.disableAnimationsOf(context)
            ? Duration.zero
            : const Duration(milliseconds: 180),
        alignment: Alignment.bottomCenter,
        heightFactor: hidden ? 0 : 1,
        child: ExcludeFocus(
          excluding: hidden,
          child: ExcludeSemantics(excluding: hidden, child: child),
        ),
      ),
    ),
  );
}

/// The tab root's large title, or nothing off a tab root. The Dashboard
/// carries today's Manila date; Invoices carries its "⋯" menu.
class TabRootTitleSlot extends ConsumerWidget {
  const TabRootTitleSlot(this.location, {super.key});

  final String location;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = tabRootTitle(location);
    if (t == null) return const SizedBox.shrink();
    final menu = location == '/invoices'
        ? _invoiceMenu(ref)
        : const <PopupMenuEntry<String>>[];
    final more = menu.isEmpty
        ? null
        : PopupMenuButton<String>(
            useRootNavigator: true,
            tooltip: 'More actions',
            icon: const Icon(Icons.more_horiz),
            onSelected: (path) => context.push(path),
            itemBuilder: (context) => menu,
          );
    // RON-332: the web's header search, on every tab.
    final search = ref.watch(accessProvider).value == null
        ? null
        : IconButton(
            tooltip: 'Search',
            icon: const Icon(LucideIcons.search),
            onPressed: () => context.push(searchRoute),
          );
    return AppScreenTitle(
      lead: t.lead,
      emphasis: t.emphasis,
      dateline: location == '/dashboard'
          ? manilaDateline(ref.watch(dashboardClockProvider)())
          : null,
      trailing: search == null
          ? more
          : more == null
          ? search
          : Row(mainAxisSize: MainAxisSize.min, children: [search, more]),
    );
  }

  /// The Invoices "⋯" items: the destination's overflow actions, gated like
  /// its buttons with the reason under a disabled one (UX-021), then the QR
  /// scan.
  List<PopupMenuEntry<String>> _invoiceMenu(WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const [];
    final actions = shellDestinations
        .firstWhere((d) => d.id == 'invoices')
        .actions
        .where((action) => action.overflow);
    // Setup readiness is asked only for a key the user holds, as for the
    // buttons; a blocked action still shows, disabled.
    final readiness =
        actions.any(
          (action) =>
              issuingCapabilities.contains(action.capability) &&
              access.can(action.capability),
        )
        ? issueReadinessOf(ref.watch(setupReadinessProvider))
        : IssueReadiness.notApplicable;
    final items = <PopupMenuEntry<String>>[];
    for (final action in actions) {
      final availability = withOfflineCapture(
        ref,
        action.route,
        actionAvailability(
          access,
          action.capability,
          revalidation: ref.watch(resumeRevalidationProvider),
          readiness: readiness,
        ),
      );
      if (availability == ActionAvailability.hidden) continue;
      final enabled = availability == ActionAvailability.enabled;
      final reason = disabledReason(availability);
      items.add(
        PopupMenuItem(
          value: action.route,
          enabled: enabled,
          child: ListTile(
            enabled: enabled,
            leading: Icon(action.icon),
            title: Text(action.label),
            subtitle: reason == null ? null : Text(reason),
          ),
        ),
      );
    }
    if (access.can(Capability.invoiceRegisterView)) {
      items.add(
        const PopupMenuItem(
          value: '/invoices/scan',
          child: ListTile(
            leading: Icon(Icons.qr_code_scanner),
            title: Text('Scan invoice QR'),
          ),
        ),
      );
    }
    return items;
  }
}

/// "Saturday, December 12": the Manila calendar day of [now].
String manilaDateline(DateTime now) {
  final day = BusinessDate.todayInManila(now).toUtcMidnight();
  const weekdays = [
    'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
    'Sunday', //
  ];
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December', //
  ];
  return '${weekdays[day.weekday - 1]}, ${months[day.month - 1]} ${day.day}';
}

/// Whether the floating nav is hidden on [location] (spec 2.1 "Nav" N):
/// the invoice editors, historical record, QR scan, credit memo and
/// refund requests, and the offline and paper record forms. Read-only
/// detail screens keep it. Pushed forms hide it through `formOpen`.
bool hidesShellNav(String location) {
  final parts = location.split('/').where((p) => p.isNotEmpty).toList();
  if (parts.isEmpty) return false;
  return switch (parts) {
    ['invoices', 'new'] ||
    ['invoices', 'historical', 'new'] ||
    // INV-19: a saved historical draft in its form.
    ['invoices', 'historical', _, 'edit'] ||
    ['invoices', 'scan'] ||
    ['invoices', _, 'edit'] ||
    // UIUX-P4 (P2): the collection form, like every other form.
    ['invoices', _, 'collect'] ||
    ['credit-memos', 'new'] || // RON-406
    ['credit-memos', 'invoices', _, 'request'] ||
    ['credit-memos', 'invoices', _, 'refund'] ||
    ['more', 'offline-queue', 'new'] ||
    ['more', 'offline-queue', 'prepare'] ||
    // RON-366: the branch request form.
    ['more', 'branch-numbering', 'request'] ||
    ['more', _, 'record'] => true,
    _ => false,
  };
}

/// Tells the shell when a form (an imperatively pushed route) is open on
/// its navigator, so the shell's ← steps aside for the form's own (U1).
class ShellFormObserver extends NavigatorObserver
    implements ValueListenable<bool> {
  final _open = ValueNotifier<int>(0);
  final _forms = <Route<dynamic>>{};

  // Pages built by go_router carry a Page in their settings; a form pushed
  // with Navigator.push does not.
  bool _isForm(Route<dynamic> route) =>
      route is PageRoute && route.settings is! Page;

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    if (_isForm(route) && _forms.add(route)) _open.value = _forms.length;
  }

  void _gone(Route<dynamic> route) {
    if (_forms.remove(route)) _open.value = _forms.length;
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _gone(route);

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _gone(route);

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    if (oldRoute != null) _gone(oldRoute);
    if (newRoute != null) didPush(newRoute, null);
  }

  @override
  bool get value => _open.value > 0;

  /// Whether what is open is one form beside its list (RON-379), at the
  /// window's present width.
  bool get besideList =>
      _forms.length == 1 &&
      _forms.single is FormPaneRoute<dynamic> &&
      (_forms.single as FormPaneRoute<dynamic>).isBesideList;

  @override
  void addListener(VoidCallback listener) => _open.addListener(listener);

  @override
  void removeListener(VoidCallback listener) => _open.removeListener(listener);
}

/// Shown when the resume check could not confirm access (WSP-4): the page
/// below keeps what it had, read-only, and nothing is sent until Retry or the
/// next resume confirms it.
class _UnconfirmedAccessNotice extends ConsumerWidget {
  const _UnconfirmedAccessNotice();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final check = ref.watch(resumeRevalidationProvider);
    if (check.phase != RevalidationPhase.unconfirmed) {
      return const SizedBox.shrink();
    }
    final offline = check.failure == ViewState.offline;
    final copy = StateView.defaults(check.failure ?? ViewState.failed);
    return AppOfflineBanner(
      icon: copy.icon,
      message: offline
          ? 'You’re offline. Showing what was loaded earlier, '
                'read-only. Nothing is sent until your access is '
                'checked.'
          : 'Your access could not be checked. Showing what was '
                'loaded earlier, read-only.',
      onRetry: () => ref.read(resumeRevalidationProvider.notifier).revalidate(),
    );
  }
}

/// Tab and Shift-Tab across the whole shell, in reading order: app bar,
/// workspace banner, page, navigation bar, wrapping at the ends (WSP-1).
///
/// Without it, focus stays inside the nested navigator's route scope (go_router
/// does not expose `Navigator.routeTraversalEdgeBehavior`), so a keyboard user
/// on a page could never reach the banner, the app bar or the tabs. Dialogs and
/// sheets open on the root navigator, outside the shell, and keep their own
/// traversal.
class _ShellTraversal extends Action<Intent> {
  _ShellTraversal(this.root, {required this.forward});

  final FocusNode root;
  final bool forward;

  @override
  Object? invoke(Intent intent) {
    final nodes = ReadingOrderTraversalPolicy()
        .sortDescendants(
          // REL-2: only the pages on view. A route covered by another (a
          // detail over its list) is not laid out; its fields are hidden
          // and must never take focus.
          root.traversalDescendants.where(
            (node) =>
                node is! FocusScopeNode &&
                node.context != null &&
                ((ModalRoute.isCurrentOf(node.context!) ?? true) ||
                    // RON-382: a list beside its open record is in view.
                    isBesideCurrentRoute(node.context!)),
          ),
          root,
        )
        .toList();
    if (nodes.isEmpty) return null;
    final current = FocusManager.instance.primaryFocus;
    final index = current == null ? -1 : nodes.indexOf(current);
    final next = forward
        ? nodes[(index + 1) % nodes.length]
        : nodes[(index <= 0 ? nodes.length : index) - 1];
    // REL-4: as Flutter's own traversal does, scroll the new focus into
    // view. A lazy list builds its next rows only once scrolled to, so
    // without this Tab never reached the rows below the fold.
    FocusTraversalPolicy.defaultTraversalRequestFocusCallback(
      next,
      alignmentPolicy: forward
          ? ScrollPositionAlignmentPolicy.keepVisibleAtEnd
          : ScrollPositionAlignmentPolicy.keepVisibleAtStart,
    );
    return null;
  }
}

/// `/`: sends the user to the first tab they may see.
class ShellHome extends ConsumerWidget {
  const ShellHome({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (context.mounted) context.go(firstVisibleTab(access));
      });
    }
    return const StateView(ViewState.loading);
  }
}

/// A destination's screen. A deep link to a destination the user may not see
/// shows the denied state, never the screen (AC2). Until its ticket lands the
/// screen is a placeholder with its one gated action (AC3).
class DestinationPage extends ConsumerWidget {
  const DestinationPage(this.destination, {super.key});

  final Destination destination;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!destination.visible(access)) return const StateView(ViewState.denied);
    final theme = Theme.of(context);
    return ListView(
      padding: AppLayout.scrollPadding(context, const EdgeInsets.all(24)),
      children: [
        Semantics(
          header: true,
          child: Text(destination.label, style: theme.textTheme.headlineSmall),
        ),
        const SizedBox(height: 8),
        Text(
          'This screen is not available yet.',
          style: theme.textTheme.bodyMedium,
        ),
        DestinationActions(destination),
      ],
    );
  }
}

/// A destination's gated actions (FND-4 AC3): enabled when the key is
/// granted, disabled with the reason when only the context blocks it
/// (read-only, All branches, or access being rechecked, WSP-4), hidden
/// otherwise. Until each action's ticket lands it says when it arrives.
class DestinationActions extends ConsumerWidget {
  const DestinationActions(
    this.destination, {
    super.key,
    this.handlers = const {},
    this.blocked = const {},
  });

  final Destination destination;

  /// What an action without a route does, by capability (UX-003).
  final Map<String, VoidCallback> handlers;

  /// Actions the screen can't run yet, with the reason shown (UX-013).
  final Map<String, String> blocked;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const SizedBox.shrink();
    final revalidation = ref.watch(resumeRevalidationProvider);
    // Issuing waits for the server's setup readiness (WSP-3); asked only
    // where an issuing action is shown.
    final issues = destination.actions.any(
      (action) =>
          issuingCapabilities.contains(action.capability) &&
          access.can(action.capability),
    );
    final readiness = issues
        ? issueReadinessOf(ref.watch(setupReadinessProvider))
        : IssueReadiness.notApplicable;
    final theme = Theme.of(context);
    final shown = [
      for (final action in destination.actions.where((a) => !a.overflow))
        if (withOfflineCapture(
              ref,
              action.route,
              actionAvailability(
                access,
                action.capability,
                revalidation: revalidation,
                readiness: readiness,
              ),
            )
            case final availability
            when availability != ActionAvailability.hidden)
          (action, availability),
    ];
    String? reasonFor(
      GatedActionSpec action,
      ActionAvailability availability,
    ) => disabledReason(availability) ?? blocked[action.capability];
    Widget button(
      GatedActionSpec action,
      ActionAvailability availability,
    ) => FilledButton.icon(
      // UX-021: only the first action is filled; the others are quiet,
      // without looking disabled.
      style: action == destination.actions.first
          // UX-021: the one primary beside an overflow menu is 52 tall.
          ? destination.actions.any((a) => a.overflow)
                ? FilledButton.styleFrom(minimumSize: const Size.fromHeight(52))
                : null
          : FilledButton.styleFrom(
              backgroundColor: Colors.transparent,
              disabledBackgroundColor: Colors.transparent,
              foregroundColor: theme.colorScheme.onSurface,
            ),
      onPressed:
          availability != ActionAvailability.enabled ||
              blocked.containsKey(action.capability)
          ? null
          : action.route != null
          ? () => context.push(action.route!)
          : () => handlers[action.capability] != null
                ? handlers[action.capability]!()
                : ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      behavior: SnackBarBehavior.floating,
                      content: Text('${action.label} is not available yet.'),
                    ),
                  ),
      icon: Icon(action.icon),
      label: Text(action.label),
    );
    // UIUX-P4 (P2): two ready actions share one row, the main one first, so
    // the list starts higher. With a reason to show, or at large text, each
    // keeps its own line.
    final sideBySide =
        shown.length == 2 &&
        shown.every((entry) => reasonFor(entry.$1, entry.$2) == null) &&
        MediaQuery.textScalerOf(context).scale(1) <= 1.3;
    if (sideBySide) {
      return Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Row(
          children: [
            Expanded(child: button(shown[0].$1, shown[0].$2)),
            const SizedBox(width: 8),
            Expanded(child: button(shown[1].$1, shown[1].$2)),
          ],
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (action, availability) in shown) ...[
          const SizedBox(height: 12),
          button(action, availability),
          if (reasonFor(action, availability) case final reason?) ...[
            const SizedBox(height: 8),
            Text(reason, style: theme.textTheme.bodySmall),
          ],
        ],
      ],
    );
  }
}

/// More (UIUX-P5; the settings hubs of SAP Fiori, Revolut and Monzo): who
/// is signed in, then Setup, offline and downtime, and Account, each entry
/// shown only when allowed; the licences; and Sign out on its own. A short
/// row of shortcuts sits above the groups, and an expanded window puts the
/// groups in two columns (RON-380). Pull to re-read grants.
class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  static const _sections = {
    DestinationGroup.setup: 'Setup',
    DestinationGroup.offline: 'Offline and downtime',
    DestinationGroup.account: 'Account',
  };

  /// SUP-1, SUP-2: after the destinations and before About.
  static const _helpSection = 'Support and notices';

  /// RON-380: the destinations opened most, with the short label of their
  /// shortcut. They keep their row in their group.
  static const _shortcuts = {
    'products-services': 'Products',
    'offline-queue': 'Offline',
    'support': 'Support',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) {
      return const SingleChildScrollView(child: AppLoadingSkeleton(rows: 5));
    }
    final theme = Theme.of(context);
    // Only the session already in memory: this screen never starts a
    // session check of its own.
    final user =
        ref.exists(authStateProvider) || ref.exists(currentUserProvider)
        ? ref.watch(currentUserProvider)
        : null;
    final account = shellDestinations
        .where((d) => d.id == 'account' && d.visible(access))
        .firstOrNull;
    final workspace = ref.watch(currentWorkspaceProvider);
    // The drafts waiting in this workspace; unknown says nothing.
    final waiting = waitingDraftCount(
      ref.watch(offlineDraftsProvider).value ?? const [],
    );
    final shortcuts = [
      for (final entry in _shortcuts.entries)
        for (final destination in shellDestinations)
          if (destination.id == entry.key && destination.visible(access))
            (destination, entry.value),
    ];

    Widget? group(DestinationGroup key, String label) {
      final destinations = [
        for (final d in shellDestinations)
          if (d.group == key &&
              d.visible(access) &&
              // The identity card is the way to Account.
              !(user != null && d == account))
            d,
      ];
      if (destinations.isEmpty) return null;
      return _MoreGroup(
        label: label,
        rows: [
          for (final destination in destinations)
            EntityRowTile(
              icon: destination.icon,
              title: destination.label,
              status: destination.id == 'offline-queue' && waiting > 0
                  ? '$waiting waiting'
                  : null,
              statusTone: StatusTone.outlined,
              showChevron: true,
              onTap: () => context.go(destination.path),
            ),
        ],
      );
    }

    final setup = group(DestinationGroup.setup, _sections.values.first);
    final rest = <Widget>[
      for (final section in _sections.entries.skip(1))
        ?group(section.key, section.value),
      // SUP-1, SUP-2: help sits with the other destinations, above About;
      // Sign out stays the last row.
      ?group(DestinationGroup.support, _helpSection),
      // REL-7: what is installed and the registered software.
      // BRAND-3: the fonts' licence (and every package's), for every
      // signed-in user. Over the shell: the page has its own app bar.
      _MoreGroup(
        label: 'About',
        rows: [
          // PUB-1, PUB-2: the web's public pages and Ask Assistant.
          EntityRowTile(
            icon: LucideIcons.lifeBuoy,
            title: publicInfoTitle,
            showChevron: true,
            onTap: () => context.push(PublicInfoRoutes.hub),
          ),
          EntityRowTile(
            icon: LucideIcons.monitorSmartphone,
            title: 'About this app',
            showChevron: true,
            onTap: () => context.go(aboutRoute),
          ),
          EntityRowTile(
            icon: LucideIcons.scrollText,
            title: 'Open-source licences',
            showChevron: true,
            onTap: () =>
                showAppLicences(context, ref.read(installedAppProvider)),
          ),
        ],
      ),
      const SizedBox(height: AppSpacing.s8),
      GroupedListCard(
        children: [
          EntityRowTile(
            icon: LucideIcons.logOut,
            title: 'Sign out',
            foreground: theme.colorScheme.error,
            onTap: () => signOutWithDraftCheck(context, ref),
          ),
        ],
      ),
      const SizedBox(height: AppSpacing.s8),
      // RON-370: the web's "Take a tour". A quiet button under the rows, so
      // the licences and Sign out stay in view on a small phone (BRAND-3).
      Center(
        child: TextButton.icon(
          onPressed: () => showPageTour(context, ref),
          icon: const Icon(LucideIcons.compass, size: 18),
          label: const Text('Take a tour'),
        ),
      ),
    ];
    final twoColumns =
        setup != null && AppWidthClass.of(context) == AppWidthClass.expanded;
    // Its own (transparent) Material: the page transition paints a
    // ColoredBox between the shell's Material and these rows, which would
    // hide their ink.
    return Material(
      type: MaterialType.transparency,
      child: RefreshIndicator(
        color: BrandColors.accentInk(Theme.of(context).colorScheme),
        onRefresh: () => ref.refresh(accessProvider.future),
        child: ListView(
          padding: AppLayout.scrollPadding(
            context,
            const EdgeInsets.fromLTRB(
              AppSpacing.s16,
              AppSpacing.s8,
              AppSpacing.s16,
              AppSpacing.s16,
            ),
          ),
          children: [
            // Saves waiting on this phone: here for every user, with or
            // without the Offline Queue's grant.
            const QueuedWritesSection(),
            if (user != null) ...[
              _IdentityCard(
                name: user.name,
                email: user.email,
                workspace: workspace == null
                    ? null
                    : '${workspace.companyName} · '
                          '${workspace.branchBannerLabel}',
                onTap: account == null ? null : () => context.go(account.path),
              ),
              const SizedBox(height: AppSpacing.s12),
            ],
            // One is no row. At large text the labels would not fit, and the
            // same destinations are listed right below.
            if (shortcuts.length > 1 &&
                MediaQuery.textScalerOf(context).scale(1) <= 1.3) ...[
              _ShortcutRow([
                for (final (destination, label) in shortcuts)
                  _Shortcut(
                    destination: destination,
                    label: label,
                    onTap: () => context.go(destination.path),
                  ),
              ]),
              const SizedBox(height: AppSpacing.s8),
            ],
            if (twoColumns)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(child: setup),
                  const SizedBox(width: AppSpacing.s16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: rest,
                    ),
                  ),
                ],
              )
            else ...[
              ?setup,
              ...rest,
            ],
          ],
        ),
      ),
    );
  }
}

/// One labelled group of More's rows.
class _MoreGroup extends StatelessWidget {
  const _MoreGroup({required this.label, required this.rows});

  final String label;
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: AppSpacing.s16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppGroupLabel(label),
        GroupedListCard(dividerIndent: 68, children: rows),
      ],
    ),
  );
}

/// The shortcuts, sharing the width evenly.
class _ShortcutRow extends StatelessWidget {
  const _ShortcutRow(this.shortcuts);

  final List<Widget> shortcuts;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      for (final (index, shortcut) in shortcuts.indexed) ...[
        if (index > 0) const SizedBox(width: AppSpacing.s8),
        Expanded(child: shortcut),
      ],
    ],
  );
}

/// A destination's icon over a short label, in a small card. Screen readers
/// hear the destination's full name.
class _Shortcut extends StatelessWidget {
  const _Shortcut({
    required this.destination,
    required this.label,
    required this.onTap,
  });

  final Destination destination;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Semantics(
      container: true,
      button: true,
      label: destination.label,
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: AppSurfaces.cardFill(colors),
        shape: AppSurfaces.cardShape(colors),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.s12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  destination.icon,
                  size: 22,
                  color: BrandColors.avatar(colors).$2,
                ),
                const SizedBox(height: AppSpacing.s8),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Who is signed in, at the top of More: initials, name, email and the
/// workspace they are in. With the Account destination allowed it opens
/// Account.
class _IdentityCard extends StatelessWidget {
  const _IdentityCard({
    required this.name,
    required this.email,
    required this.workspace,
    required this.onTap,
  });

  final String name;
  final String email;

  /// "Company · branch", once a workspace is open. Not in the spoken label:
  /// the header above already says it.
  final String? workspace;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final shown = name.trim().isEmpty ? email : name.trim();
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.5;
    final content = Padding(
      padding: const EdgeInsets.all(AppSpacing.s16),
      child: Row(
        children: [
          if (!large) ...[
            AppAvatar(name: shown, size: 52),
            const SizedBox(width: AppSpacing.s16),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  shown,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.rowTitle(theme).copyWith(fontSize: 18),
                ),
                if (shown != email) ...[
                  const SizedBox(height: 2),
                  Text(
                    email,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.helper(theme),
                  ),
                ],
                if (workspace case final workspace?) ...[
                  const SizedBox(height: AppSpacing.s8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: AppSpacing.s8,
                      vertical: AppSpacing.s4,
                    ),
                    decoration: BoxDecoration(
                      borderRadius: AppRadii.smallRadius,
                      border: Border.fromBorderSide(
                        AppSurfaces.hairline(colors),
                      ),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          LucideIcons.building2,
                          size: 14,
                          color: colors.onSurfaceVariant,
                        ),
                        const SizedBox(width: AppSpacing.s4),
                        Flexible(
                          child: Text(
                            workspace,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.helper(theme),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (onTap != null)
            Icon(Icons.chevron_right, size: 20, color: colors.outline),
        ],
      ),
    );
    return Semantics(
      container: true,
      button: onTap != null,
      label: [
        if (onTap != null) 'Account',
        shown,
        if (shown != email) email,
      ].join(', '),
      excludeSemantics: true,
      onTap: onTap,
      child: Material(
        color: AppSurfaces.cardFill(colors),
        shape: AppSurfaces.cardShape(colors),
        clipBehavior: Clip.antiAlias,
        child: onTap == null ? content : InkWell(onTap: onTap, child: content),
      ),
    );
  }
}

/// The location on screen right now, read from the router's live
/// configuration (and rebuilt when it changes).
///
/// Not GoRouterState.of(context).matchedLocation: that is the state the
/// shell page was built with, and it can keep a sub-screen's location after
/// that sub-screen is popped, which left its title and ← on the tab root
/// (P37-N1).
String shellLocation(BuildContext context) {
  final config = GoRouter.of(context).routerDelegate.currentConfiguration;
  // `push` leaves the configuration's URI on the screen underneath, so a
  // pushed screen is read from its own match (UX-001).
  final last = config.matches.isEmpty ? null : config.last;
  return last is ImperativeRouteMatch ? last.matchedLocation : config.uri.path;
}

/// The bar's title for a screen that needs more than its destination's name
/// (UX-001, UX-018). Screens whose title needs data set it themselves
/// through [ShellHeading].
String? routeTitle(String location) {
  final parts = location.split('/').where((p) => p.isNotEmpty).toList();
  return switch (parts) {
    ['invoices', 'new'] => 'New invoice',
    ['invoices', 'scan'] => 'Scan invoice QR',
    ['invoices', 'historical', 'new'] => 'Historical invoice',
    ['invoices', _, 'edit'] => 'Edit draft',
    ['invoices', _, 'collect'] => 'Collect payment',
    ['invoices', _, 'receipts'] => 'Payments and receipts',
    ['invoices', _, 'receipts', _] => 'Receipt',
    ['credit-memos', 'new'] || // RON-406
    ['credit-memos', 'invoices', _, 'request'] => 'New credit memo',
    ['credit-memos', 'memos', _] => 'Credit memo', // RON-407
    ['credit-memos', 'invoices', _, 'refund'] => 'Request refund',
    ['credit-memos', 'invoices', _, 'refunds', _] => 'Refund',
    ['more', 'about'] => 'About this app',
    ['more', 'account', 'security'] => 'Security',
    ['more', 'branch-numbering', 'request'] => 'Branch request', // RON-366
    // RON-367: reviewing branch requests.
    ['more', 'onboarding-applications', 'branches'] => 'Branch requests',
    ['more', 'onboarding-applications', 'branches', _] => 'Branch request',
    ['more', 'onboarding-applications', 'branches', _, 'documents', _] =>
      'Branch document',
    ['more', 'offline-queue', 'new'] => 'New offline draft',
    ['more', 'offline-queue', 'prepare'] => 'Prepare for offline',
    ['more', 'offline-queue', 'records'] => 'Saved records',
    ['more', 'downtime-report', 'record'] => 'Record paper invoice',
    ['more', 'downtime-records', final record] =>
      record.startsWith('paper-') ? 'Paper record' : 'Manual invoice',
    ['more', 'downtime-records', _, 'copy'] => 'Source record copy',
    ['more', 'reconciliation', 'notices', _] => 'Adjustment notice',
    ['more', 'accounting-audit', _] => 'Audit entry',
    _ => null,
  };
}

/// Whether the shell app bar shows ← on [location] (U1, U1b): a More
/// sub-screen, or a screen under Invoices or Credit Memos. Tab roots don't.
bool showsShellBack(String location) =>
    location.startsWith('/more/') ||
    location.startsWith('/invoices/') ||
    location.startsWith('/credit-memos/');
