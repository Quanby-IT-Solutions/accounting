import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// Shows [builder] only to an account the server lets read every company's
/// records (RON-368); anyone else sees denied and nothing is asked.
///
/// It listens on the container, not through `ref.watch`: a screen covered by
/// another one pauses its watches, and the records under it must go at once
/// too when access is lost.
class SystemAdminGate extends StatefulWidget {
  const SystemAdminGate({super.key, required this.builder});

  final WidgetBuilder builder;

  @override
  State<SystemAdminGate> createState() => _SystemAdminGateState();
}

class _SystemAdminGateState extends State<SystemAdminGate> {
  ProviderSubscription<bool>? _access;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _access ??= ProviderScope.containerOf(context, listen: false).listen(
      systemAccessProvider,
      (_, _) {
        if (mounted) setState(() {});
      },
    );
  }

  @override
  void dispose() {
    _access?.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _access!.read()
      ? Builder(builder: widget.builder)
      : const StateView(
          ViewState.denied,
          message: 'Your account can’t view system administration.',
        );
}

/// The tone of a server status word. The word and icon carry the meaning.
StatusTone systemStatusTone(String status) => switch (status) {
  'suspended' || 'locked' || 'deleted' => StatusTone.danger,
  'applicant' || 'submitted' => StatusTone.outlined,
  _ => statusToneFor(systemLabel(status)),
};
