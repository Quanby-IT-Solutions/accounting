/// Forms whose save can be queued with no network (owner decision, 2026-12-14).
library;

import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// [actionAvailability] for an action that can be queued: being offline after
/// a resume does not turn it off (other failed checks still do).
ActionAvailability queueableAvailability(
  Access access,
  String capability,
  RevalidationState revalidation,
) => actionAvailability(
  access,
  capability,
  revalidation: revalidation.failure == ViewState.offline
      ? RevalidationState.idle
      : revalidation,
);
