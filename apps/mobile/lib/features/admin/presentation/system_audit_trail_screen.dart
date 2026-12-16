import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_directory.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// RON-368: who did what across every company, view only. It is not the
/// company's own audit trail (`/more/audit-trail`).
class SystemAuditTrailScreen extends StatelessWidget {
  const SystemAuditTrailScreen({super.key, this.companyId});

  final String? companyId;

  @override
  Widget build(BuildContext context) => SystemDirectory(
    list: 'audit-trail',
    companyId: companyId,
    description:
        'Who did what across every company, newest first. '
        'Entries can’t be edited.',
    searchLabel: 'Search activity',
    searchHint: 'Activity, person or company',
    emptyMessage: 'No activity here yet.',
    recordTitle: 'Activity',
    row: (item) => (
      title: systemActivity(item),
      subtitle: _person(item),
      thirdLine: systemInstant(item['createdAt']),
      status: null,
      amount: null,
    ),
    details: _details,
  );
}

String _person(Json item) => item['userName'] as String? ?? 'System';

List<Widget> _details(BuildContext context, Json item) {
  final before = item['oldValues'] as Map?;
  final after = item['newValues'] as Map?;
  final fields = {...?before?.keys, ...?after?.keys}.cast<String>().toList()
    ..sort();
  final record = [
    item['entityName'],
    item['entityId'],
  ].where((part) => part != null && part != '').join(' · ');
  return [
    SystemRecordHeading(
      systemActivity(item),
      description: systemInstant(item['createdAt']),
    ),
    SystemFacts([
      ('Person', _person(item)),
      ('Company', systemText(item, 'companyName')),
      ('Branch', systemText(item, 'branchName')),
      ('Action', systemLabel(item['action'])),
      ('Module', systemLabel(item['module'])),
      ('Record', record.isEmpty ? systemNoValue : record),
      ('IP address', systemText(item, 'ipAddress')),
    ]),
    if (fields.isNotEmpty) ...[
      const SizedBox(height: AppSpacing.s24),
      GroupedListCard(
        title: 'Recorded values',
        children: [
          for (final field in fields)
            _Change(
              field,
              before: before == null ? null : _value(before[field]),
              after: _value(after?[field]),
            ),
        ],
      ),
    ],
  ];
}

/// The server masks these values; they are shown as they come.
String _value(Object? value) => switch (value) {
  null || '' => systemNoValue,
  final String text => text,
  _ => jsonEncode(value),
};

class _Change extends StatelessWidget {
  const _Change(this.field, {required this.before, required this.after});

  final String field;

  /// Null when the entry recorded no earlier values.
  final String? before;
  final String after;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: AppSpacing.s16,
          vertical: AppSpacing.s12,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(field, style: AppTypography.helper(theme)),
            const SizedBox(height: AppSpacing.s4),
            if (before != null) Text('Before: $before'),
            Text(before == null ? after : 'After: $after'),
          ],
        ),
      ),
    );
  }
}
