// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'pos_terminals.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// ignore_for_file: type=lint, type=warning

@ProviderFor(terminalRepository)
const terminalRepositoryProvider = TerminalRepositoryProvider._();

final class TerminalRepositoryProvider
    extends
        $FunctionalProvider<
          TerminalRepository,
          TerminalRepository,
          TerminalRepository
        >
    with $Provider<TerminalRepository> {
  const TerminalRepositoryProvider._()
    : super(
        from: null,
        argument: null,
        retry: null,
        name: r'terminalRepositoryProvider',
        isAutoDispose: true,
        dependencies: null,
        $allTransitiveDependencies: null,
      );

  @override
  String debugGetCreateSourceHash() => _$terminalRepositoryHash();

  @$internal
  @override
  $ProviderElement<TerminalRepository> $createElement(
    $ProviderPointer pointer,
  ) => $ProviderElement(pointer);

  @override
  TerminalRepository create(Ref ref) {
    return terminalRepository(ref);
  }

  /// {@macro riverpod.override_with_value}
  Override overrideWithValue(TerminalRepository value) {
    return $ProviderOverride(
      origin: this,
      providerOverride: $SyncValueProvider<TerminalRepository>(value),
    );
  }
}

String _$terminalRepositoryHash() =>
    r'f2c5ffe624879a3b48c1dae8f39d6a395d87b6e0';
