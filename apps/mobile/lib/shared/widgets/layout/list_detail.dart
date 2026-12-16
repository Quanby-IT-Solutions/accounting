import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_page_transitions.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/shared/widgets/layout/content_width.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

// A list and its open record side by side on an expanded window (RON-382).
//
// The two stay two routes, the record a child of the list, so paths, deep
// links, redirects and Back work as on a phone. Only their layout differs:
// on an expanded window the list route keeps to the left pane, and the
// record's route covers the right pane only, leaving the list in view and
// in use. Both keep their State when the window changes size.
//
// To adopt: give the list's GoRoute a ListPanePage, the record's a
// DetailPanePage, and add the pair to [listPaneRoot].

/// The list whose pair of panes [location] belongs to, or null. The shell
/// gives these the whole width on an expanded window, under the list's own
/// title. Add a list and its record here when they become a pair.
String? listPaneRoot(String location) {
  final parts = location.split('/').where((p) => p.isNotEmpty).toList();
  return switch (parts) {
    ['invoices'] => '/invoices',
    ['invoices', final id] when int.tryParse(id) != null => '/invoices',
    _ => null,
  };
}

/// Whether the window is wide enough for two panes.
bool _twoPanes(BuildContext context) =>
    AppWidthClass.of(context) == AppWidthClass.expanded;

/// Whether the record at [location] is the one open beside this list, so
/// its row can be marked. Always false on a phone.
bool isOpenBeside(BuildContext context, String location) =>
    context
        .dependOnInheritedWidgetOfExactType<_OpenRecord>()
        ?.notifier
        ?.value ==
    location;

/// Whether [context] is in a list shown beside the record on top of it. Its
/// route is not the current one, but it is in view and in use.
bool isBesideCurrentRoute(BuildContext context) {
  final route = ModalRoute.of(context);
  return route is _ListPaneRoute && (route._detail?.isCurrent ?? false);
}

class _OpenRecord extends InheritedNotifier<ValueNotifier<String?>> {
  const _OpenRecord({required super.notifier, required super.child});
}

/// The page of a list: a tab root, so it fades through from another tab. On
/// an expanded window it takes the left pane, and [emptyTitle] with
/// [emptyMessage] fill the right one until a record is open.
class ListPanePage extends Page<void> {
  const ListPanePage({
    required this.child,
    required this.emptyTitle,
    required this.emptyMessage,
    super.key,
  });

  final Widget child;
  final String emptyTitle;
  final String emptyMessage;

  @override
  Route<void> createRoute(BuildContext context) => _ListPaneRoute(this);
}

class _ListPaneRoute extends PageRoute<void> {
  _ListPaneRoute(ListPanePage page) : super(settings: page);

  ListPanePage get _page => settings as ListPanePage;

  /// The location of the record open beside the list.
  final _open = ValueNotifier<String?>(null);
  Route<dynamic>? _next;

  /// The record shown beside the list, if any.
  _DetailPaneRoute? get _detail {
    final next = _next;
    return next is _DetailPaneRoute && next._beside ? next : null;
  }

  /// Nothing is open once the record is gone. After the frame: the
  /// navigator is often building when it says so.
  void _close() => SchedulerBinding.instance.addPostFrameCallback((_) {
    if (isActive) _open.value = null;
  });

  @override
  void didChangeNext(Route<dynamic>? nextRoute) {
    _next = nextRoute;
    if (nextRoute is! _DetailPaneRoute) _close();
    super.didChangeNext(nextRoute);
  }

  // A popped record is told here only. It stays [_next] while it fades.
  @override
  void didPopNext(Route<dynamic> nextRoute) {
    _close();
    super.didPopNext(nextRoute);
  }

  @override
  void dispose() {
    _open.dispose();
    super.dispose();
  }

  @override
  bool get maintainState => true;

  @override
  Color? get barrierColor => null;

  @override
  String? get barrierLabel => null;

  @override
  Duration get transitionDuration => AppMotion.durationPage;

  @override
  Widget buildPage(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
  ) {
    final two = _twoPanes(context);
    final media = MediaQuery.of(context);
    return Stack(
      fit: StackFit.expand,
      children: [
        // The same widgets at every width, so the list keeps its State.
        Align(
          alignment: AlignmentDirectional.topStart,
          child: SizedBox(
            width: two ? AppLayout.listPaneWidth : double.infinity,
            height: double.infinity,
            child: MediaQuery(
              data: two
                  ? media.copyWith(
                      size: Size(AppLayout.listPaneWidth, media.size.height),
                    )
                  : media,
              child: _OpenRecord(notifier: _open, child: _page.child),
            ),
          ),
        ),
        if (two)
          PositionedDirectional(
            start: AppLayout.listPaneWidth,
            end: 0,
            top: 0,
            bottom: 0,
            child: _PaneEdge(
              visible: true,
              child: ValueListenableBuilder<String?>(
                valueListenable: _open,
                // Gone under an open record, also for screen readers.
                builder: (context, open, child) =>
                    Visibility(visible: open == null, child: child!),
                child: StateView(
                  ViewState.empty,
                  title: _page.emptyTitle,
                  message: _page.emptyMessage,
                ),
              ),
            ),
          ),
      ],
    );
  }

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) => AppPageTransitions.fadeThrough(
    context,
    animation,
    // A record beside the list doesn't replace it. What covers the record
    // covers the list too, so the two leave together.
    _twoPanes(context)
        ? _detail?.secondaryAnimation ?? secondaryAnimation
        : secondaryAnimation,
    child,
  );
}

/// The page of a record opened from a [ListPanePage]. On an expanded window
/// it covers the right pane only; otherwise, or when it was not opened over
/// its list, it is an ordinary screen.
class DetailPanePage extends Page<void> {
  const DetailPanePage({
    required this.location,
    required this.child,
    super.key,
  });

  /// The record's path, for [isOpenBeside].
  final String location;

  /// Key it by the record, so opening another starts a new screen.
  final Widget child;

  @override
  Route<void> createRoute(BuildContext context) => _DetailPaneRoute(this);
}

class _DetailPaneRoute extends PageRoute<void>
    with MaterialRouteTransitionMixin<void> {
  _DetailPaneRoute(DetailPanePage page) : super(settings: page);

  DetailPanePage get _page => settings as DetailPanePage;

  /// Out of the way in the first third, as a fade through does.
  static final _leave = Tween<double>(
    begin: 1,
    end: 0,
  ).chain(CurveTween(curve: const Interval(0, 0.3)));

  _ListPaneRoute? _list;

  /// Whether the list is in view on the left.
  bool get _beside {
    final context = navigator?.context;
    return _list != null && context != null && _twoPanes(context);
  }

  @override
  void didChangePrevious(Route<dynamic>? previousRoute) {
    _list = previousRoute is _ListPaneRoute ? previousRoute : null;
    super.didChangePrevious(previousRoute);
  }

  @override
  bool get maintainState => true;

  @override
  bool get opaque => !_beside;

  // The swipe from the edge belongs to a full screen.
  @override
  bool get popGestureEnabled => !_beside && super.popGestureEnabled;

  /// Flutter reads [opaque] only when the entrance ends, so a resize after
  /// that has to pass it on.
  void _sync() {
    SchedulerBinding.instance.addPostFrameCallback((_) {
      if (!isActive || overlayEntries.isEmpty) return;
      if (animation?.isCompleted ?? false) {
        overlayEntries.first.opaque = opaque;
      }
      _list?._open.value = _beside ? _page.location : null;
    });
  }

  // The barrier is what keeps taps and screen readers off the route below.
  @override
  Widget buildModalBarrier() {
    final barrier = super.buildModalBarrier();
    return Builder(
      builder: (context) =>
          _list != null && _twoPanes(context) ? const SizedBox() : barrier,
    );
  }

  @override
  Widget buildContent(BuildContext context) {
    final beside = _list != null && _twoPanes(context);
    _sync();
    final media = MediaQuery.of(context);
    final width =
        media.size.width -
        media.padding.horizontal -
        AppLayout.navRailWidth -
        AppLayout.listPaneWidth;
    // The same widgets at every width, so the record keeps its State.
    return Padding(
      padding: EdgeInsetsDirectional.only(
        start: beside ? AppLayout.listPaneWidth : 0,
      ),
      child: Material(
        color: beside
            ? Theme.of(context).scaffoldBackgroundColor
            : Colors.transparent,
        child: _PaneEdge(
          visible: beside,
          child: MediaQuery(
            data: beside
                ? media.copyWith(size: Size(width, media.size.height))
                : media,
            // Beside its list the record carries its own heading: the bar
            // above names the list.
            child: ShellTitleScope(
              titles: beside ? null : ShellTitleScope.of(context),
              child: ContentWidth(child: _page.child),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (_list == null || !_twoPanes(context)) {
      return super.buildTransitions(
        context,
        animation,
        secondaryAnimation,
        child,
      );
    }
    if (AppMotion.reduced(context)) return child;
    // Plain fades: the theme's transitions fill the whole route, and would
    // take the taps meant for the list.
    return FadeTransition(
      opacity: animation,
      child: FadeTransition(
        opacity: secondaryAnimation.drive(_leave),
        child: child,
      ),
    );
  }
}

/// The hairline between the panes.
class _PaneEdge extends StatelessWidget {
  const _PaneEdge({required this.visible, required this.child});

  final bool visible;
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      border: visible
          ? BorderDirectional(
              start: AppSurfaces.hairline(Theme.of(context).colorScheme),
            )
          : null,
    ),
    child: child,
  );
}
