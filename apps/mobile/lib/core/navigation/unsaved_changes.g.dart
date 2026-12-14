// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'unsaved_changes.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// Forms that hold unsaved input (WSP-1, RF-2 "close forms").
///
/// A form calls [mark] when its input changes and [clear] when it saves or
/// closes. A workspace switch asks before discarding them, then calls
/// [discardAll]; the forms close because the shell leaves them.

@ProviderFor(UnsavedChanges)
const unsavedChangesProvider = UnsavedChangesProvider._();

/// Forms that hold unsaved input (WSP-1, RF-2 "close forms").
///
/// A form calls [mark] when its input changes and [clear] when it saves or
/// closes. A workspace switch asks before discarding them, then calls
/// [discardAll]; the forms close because the shell leaves them.
final class UnsavedChangesProvider
    extends $NotifierProvider<UnsavedChanges, Set<Object>> {
  /// Forms that hold unsaved input (WSP-1, RF-2 "close forms").
  ///
  /// A form calls [mark] when its input changes and [clear] when it saves or
  /// closes. A workspace switch asks before discarding them, then calls
  /// [discardAll]; the forms close because the shell leaves them.
  const UnsavedChangesProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'unsavedChangesProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$unsavedChangesHash();

  @$internal
  @override
  UnsavedChanges create() => UnsavedChanges();

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Set<Object> value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<Set<Object>>(value),
    );
  }
}

String _$unsavedChangesHash() => r'3229d9063c2ca4765ad5d6201830bb75af0204c0';

/// Forms that hold unsaved input (WSP-1, RF-2 "close forms").
///
/// A form calls [mark] when its input changes and [clear] when it saves or
/// closes. A workspace switch asks before discarding them, then calls
/// [discardAll]; the forms close because the shell leaves them.

abstract class _$UnsavedChanges extends $Notifier<Set<Object>> {
  Set<Object> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<Set<Object>, Set<Object>>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<Set<Object>, Set<Object>>,
              Set<Object>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}
