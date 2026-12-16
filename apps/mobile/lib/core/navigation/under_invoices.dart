import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';

/// An offline page opened by its old `/more` path (RON-417): its place is the
/// Invoices tab, so Back goes there. The Offline Queue's own path opens the
/// tab itself, where its drafts now are.
///
/// Nothing changes for a user without the Invoices tab: their pages, with the
/// Offline Queue and its unsynced drafts, stay under Setup.
class UnderInvoices extends ConsumerWidget {
  const UnderInvoices({
    super.key,
    required this.isQueue,
    required this.pushed,
    required this.child,
  });

  final bool isQueue;

  /// Pushed over another screen, which Back then returns to.
  final bool pushed;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final access = ref.watch(accessProvider).value;
    if (access == null) {
      return isQueue ? const StateView(ViewState.loading) : child;
    }
    if (!access.can(Capability.invoiceRegisterView)) return child;
    if (isQueue) {
      // Only when it is the page on screen: a sub-page opened by its link
      // builds this one beneath it, and closing that one comes here.
      if (ModalRoute.of(context)?.isCurrent ?? true) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (context.mounted) context.go('/invoices');
        });
      }
      return const StateView(ViewState.loading);
    }
    if (pushed) return child;
    return PopScope<Object?>(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) context.go('/invoices');
      },
      child: child,
    );
  }
}
