import 'package:flutter/material.dart';
import 'package:mobile/features/admin/data/system_admin.dart';
import 'package:mobile/features/admin/presentation/system_directory.dart';

/// RON-368: the customers saved by every company, view only.
class SystemCustomersScreen extends StatelessWidget {
  const SystemCustomersScreen({super.key, this.companyId});

  final String? companyId;

  @override
  Widget build(BuildContext context) => SystemDirectory(
    list: 'customers',
    companyId: companyId,
    description: 'Customers saved by every company.',
    searchLabel: 'Search customers',
    searchHint: 'Name, TIN, email or company',
    emptyMessage: 'No customers here yet.',
    recordTitle: 'Customer',
    row: (item) => (
      title: systemText(item, 'name'),
      subtitle: systemText(item, 'companyName'),
      thirdLine: null,
      status: item['isActive'] == true ? 'active' : 'inactive',
      amount: null,
    ),
    details: (_, item) => [
      SystemRecordHeading(
        systemText(item, 'name'),
        description: systemText(item, 'companyName'),
      ),
      SystemFacts([
        ('Customer number', systemText(item, 'customerNo')),
        ('Type', systemLabel(item['type'])),
        ('TIN', systemText(item, 'tin')),
        ('Email', systemText(item, 'email')),
        ('Phone', systemText(item, 'phone')),
        ('Address', systemText(item, 'address')),
        ('Added', systemInstant(item['createdAt'])),
      ]),
    ],
  );
}
