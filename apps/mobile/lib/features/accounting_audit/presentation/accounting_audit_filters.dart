import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/accounting_audit/data/accounting_audit.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

class AccountingAuditFilterSelection extends Notifier<AccountingAuditFilters> {
  @override
  AccountingAuditFilters build() {
    ref.watch(currentWorkspaceProvider);
    return const AccountingAuditFilters();
  }

  void apply(AccountingAuditFilters filters) => state = filters;
}

final accountingAuditFiltersProvider =
    NotifierProvider.autoDispose<
      AccountingAuditFilterSelection,
      AccountingAuditFilters
    >(AccountingAuditFilterSelection.new);

final filteredAccountingAuditRepositoryProvider = Provider.autoDispose((ref) {
  final repository = ref.watch(accountingAuditRepositoryProvider);
  final filters = ref.watch(accountingAuditFiltersProvider);
  return filters.isEmpty ? repository : repository.withFilters(filters);
});

class AccountingAuditFilterButton extends ConsumerWidget {
  const AccountingAuditFilterButton({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final filters = ref.watch(accountingAuditFiltersProvider);
    return OutlinedButton.icon(
      icon: const Icon(Icons.filter_list),
      label: Text(filters.isEmpty ? 'Filters' : 'Filters applied'),
      onPressed: () async {
        final workspace = ref.read(currentWorkspaceProvider);
        final selection = await showDialog<AccountingAuditFilters>(
          context: context,
          builder: (_) => _FilterDialog(filters),
        );
        if (!context.mounted ||
            selection == null ||
            ref.read(currentWorkspaceProvider) != workspace) {
          return;
        }
        ref.read(accountingAuditFiltersProvider.notifier).apply(selection);
      },
    );
  }
}

class _FilterDialog extends StatefulWidget {
  const _FilterDialog(this.filters);

  final AccountingAuditFilters filters;

  @override
  State<_FilterDialog> createState() => _FilterDialogState();
}

class _FilterDialogState extends State<_FilterDialog> {
  final _form = GlobalKey<FormState>();
  late BusinessDate? _from = widget.filters.from;
  late BusinessDate? _to = widget.filters.to;
  late String _buyer = widget.filters.buyer;
  late String _invoiceNo = widget.filters.invoiceNo;
  late String _tin = widget.filters.tin;

  Future<void> _pickDate({required bool from}) async {
    final today = BusinessDate.todayInManila().toUtcMidnight();
    final first = from
        ? DateTime.utc(1900)
        : _from?.toUtcMidnight() ?? DateTime.utc(1900);
    final last = from ? _to?.toUtcMidnight() ?? today : today;
    final value = (from ? _from : _to)?.toUtcMidnight() ?? last;
    final picked = await showDatePicker(
      context: context,
      initialDate: value,
      currentDate: today,
      firstDate: first,
      lastDate: last,
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (from) {
        _from = BusinessDate.fromPicked(picked);
      } else {
        _to = BusinessDate.fromPicked(picked);
      }
    });
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Audit trail filters'),
    scrollable: true,
    content: Form(
      key: _form,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextButton.icon(
            onPressed: () => _pickDate(from: true),
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text('From: ${_from?.label ?? 'Any date'}'),
          ),
          TextButton.icon(
            onPressed: () => _pickDate(from: false),
            icon: const Icon(Icons.calendar_today_outlined),
            label: Text('To: ${_to?.label ?? 'Any date'}'),
          ),
          TextFormField(
            decoration: const InputDecoration(labelText: 'Buyer'),
            initialValue: _buyer,
            maxLength: 200,
            onSaved: (value) => _buyer = value?.trim() ?? '',
          ),
          const SizedBox(height: AppSpacing.s8),
          TextFormField(
            decoration: const InputDecoration(labelText: 'Invoice number'),
            initialValue: _invoiceNo,
            maxLength: 128,
            onSaved: (value) => _invoiceNo = value?.trim() ?? '',
          ),
          const SizedBox(height: AppSpacing.s8),
          TextFormField(
            decoration: const InputDecoration(labelText: 'Buyer TIN'),
            initialValue: _tin,
            maxLength: 24,
            validator: (value) {
              final tin = value?.trim() ?? '';
              return tin.isEmpty || RegExp(r'^\d(?:[\d -]*\d)?$').hasMatch(tin)
                  ? null
                  : 'Use digits, spaces or hyphens.';
            },
            onSaved: (value) => _tin = value?.trim() ?? '',
          ),
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context, const AccountingAuditFilters()),
        child: const Text('Clear filters'),
      ),
      FilledButton(
        onPressed: () {
          final form = _form.currentState!;
          if (!form.validate()) return;
          form.save();
          Navigator.pop(
            context,
            AccountingAuditFilters(
              from: _from,
              to: _to,
              buyer: _buyer,
              invoiceNo: _invoiceNo,
              tin: _tin,
            ),
          );
        },
        child: const Text('Apply filters'),
      ),
    ],
  );
}
