import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/admin_write.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/presentation/admin_form.dart';
import 'package:mobile/features/admin/presentation/admin_widgets.dart';
import 'package:mobile/features/support/data/service_notices.dart';
import 'package:mobile/features/support/data/support_tickets.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// RON-322: the platform administrator's forms on the Support and Service
/// Notices screens, shown only where the server's list says so.

/// Keeps one intent's key while its answer is unknown, across reopenings.
final _platformWritesProvider = Provider<AdminWrites>((ref) => AdminWrites());

class EditSupportContactsButton extends ConsumerWidget {
  const EditSupportContactsButton({
    super.key,
    required this.contacts,
    required this.enabled,
    required this.onSaved,
  });

  final SupportContacts contacts;
  final bool enabled;
  final VoidCallback onSaved;

  Future<void> _edit(BuildContext context, WidgetRef ref) async {
    final writes = ref.read(_platformWritesProvider);
    final repository = ref.read(platformAdminRepositoryProvider);
    final saved = await showAdminForm(
      context,
      title: 'Support contacts',
      action: 'Save contacts',
      fields: [
        AdminField(
          'channels',
          'Contact channels',
          kind: AdminFieldKind.multiline,
          maxLength: 500,
          optional: true,
          initial: contacts.channels,
        ),
        AdminField(
          'hours',
          'Support hours',
          maxLength: 300,
          optional: true,
          initial: contacts.hours,
        ),
        AdminField(
          'escalation',
          'Escalation',
          kind: AdminFieldKind.multiline,
          maxLength: 500,
          optional: true,
          initial: contacts.escalation,
        ),
      ],
      submit: (values) async {
        // An emptied field is saved blank, as on the web.
        final body = {
          for (final key in ['channels', 'hours', 'escalation'])
            key: values[key] ?? '',
        };
        final outcome = await writes.send(
          WriteOperation.supportContacts,
          body,
          (options) => repository.saveContacts(body, options),
        );
        return outcome == AdminWriteOutcome.done
            ? null
            : adminFailureMessage(outcome);
      },
    );
    if (!context.mounted) return;
    if (saved) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Support contacts saved.')));
    }
    onSaved();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: const EdgeInsets.only(top: AppSpacing.s8),
    child: Align(
      alignment: AlignmentDirectional.centerStart,
      child: AdminAction(
        label: 'Edit contacts',
        icon: Icons.edit_outlined,
        onPressed: enabled ? () => _edit(context, ref) : null,
      ),
    ),
  );
}

class PublishNoticeButton extends ConsumerWidget {
  const PublishNoticeButton({
    super.key,
    required this.enabled,
    required this.onChanged,
  });

  final bool enabled;
  final VoidCallback onChanged;

  Future<void> _publish(BuildContext context, WidgetRef ref) async {
    final writes = ref.read(_platformWritesProvider);
    final repository = ref.read(platformAdminRepositoryProvider);
    final published = await showAdminForm(
      context,
      title: 'Publish a notice',
      action: 'Publish notice',
      fields: const [
        AdminField(
          'kind',
          'Category',
          kind: AdminFieldKind.choice,
          options: serviceNoticeKindLabels,
        ),
        AdminField('title', 'Title', maxLength: 160),
        AdminField(
          'body',
          'Message',
          kind: AdminFieldKind.multiline,
          maxLength: 4000,
        ),
      ],
      submit: (values) async {
        final outcome = await writes.send(
          WriteOperation.noticePublish,
          values,
          (options) => repository.post('/service-notices', {
            ...values,
            'requestId': options.extra![idempotencyKeyExtra],
          }, options),
        );
        return outcome == AdminWriteOutcome.done
            ? null
            : adminFailureMessage(outcome);
      },
    );
    if (!context.mounted) return;
    if (published) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Notice published in this workspace.')),
      );
    }
    onChanged();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Align(
    alignment: AlignmentDirectional.centerStart,
    child: AdminAction(
      label: 'Publish notice',
      icon: Icons.campaign_outlined,
      onPressed: enabled ? () => _publish(context, ref) : null,
    ),
  );
}

class WithdrawNoticeButton extends ConsumerWidget {
  const WithdrawNoticeButton({
    super.key,
    required this.noticeId,
    required this.enabled,
    required this.onChanged,
  });

  final String noticeId;
  final bool enabled;
  final VoidCallback onChanged;

  Future<void> _withdraw(BuildContext context, WidgetRef ref) async {
    final writes = ref.read(_platformWritesProvider);
    final repository = ref.read(platformAdminRepositoryProvider);
    final confirmed = await confirmAdminAction(
      context,
      title: 'Withdraw notice?',
      message: 'This notice will no longer be shown as active.',
      action: 'Withdraw',
    );
    if (!confirmed || !context.mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    final outcome = await writes.send(
      WriteOperation.noticeWithdraw,
      {'id': noticeId},
      (options) =>
          repository.post('/service-notices/$noticeId/withdraw', null, options),
    );
    messenger.showSnackBar(
      SnackBar(
        content: Text(
          outcome == AdminWriteOutcome.done
              ? 'Notice withdrawn.'
              : adminFailureMessage(outcome),
        ),
      ),
    );
    if (context.mounted) onChanged();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => Padding(
    padding: const EdgeInsets.fromLTRB(
      AppSpacing.s16,
      0,
      AppSpacing.s16,
      AppSpacing.s12,
    ),
    child: Align(
      alignment: AlignmentDirectional.centerStart,
      child: AdminAction(
        label: 'Withdraw',
        icon: Icons.remove_circle_outline,
        onPressed: enabled ? () => _withdraw(context, ref) : null,
      ),
    ),
  );
}
