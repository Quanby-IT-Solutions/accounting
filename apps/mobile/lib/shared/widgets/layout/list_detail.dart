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
// DetailPanePage, and add the pair to [listPaneRoot]. A record that opens as
// a form with its own app bar is pushed with a [FormPaneRoute] instead.

/// The list whose pair of panes [location] belongs to, or null. The shell
/// gives these the whole width on an expanded window, under the list's own
/// title. Add a list and its record here when they become a pair.
String? listPaneRoot(String location) {
  final parts = location.split('/').where((p) => p.isNotEmpty).toList();
  return switch (parts) {
    ['invoices'] => '/invoices',
    ['invoices', final id] when int.tryParse(id) != null => '/invoices',
    // RON-379: an invoice's credits, or one memo, beside the Credit Memos.
    ['credit-memos'] => '/credit-memos',
    ['credit-memos', 'invoices', final id] when int.tryParse(id) != null =>
      '/credit-memos',
    ['credit-memos', 'invoices', final id, 'memos', final memo]
        when int.tryParse(id) != null && int.tryParse(memo) != null =>
      '/credit-memos',
    // RON-407: a memo as its document.
    ['credit-memos', 'memos', final memo] when int.tryParse(memo) != null =>
      '/credit-memos',
    // RON-379: their records open as forms, with a FormPaneRoute.
    ['more', 'customers'] => '/more/customers',
    ['more', 'products-services'] => '/more/products-services',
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

/// The page of a list. On an expanded window it takes the left pane, and
/// [emptyTitle] with [emptyMessage] fill the right one until a record is
/// open. A tab root fades through from another tab; with [tabRoot] false it
/// opens like any other sub-screen (a list under Setup).
class ListPanePage extends Page<void> {
  const ListPanePage({
    required this.child,
    required this.emptyTitle,
    required this.emptyMessage,
    this.tabRoot = true,
    super.key,
  });

  final Widget child;
  final bool tabRoot;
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
  _DetailPaneRoute<dynamic>? get _detail {
    final next = _next;
    return next is _DetailPaneRoute<dynamic> && next._beside ? next : null;
  }

  /// Nothing is open once the record is gone. After the frame: the
  /// navigator is often building when it says so.
  void _close() => SchedulerBinding.instance.addPostFrameCallback((_) {
    if (isActive) _open.value = null;
  });

  @override
  void didChangeNext(Route<dynamic>? nextRoute) {
    _next = nextRoute;
    if (nextRoute is! _DetailPaneRoute<dynamic>) _close();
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
  ) {
    // A record beside the list doesn't replace it. What covers the record
    // covers the list too, so the two leave together.
    final covered = _twoPanes(context)
        ? _detail?.secondaryAnimation ?? secondaryAnimation
        : secondaryAnimation;
    return _page.tabRoot
        ? AppPageTransitions.fadeThrough(context, animation, covered, child)
        : Theme.of(context).pageTransitionsTheme.buildTransitions<void>(
            this,
            context,
            animation,
            covered,
            child,
          );
  }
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
  Route<void> createRoute(BuildContext context) => _DetailPageRoute(this);
}

class _DetailPageRoute extends _DetailPaneRoute<void> {
  _DetailPageRoute(DetailPanePage page) : super(settings: page);

  DetailPanePage get _page => settings as DetailPanePage;

  @override
  String get _location => _page.location;

  @override
  Widget _child(BuildContext context) => _page.child;
}

/// A record that is a form with its own app bar, opened over a
/// [ListPanePage] with `Navigator.push` and popping its result (RON-379). On
/// an expanded window it covers the right pane only; otherwise it is the
/// full-screen form a `MaterialPageRoute` gives.
class FormPaneRoute<T> extends _DetailPaneRoute<T> {
  FormPaneRoute({required this.location, required this.builder});

  /// A name for the record, for [isOpenBeside]. Not a path of the router.
  final String location;
  final WidgetBuilder builder;

  /// Whether the form has its list beside it at the window's present width.
  bool get isBesideList => _beside;

  @override
  String get _location => location;

  @override
  Widget _child(BuildContext context) => builder(context);
}

/// Whether [context] is in a form that has its list beside it: the list's
/// bar has the ←, so the form shows a close button.
bool isFormBesideList(BuildContext context) =>
    context.dependOnInheritedWidgetOfExactType<_BesideList>()?.beside ?? false;

class _BesideList extends InheritedWidget {
  const _BesideList({required this.beside, required super.child});

  final bool beside;

  @override
  bool updateShouldNotify(_BesideList old) => old.beside != beside;
}

abstract class _DetailPaneRoute<T> extends PageRoute<T>
    with MaterialRouteTransitionMixin<T> {
  _DetailPaneRoute({super.settings});

  String get _location;
  Widget _child(BuildContext context);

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
      _list?._open.value = _beside ? _location : null;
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
              child: _BesideList(
                beside: beside,
                child: ContentWidth(child: _child(context)),
              ),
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
