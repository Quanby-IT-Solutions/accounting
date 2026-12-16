/// What a live update reads again (RON-336): the web invalidates its active
/// queries, the app the read providers behind its screens. A provider no
/// screen holds is left alone. Form sources (a draft being edited, a request
/// or collection form's invoice), archived PDF bytes, the audited "denied"
/// probes and anything kept on the phone are not read again.
library;

import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/admin/data/client_workspaces_admin.dart';
import 'package:mobile/features/collections/presentation/providers/collection_history_provider.dart';
import 'package:mobile/features/credits/presentation/providers/credit_history_provider.dart';
import 'package:mobile/features/dashboard/presentation/providers/dashboard_provider.dart';
import 'package:mobile/features/delivery/presentation/buyer_email_section.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_documents_provider.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_register_provider.dart';
import 'package:mobile/features/offline/presentation/local_archive_checks_section.dart';
import 'package:mobile/features/offline/presentation/downtime_report_screen.dart';
import 'package:mobile/features/offline/presentation/manual_invoice_history_screen.dart';
import 'package:mobile/features/offline/presentation/offline_reconciliation_screen.dart';
import 'package:mobile/features/search/data/global_search.dart';
import 'package:mobile/features/setup/presentation/providers/branch_registry_provider.dart';
import 'package:mobile/features/setup/presentation/providers/company_profile_provider.dart';
import 'package:mobile/features/setup/presentation/providers/customers_provider.dart';
import 'package:mobile/features/setup/presentation/providers/invoice_template_provider.dart';
import 'package:mobile/features/setup/presentation/providers/pos_terminals_provider.dart';
import 'package:mobile/features/setup/presentation/providers/products_services_provider.dart';
import 'package:mobile/features/setup/presentation/providers/setup_readiness_provider.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/providers/tax_settings_provider.dart';
import 'package:mobile/features/support/presentation/service_notices_screen.dart';
import 'package:mobile/features/support/presentation/support_screen.dart';

/// The modules whose changes can alter what the account may do (the web
/// re-reads its session for these).
const identityModules = {'users', 'setup', 'workspace'};

/// Reads the screens' data again. With [identity] the page grants and session
/// facts too, which also reloads everything that depends on them.
void refreshLiveData(WidgetRef ref, {bool identity = false}) {
  if (identity) {
    ref.invalidate(accessProvider);
  }
  if (ref.exists(invoiceRegisterProvider)) {
    if (identity) {
      ref.invalidate(invoiceRegisterProvider);
    } else {
      unawaited(ref.read(invoiceRegisterProvider.notifier).refreshInPlace());
    }
  }
  for (final invalidate in <void Function()>[
    // Invoices, credits, collections, delivery and reports.
    () => ref.invalidate(invoiceDetailProvider),
    () => ref.invalidate(invoiceDocumentsProvider),
    () => ref.invalidate(creditSourceInvoicesProvider),
    () => ref.invalidate(invoiceCreditMemosProvider),
    () => ref.invalidate(invoiceRefundsProvider),
    () => ref.invalidate(creditMemoRegisterProvider),
    () => ref.invalidate(collectionHistoryProvider),
    () => ref.invalidate(collectionEntryProvider),
    () => ref.invalidate(receiptDocumentsProvider),
    () => ref.invalidate(buyerDeliveryHistoryProvider),
    () => ref.invalidate(dashboardReportProvider),
    () => ref.invalidate(dashboardBranchesProvider),
    () => ref.invalidate(downtimeReportProvider),
    () => ref.invalidate(manualInvoiceHistoryProvider),
    () => ref.invalidate(offlineNumberBlocksProvider),
    () => ref.invalidate(offlineReconciliationReadProvider),
    () => ref.invalidate(localArchiveChecksProvider),
    // Setup.
    () => ref.invalidate(setupReadinessProvider),
    () => ref.invalidate(companyProfileProvider),
    () => ref.invalidate(branchRegistryProvider),
    () => ref.invalidate(invoiceTemplateProvider),
    () => ref.invalidate(invoiceBranchSeriesProvider),
    () => ref.invalidate(taxSettingsProvider),
    () => ref.invalidate(terminalRegistryProvider),
    () => ref.invalidate(customersProvider),
    () => ref.invalidate(catalogProvider),
    () => ref.invalidate(staffUsersProvider),
    () => ref.invalidate(staffBranchesProvider),
    () => ref.invalidate(accountProfileProvider),
    // Support, administration and search.
    () => ref.invalidate(supportPageProvider),
    () => ref.invalidate(serviceNoticePageProvider),
    () => ref.invalidate(clientDirectoryProvider),
    () => ref.invalidate(clientMembersProvider),
    () => ref.invalidate(searchRecordsProvider),
  ]) {
    invalidate();
  }
}
