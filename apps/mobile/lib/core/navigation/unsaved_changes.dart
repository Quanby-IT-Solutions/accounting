import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'unsaved_changes.g.dart';

/// Forms that hold unsaved input (WSP-1, RF-2 "close forms").
///
/// A form calls [mark] when its input changes and [clear] when it saves or
/// closes. A workspace switch asks before discarding them, then calls
/// [discardAll]; the forms close because the shell leaves them.
@Riverpod(keepAlive: true)
class UnsavedChanges extends _$UnsavedChanges {
  @override
  Set<Object> build() => const {};

  void mark(Object form) {
    if (!state.contains(form)) state = {...state, form};
  }

  void clear(Object form) {
    if (state.contains(form)) state = {...state}..remove(form);
  }

  void discardAll() => state = const {};
}
