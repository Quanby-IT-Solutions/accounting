import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_admin_routes.dart';
import 'package:mobile/features/admin/presentation/system_directory.dart';
import 'package:mobile/shared/widgets/lists/entity_row_tile.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';

/// RON-368: every company workspace on the system, view only.
class SystemCompaniesScreen extends StatelessWidget {
  const SystemCompaniesScreen({super.key});

  @override
  Widget build(BuildContext context) => SystemDirectory(
    list: 'companies',
    description: 'Every company workspace on the system.',
    searchLabel: 'Search companies',
    searchHint: 'Name or TIN',
    emptyMessage: 'No companies yet.',
    recordTitle: 'Company',
    row: (item) => (
      title: systemText(item, 'legalName'),
      subtitle: '${formatCount(item['invoiceCount']! as int)} issued',
      thirdLine: null,
      status: '${item['workspaceStatus']}',
      amount: null,
    ),
    details: _details,
  );
}

List<Widget> _details(BuildContext context, Json item) {
  // The company's own records, as the web's links.
  final links = [
    for (final page in systemPages)
      if (_linkLabel(page, item) case final label?)
        EntityRowTile(
          icon: page.icon,
          title: label,
          showChevron: true,
          semanticsLabel: label,
          onTap: () => context.push(
            Uri(
              path: systemPagePath(page.segment),
              queryParameters: {'company': '${item['id']}'},
            ).toString(),
          ),
        ),
  ];
  return [
    SystemRecordHeading(
      systemText(item, 'legalName'),
      description: item['tradeName'] as String?,
    ),
    SystemFacts(
      status: ('Workspace', '${item['workspaceStatus']}'),
      [
        ('Setup', systemLabel(item['setupStatus'])),
        ('TIN', systemText(item, 'tin')),
        ('Branch code', systemText(item, 'branchCode')),
        ('Revenue District Office', systemText(item, 'rdoCode')),
        ('Registered address', systemText(item, 'businessAddress')),
        ('Email', systemText(item, 'registeredEmail')),
        ('Phone', systemText(item, 'registeredPhone')),
        ('Created', systemInstant(item['createdAt'])),
      ],
    ),
    if (links.isNotEmpty) ...[
      const SizedBox(height: AppSpacing.s24),
      GroupedListCard(children: links),
    ],
  ];
}

String? _linkLabel(SystemPage page, Json item) => switch (page.segment) {
  'companies' => null,
  'invoices' =>
    'Invoices (${formatCount(item['invoiceCount']! as int)} issued)',
  'users' => 'Users (${formatCount(item['userCount']! as int)})',
  _ => page.title,
};
