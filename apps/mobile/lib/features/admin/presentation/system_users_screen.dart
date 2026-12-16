import 'package:flutter/material.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_directory.dart';

/// RON-368: everyone with an account, view only. The access shown is the
/// server's word for the record; it unlocks nothing here (PRD D6).
class SystemUsersScreen extends StatelessWidget {
  const SystemUsersScreen({super.key, this.companyId});

  final String? companyId;

  @override
  Widget build(BuildContext context) => SystemDirectory(
    list: 'users',
    companyId: companyId,
    description: 'Everyone with an account, including applicants.',
    searchLabel: 'Search users',
    searchHint: 'Name, email or company',
    emptyMessage: 'No users here yet.',
    recordTitle: 'User',
    row: (item) => (
      title: systemText(item, 'name'),
      subtitle: systemText(item, 'companyName'),
      thirdLine: null,
      status: '${item['status']}',
      amount: null,
    ),
    details: (_, item) => [
      SystemRecordHeading(
        systemText(item, 'name'),
        description: systemText(item, 'email'),
      ),
      SystemFacts(
        status: ('Status', '${item['status']}'),
        [
          ('Role', systemRoleLabel(item['access'])),
          ('Company', systemText(item, 'companyName')),
          ('Branch', systemText(item, 'branchName')),
          ('Email verified', item['emailVerified'] == true ? 'Yes' : 'No'),
          (
            'Two-factor sign-in',
            item['twoFactorEnabled'] == true ? 'On' : 'Off',
          ),
          ('Last sign-in', systemInstant(item['lastLoginAt'])),
          ('Account created', systemInstant(item['createdAt'])),
        ],
      ),
    ],
  );
}
