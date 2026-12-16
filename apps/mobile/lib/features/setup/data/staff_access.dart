/// Page grants and branch assignment of one staff member (SET-10, M23).
///
/// The pages mirror `packages/contracts/src/app-routes.ts`
/// (`ACCOUNTANT_APP_ROUTE_PATHS`): the only pages staff can be granted. The
/// administrator-only pages are not offered, and the server rejects them.
library;

/// Always granted to every account.
const dashboardPage = '/dashboard';

class StaffPage {
  const StaffPage(this.route, this.label);

  final String route;
  final String label;
}

/// The grantable pages under their web categories, in the web's order.
const staffPageGroups = <(String, List<StaffPage>)>[
  (
    'Workspace',
    [
      StaffPage(dashboardPage, 'Dashboard'),
      StaffPage('/account', 'My Account'),
      // Added with the electronic-invoicing merge (2026-12-13): the server
      // opens these two to every account, and lists them as staff pages.
      StaffPage('/accounting/support-tickets', 'Support'),
      StaffPage('/accounting/service-notices', 'Service Notices'),
      StaffPage('/accounting', 'Accounting'),
    ],
  ),
  (
    'Setup',
    [
      StaffPage('/accounting/invoice-setup', 'Invoice Setup'),
      StaffPage('/accounting/tax-configuration', 'Tax Configuration'),
      StaffPage('/accounting/products-services', 'Products and Services'),
      StaffPage('/accounting/customers', 'Customers'),
      StaffPage('/accounting/pos-terminals', 'POS Terminals'),
    ],
  ),
  (
    'Sales',
    [
      StaffPage('/accounting/receipt-template', 'Invoice Template'),
      StaffPage('/accounting/sales-invoice', 'Invoice'),
      StaffPage('/accounting/credit-memo', 'Credit Memo'),
    ],
  ),
  (
    'Books of Accounts',
    [
      StaffPage(
        '/accounting/manual-invoices',
        'Manual Invoices During Downtime',
      ),
      StaffPage(
        '/accounting/offline-official-numbers',
        'Offline Official Numbers',
      ),
      StaffPage(
        '/accounting/offline-reconciliation',
        'Offline Invoice Reconciliation',
      ),
    ],
  ),
  (
    'Reports',
    [
      StaffPage(
        '/accounting/reports/invoices-issued-during-downtime',
        'Invoices Issued During Downtime (Offline)',
      ),
      // RON-364: the grant of the Accounting Audit Trail.
      StaffPage('/accounting/audit-trail', 'Audit Trail'),
    ],
  ),
  (
    'Accounting Extensions',
    [
      StaffPage(
        '/accounting/sales-invoice-official-receipt',
        'Sales Invoice / Official Receipt',
      ),
    ],
  ),
];

/// The web's "Find a page or category": the groups with their matching
/// pages; a group with none is left out.
List<(String, List<StaffPage>)> findStaffPages(String search) {
  final query = search.trim().toLowerCase();
  return [
    for (final (category, pages) in staffPageGroups)
      if ([
            for (final page in pages)
              if ('${page.label} $category'.toLowerCase().contains(query)) page,
          ]
          case final found when found.isNotEmpty)
        (category, found),
  ];
}

/// Every page the checklist offers ("Select all").
final allStaffPages = <String>{
  for (final (_, pages) in staffPageGroups)
    for (final page in pages) page.route,
};

/// The `users.update` body for a new page selection and branch: only what
/// changed, because the server signs the person out on a real change. A grant
/// the checklist does not show stays in the list as it was.
Map<String, Object?> staffAccessChanges({
  required Iterable<String> savedPages,
  required Iterable<String> pages,
  required int? savedBranchId,
  required int? branchId,
}) {
  final before = savedPages.toSet();
  final after = {dashboardPage, ...pages};
  return {
    if (before.length != after.length || !before.containsAll(after))
      'allowedRoutes': after.toList(),
    if (branchId != null && branchId != savedBranchId) 'branchId': branchId,
  };
}
