// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'pos_terminals_provider.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning
/// The current workspace's terminals and branches, fresh from the server. A
/// switch starts from loading, so another company's terminals are never shown
/// (P03).

@ProviderFor(terminalRegistry)
const terminalRegistryProvider = TerminalRegistryProvider._();

/// The current workspace's terminals and branches, fresh from the server. A
/// switch starts from loading, so another company's terminals are never shown
/// (P03).

final class TerminalRegistryProvider
    extends
        $FunctionalProvider<
          AsyncValue<TerminalRegistry>,
          TerminalRegistry,
          FutureOr<TerminalRegistry>
        >
    with $FutureModifier<TerminalRegistry>, $FutureProvider<TerminalRegistry> {
  /// The current workspace's terminals and branches, fresh from the server. A
  /// switch starts from loading, so another company's terminals are never shown
  /// (P03).
  const TerminalRegistryProvider._()
    : super(
        from: null,
        argument: null,
        retry: _noRetry,
        name: r'terminalRegistryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$terminalRegistryHash();

  @$internal
  @override
  $FutureProviderElement<TerminalRegistry> $createElement(
    $ProviderPointer pointer,
  ) => $FutureProviderElement(pointer);

  @override
  FutureOr<TerminalRegistry> create(Ref ref) {
    return terminalRegistry(ref);
  }
}

String _$terminalRegistryHash() => r'c9833988ffb3d9ed260c57747dd487a60f2eebca';
