import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/features/security/presentation/widgets/security_section.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/app_styles.dart';

/// [SecuritySection] on its own route, inside the shell (ACC-7). A deep link
/// without `account.profile.manage` shows the denied state.
class SecurityScreen extends ConsumerWidget {
  const SecurityScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) return const StateView(ViewState.loading);
    if (!access.can(Capability.accountProfileManage)) {
      return const StateView(ViewState.denied);
    }
    // Every card stays built, so typed values survive scrolling.
    return SingleChildScrollView(
      padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
      child: const SecuritySection(),
    );
  }
}
