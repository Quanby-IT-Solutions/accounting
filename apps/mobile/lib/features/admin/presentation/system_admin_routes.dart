import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile/features/admin/presentation/system_audit_trail_screen.dart';
import 'package:mobile/features/admin/presentation/system_companies_screen.dart';
import 'package:mobile/features/admin/presentation/system_customers_screen.dart';
import 'package:mobile/features/admin/presentation/system_invoices_screen.dart';
import 'package:mobile/features/admin/presentation/system_overview_screen.dart';
import 'package:mobile/features/admin/presentation/system_users_screen.dart';

/// The dedicated reviewer's first screen, which holds every other one of
/// theirs (`AppRoutes.onboardingReview`).
const systemReviewPath = '/onboarding-review';

/// RON-368: the system administration pages. They sit under the reviewer's
/// screens because only those accounts may read them, and the router keeps
/// those accounts there.
const systemAdminPath = '$systemReviewPath/system';

typedef SystemPage = ({
  String segment,
  String title,
  IconData icon,
  Widget Function(String? companyId) screen,
});

/// The record pages, in the web's menu order.
final systemPages = <SystemPage>[
  (
    segment: 'companies',
    title: 'Companies',
    icon: Icons.business_outlined,
    screen: (_) => const SystemCompaniesScreen(),
  ),
  (
    segment: 'invoices',
    title: 'Invoices',
    icon: Icons.receipt_long_outlined,
    screen: (company) => SystemInvoicesScreen(companyId: company),
  ),
  (
    segment: 'customers',
    title: 'Customers',
    icon: Icons.people_outline,
    screen: (company) => SystemCustomersScreen(companyId: company),
  ),
  (
    segment: 'users',
    title: 'Users',
    icon: Icons.group_outlined,
    screen: (company) => SystemUsersScreen(companyId: company),
  ),
  // Not the company's own audit trail (RON-360, RON-364).
  (
    segment: 'activity',
    title: 'System audit trail',
    icon: Icons.history,
    screen: (company) => SystemAuditTrailScreen(companyId: company),
  ),
];

/// The path of a record page.
String systemPagePath(String segment) => '$systemAdminPath/$segment';

/// The overview and the record pages, relative to [systemReviewPath].
/// `?company=` shows one company only, as the web's links do.
GoRoute systemAdminRoute(Widget Function(String title, Widget body) wrap) =>
    GoRoute(
      path: 'system',
      builder: (context, state) =>
          wrap('System overview', const SystemOverviewScreen()),
      routes: [
        for (final page in systemPages)
          GoRoute(
            path: page.segment,
            builder: (context, state) => wrap(
              page.title,
              page.screen(state.uri.queryParameters['company']),
            ),
          ),
      ],
    );
