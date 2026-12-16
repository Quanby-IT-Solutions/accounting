/// What screens need to know to work offline without the user doing anything
/// (owner decision, 2026-12-14).
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/offline/presentation/offline_preparation_screen.dart';
import 'package:mobile/services/api/connection_monitor.dart';

/// The automatic preparer (`OfflineSyncHost`): not running, running, or its
/// last try failed (only then is a manual retry offered).
enum AutoPreparation { off, on, failed }

class AutoPreparationStatus extends Notifier<AutoPreparation> {
  @override
  AutoPreparation build() => AutoPreparation.off;

  void set(AutoPreparation value) => state = value;
}

final autoPreparationProvider =
    NotifierProvider<AutoPreparationStatus, AutoPreparation>(
      AutoPreparationStatus.new,
    );

/// The last request got no answer (null, nothing asked yet, is not offline).
class ServerUnreachable extends Notifier<bool> {
  @override
  bool build() {
    void changed() => state = connectionMonitor.value == false;
    connectionMonitor.addListener(changed);
    ref.onDispose(() => connectionMonitor.removeListener(changed));
    return connectionMonitor.value == false;
  }
}

final serverUnreachableProvider = NotifierProvider<ServerUnreachable, bool>(
  ServerUnreachable.new,
);

const newInvoiceRoute = '/invoices/new';

/// "New invoice" with no connection opens the offline draft form, so a live
/// offline lease turns it on whatever setup or the resume check last said.
/// Online, [availability] stands.
ActionAvailability withOfflineCapture(
  WidgetRef ref,
  String? route,
  ActionAvailability availability,
) {
  if (route != newInvoiceRoute ||
      availability == ActionAvailability.hidden ||
      availability == ActionAvailability.enabled ||
      !ref.watch(serverUnreachableProvider)) {
    return availability;
  }
  return ref.watch(offlineCaptureReadyProvider)
      ? ActionAvailability.enabled
      : availability;
}
