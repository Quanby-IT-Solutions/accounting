// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'workspace_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(WorkspaceController)
const workspaceControllerProvider = WorkspaceControllerProvider._();

final class WorkspaceControllerProvider
    extends $AsyncNotifierProvider<WorkspaceController, WorkspaceStep> {
  const WorkspaceControllerProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'workspaceControllerProvider',
        isAutoDispose: false,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$workspaceControllerHash();

  @$internal
  @override
  WorkspaceController create() => WorkspaceController();
}

String _$workspaceControllerHash() =>
    r'0f82c91e88f1bcaead1131c69b24f21db4247626';

abstract class _$WorkspaceController extends $AsyncNotifier<WorkspaceStep> {
  FutureOr<WorkspaceStep> build();
  @$mustCallSuper
  @override
  void runBuild() {
    final created = build();
    final ref = this.ref as $Ref<AsyncValue<WorkspaceStep>, WorkspaceStep>;
    final element =
        ref.element
            as $ClassProviderElement<
              AnyNotifier<AsyncValue<WorkspaceStep>, WorkspaceStep>,
              AsyncValue<WorkspaceStep>,
              Object?,
              Object?
            >;
    element.handleValue(ref, created);
  }
}

/// The resolved workspace, or `null` while none is.

@ProviderFor(currentWorkspace)
const currentWorkspaceProvider = CurrentWorkspaceProvider._();

/// The resolved workspace, or `null` while none is.

final class CurrentWorkspaceProvider
    extends $FunctionalProvider<Workspace?, Workspace?, Workspace?>
    with $Provider<Workspace?> {
  /// The resolved workspace, or `null` while none is.
  const CurrentWorkspaceProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'currentWorkspaceProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$currentWorkspaceHash();

  @$internal
  @override
  $ProviderElement<Workspace?> $createElement($ProviderPointer pointer) =>
      $ProviderElement(pointer);

  @override
  Workspace? create(Ref ref) {
    return currentWorkspace(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(Workspace? value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<Workspace?>(value),
    );
  }
}

String _$currentWorkspaceHash() => r'204eb9469023e87a65e7c5f331361ef605d78b54';
