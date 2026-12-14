// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'invoice_draft_edit_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
/// checked against the current workspace and what the editor can show.

@ProviderFor(editableDraft)
const editableDraftProvider = EditableDraftFamily._();

/// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
/// checked against the current workspace and what the editor can show.

final class EditableDraftProvider
    extends
        $FunctionalProvider<
          AsyncValue<DraftEditLoad>,
          DraftEditLoad,
          FutureOr<DraftEditLoad>
        >
    with $FutureModifier<DraftEditLoad>, $FutureProvider<DraftEditLoad> {
  /// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
  /// checked against the current workspace and what the editor can show.
  const EditableDraftProvider._({
    required EditableDraftFamily super.from,
    required int super.argument,
  }) : super(
         retry: _noRetry,
         name: r'editableDraftProvider',
         isAutoDispose: true,
         dependencies: null,
         $allTransitiveDependencies: null,
       );

  @override
  String debugGetCreateSourceHash() => _$editableDraftHash();

  @override
  String toString() {
    return r'editableDraftProvider'
        ''
        '($argument)';
  }

  @$internal
  @override
  $FutureProviderElement<DraftEditLoad> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<DraftEditLoad> create(Ref ref) {
    final argument = this.argument as int;
    return editableDraft(ref, argument);
  }

  @override
  bool operator ==(Object other) {
    return other is EditableDraftProvider && other.argument == argument;
  }

  @override
  int get hashCode {
    return argument.hashCode;
  }
}

String _$editableDraftHash() => r'4de4c9b2a6389769cd738d82e8078e875ee1c0b1';

/// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
/// checked against the current workspace and what the editor can show.

final class EditableDraftFamily extends $Family
    with $FunctionalFamilyOverride<FutureOr<DraftEditLoad>, int> {
  const EditableDraftFamily._()
    : super(
        retry: _noRetry,
        name: r'editableDraftProvider',
        dependencies: null,
        $allTransitiveDependencies: null,
        isAutoDispose: true,
      );

  /// INV-8: the saved invoice [id], loaded fresh for `/invoices/:id/edit`,
  /// checked against the current workspace and what the editor can show.

  EditableDraftProvider call(int id) =>
      EditableDraftProvider._(argument: id, from: this);

  @override
  String toString() => r'editableDraftProvider';
}
