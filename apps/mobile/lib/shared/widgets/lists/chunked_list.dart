/// Client-side chunking for full-array lists (list UX spec, section 3.4):
/// keeps the whole list in memory and reveals it [chunkSize] rows at a
/// time. The visible count goes back to one chunk when the reset key
/// (search, filter, tab) changes, or on [reset] (pull to refresh).
class ChunkedList<T> {
  ChunkedList({this.chunkSize = 25}) : _visible = chunkSize;

  final int chunkSize;
  List<T> _all = const [];
  int _visible;
  Object? _resetKey;
  bool _keySet = false;

  /// Sets the full (already filtered) list. A new [resetKey] starts again
  /// from the first chunk.
  void update(List<T> all, {Object? resetKey}) {
    if (!_keySet || resetKey != _resetKey) {
      _resetKey = resetKey;
      _keySet = true;
      _visible = chunkSize;
    }
    _all = all;
  }

  /// Back to the first chunk.
  void reset() => _visible = chunkSize;

  /// Reveals the next chunk. Returns whether anything new is shown.
  bool showMore() {
    if (!hasMore) return false;
    _visible += chunkSize;
    return true;
  }

  int get total => _all.length;
  int get visibleCount => _visible < _all.length ? _visible : _all.length;
  bool get hasMore => _visible < _all.length;
  List<T> get visible => _all.take(visibleCount).toList(growable: false);
}
