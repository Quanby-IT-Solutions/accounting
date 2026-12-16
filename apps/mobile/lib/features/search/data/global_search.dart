/// The web's Ctrl/Cmd+K search (RON-332, `header-search.tsx`): the pages the
/// account may open, and the customers, products and branches of the current
/// workspace. The ranking and the limits are the web's.
///
/// Records are read fresh when the search opens, kept only while it is open,
/// and never cached or logged. The words searched for may name a customer, so
/// the recent ones stay in the workspace's encrypted cache (RON-380).
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/features/setup/data/customers.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';

/// The search screen's route, outside the shell.
const searchRoute = '/search';

/// The most results shown (the web's `slice(0, 32)`).
const searchResultLimit = 32;

/// The words the web's page directory (`invoice-navigation.ts`) searches for
/// each app destination: (title, description). A destination that covers
/// several web pages lists them all.
const searchPageWords = <String, List<(String, String)>>{
  'dashboard': [('Dashboard', 'Review invoice totals, statuses, and reports.')],
  'invoices': [
    ('Invoice', 'Create, review, print, and download customer invoices.'),
  ],
  'credit-memos': [
    (
      'Credit Memo',
      'Review and manage credit memos linked to issued invoices.',
    ),
  ],
  'invoice-setup': [
    ('Invoice Setup', 'Customize and preview your invoice template.'),
    (
      'Invoice Template',
      'Customize the invoice layout and seller information.',
    ),
  ],
  'downtime-records': [
    (
      'Manual Invoices During Downtime',
      'Record pre-printed invoices issued during downtime.',
    ),
  ],
  'reconciliation': [
    ('Offline Official Numbers', 'Review historical reserved invoice numbers.'),
    (
      'Offline Invoice Reconciliation',
      'Review provisional invoices, final serials, and sync status.',
    ),
  ],
  'downtime-report': [
    (
      'Invoices Issued During Downtime',
      'Review offline and paper invoices issued during downtime.',
    ),
  ],
  'company-profile': [
    ('Company Profile', 'Set the company and seller details used on invoices.'),
  ],
  'branch-numbering': [
    ('Branches', 'Manage the branches that issue invoices.'),
  ],
  'terminals': [
    ('Terminals', 'Manage registered invoice terminals and numbering.'),
  ],
  'tax-settings': [
    ('Tax Configuration', 'Configure the tax treatment used by invoices.'),
  ],
  'customers': [
    ('Customers', 'Manage customers and buyer details for invoices.'),
  ],
  'products-services': [
    (
      'Products and Services',
      'Manage the products and services included on invoices.',
    ),
  ],
  'user-management': [
    ('User Management', 'Manage staff access to the invoicing workspace.'),
  ],
  'accounting-audit': [
    ('Audit Trail', 'Review recorded activity, with protected values masked.'),
  ],
};

/// What a record is. The order is the order of the result groups.
enum SearchSource {
  customers('Customers', 'Customer'),
  products('Products and Services', 'Item'),
  branches('Branches', 'Branch');

  const SearchSource(this.label, this.noun);

  /// The group's label, and the start of a record's title.
  final String label;

  /// One of them, on the row's pill.
  final String noun;
}

/// One thing the search can open.
class SearchEntry {
  const SearchEntry({
    required this.title,
    required this.description,
    required this.path,
    required this.searchText,
    required this.isRecord,
    this.destinationId,
    this.aliases = const [],
    this.source,
    this.name = '',
  });

  final String title;
  final String description;

  /// The app location it opens.
  final String path;

  /// Lower case.
  final String searchText;
  final bool isRecord;

  /// The destination's ID, for its icon.
  final String? destinationId;

  /// What a record is; `null` for a page.
  final SearchSource? source;

  /// A record's own name, for its initials.
  final String name;

  /// Further titles that rank like [title], lower case.
  final List<String> aliases;
}

/// The pages [access] may open: the app's destinations, by their own rule.
List<SearchEntry> pageEntries(Access access) => [
  for (final destination in shellDestinations)
    if (destination.visible(access))
      _pageEntry(destination, searchPageWords[destination.id] ?? const []),
];

SearchEntry _pageEntry(Destination destination, List<(String, String)> words) =>
    SearchEntry(
      title: destination.label,
      description: words.isEmpty ? '' : words.first.$2,
      path: destination.path,
      destinationId: destination.id,
      isRecord: false,
      aliases: [for (final (title, _) in words) title.toLowerCase()],
      searchText: [
        destination.label,
        for (final (title, description) in words) '$title $description',
      ].join(' ').toLowerCase(),
    );

String _values(Object? value) => switch (value) {
  null => '',
  final Map<Object?, Object?> map => map.values.map(_values).join(' '),
  final Iterable<Object?> list => list.map(_values).join(' '),
  _ => '$value',
};

/// A record as the web's `normalizeDataRecord` shows it.
SearchEntry recordEntry(
  String source,
  String path,
  Map<String, Object?> record,
) {
  String text(String key) => _values(record[key]).trim();
  final primary = [
    'referenceNo',
    'customerNo',
    'sku',
    'code',
    'terminalCode',
    'id',
  ].map(text).firstWhere((v) => v.isNotEmpty, orElse: () => '');
  final description = [
    'name',
    'customerName',
    'itemName',
    'description',
    'accountName',
    'notes',
    'status',
  ].map(text).where((v) => v.isNotEmpty).take(2).join(' · ');
  return SearchEntry(
    title: '$source: $primary',
    description: description,
    path: path,
    isRecord: true,
    source: SearchSource.values.where((s) => s.label == source).firstOrNull,
    name: text('name'),
    searchText: '$source ${_values(record)}'.toLowerCase(),
  );
}

int _rank(SearchEntry entry, String query) {
  if (query.isEmpty) return entry.isRecord ? 0 : 80;
  if (entry.title.toLowerCase().startsWith(query)) return 120;
  // A web page covered by this destination: just after the app's own names.
  if (entry.aliases.any((alias) => alias.startsWith(query))) return 110;
  if (entry.searchText.startsWith(query)) return 100;
  return entry.searchText.contains(query) ? 70 : 0;
}

/// The web's results: pages only until something is typed, then everything
/// that matches, best first, then by title.
List<SearchEntry> searchEntries(Iterable<SearchEntry> entries, String query) {
  final normalized = query.trim().toLowerCase();
  final ranked = [
    for (final entry in entries)
      if (_rank(entry, normalized) case final rank when rank > 0) (rank, entry),
  ];
  ranked.sort((a, b) {
    if (a.$1 != b.$1) return b.$1 - a.$1;
    return a.$2.title.toLowerCase().compareTo(b.$2.title.toLowerCase());
  });
  return [for (final (_, entry) in ranked.take(searchResultLimit)) entry];
}

/// The workspace's records, and whether a list could not be read.
class SearchRecords {
  const SearchRecords(this.entries, {this.incomplete = false});

  final List<SearchEntry> entries;
  final bool incomplete;
}

Future<Object?> _read(Dio dio, String path) async => (await dio.get<Object?>(
  '${ApiConstants.versionedUrl}$path',
  options: Options(headers: {'Cache-Control': 'no-store'}),
)).data;

/// Customers, products and branches, each only with its page grant (the
/// web's rule), with the lists the app's own screens read. A list that fails
/// leaves the others.
final searchRecordsProvider = FutureProvider.autoDispose<SearchRecords>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  final access = await ref.watch(accessProvider.future);
  if (workspace == null || access == null) return const SearchRecords([]);
  final dio = ref.watch(dioProvider);
  var incomplete = false;
  Future<List<SearchEntry>> source(
    String grant,
    Future<List<SearchEntry>> Function() load,
  ) async {
    if (!access.grant(grant)) return const [];
    try {
      return await load();
    } catch (_) {
      incomplete = true;
      return const [];
    }
  }

  final lists = await Future.wait([
    source(GrantRoutes.customers, () async {
      final customers = parseCustomers(
        await _read(dio, '/workspace-data/customers'),
      );
      return [
        for (final customer in customers)
          // RON-405: not in the list this opens.
          if (!isWalkIn(customer))
            recordEntry('Customers', '/more/customers', customer.record),
      ];
    }),
    source(GrantRoutes.productsServices, () async {
      final catalog = parseCatalog(
        await _read(dio, '/workspace-data/products-services'),
      );
      return [
        for (final item in catalog.items)
          recordEntry(
            'Products and Services',
            '/more/products-services',
            item.record,
          ),
      ];
    }),
    source(GrantRoutes.companyProfile, () async {
      final registry = parseBranchRegistry(
        await _read(dio, '/einvoice/branches'),
        const <Object?>[],
      );
      return [
        for (final branch in registry.branches)
          recordEntry('Branches', '/more/branch-numbering', {
            'code': branch.code,
            'name': branch.name,
            'description': branch.address,
            'tinBranchSuffix': branch.tinBranchSuffix,
          }),
      ];
    }),
  ]);
  return SearchRecords([
    for (final list in lists) ...list,
  ], incomplete: incomplete);
}, retry: (_, _) => null);

/// The most recent searches kept, and the longest one.
const recentSearchLimit = 6;
const _recentSearchLength = 60;

/// The cache resource of the recent searches: an encrypted row of exactly
/// this user, company and branch, gone with a switch or a sign-out (P03).
const recentSearchesResource = 'search.recent';

/// [query] put first in [recent]: once, whatever its case, and none too short
/// to mean anything.
List<String> withRecentSearch(List<String> recent, String query) {
  final text = query.trim();
  if (text.length < 2 || text.length > _recentSearchLength) return recent;
  return [
    text,
    ...recent.where((r) => r.toLowerCase() != text.toLowerCase()),
  ].take(recentSearchLimit).toList();
}

Future<List<String>> _readRecent(
  WorkspaceCacheStore store,
  CacheContext context,
) async {
  final saved = await store.read(context, recentSearchesResource);
  return saved is List ? saved.whereType<String>().toList() : const [];
}

/// This workspace's recent searches, newest first. A cache that can't be read
/// means none: it never stops a search.
final recentSearchesProvider = FutureProvider.autoDispose<List<String>>((
  ref,
) async {
  final workspace = ref.watch(currentWorkspaceProvider);
  if (workspace == null) return const [];
  try {
    return await _readRecent(
      ref.read(workspaceCacheStoreProvider),
      CacheContext.of(workspace),
    );
  } catch (_) {
    return const [];
  }
});

/// Remembers [query] for the current workspace. Best effort.
Future<void> rememberSearch(WidgetRef ref, String query) async {
  final workspace = ref.read(currentWorkspaceProvider);
  if (workspace == null) return;
  try {
    final store = ref.read(workspaceCacheStoreProvider);
    final context = CacheContext.of(workspace);
    final before = await _readRecent(store, context);
    final after = withRecentSearch(before, query);
    if (!identical(after, before)) {
      await store.write(context, recentSearchesResource, after);
    }
  } catch (_) {}
}
