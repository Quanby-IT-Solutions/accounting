/// RON-368: the web's system administration pages (`/system-admin/*`), view
/// only. Every answer spans all companies, so nothing here is ever cached:
/// the providers are dropped as soon as no screen shows them, and the shared
/// gate removes every screen on sign-out or when the server refuses (P03,
/// P14).
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/admin/data/platform_admin.dart';
import 'package:mobile/features/auth/data/models/user_model.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';

/// Whether the server lets [user] read these pages: both session facts, as on
/// the web. `isPlatformAdmin` is not enough (the server refuses it here), and
/// a role is never used (PRD D6).
bool canViewSystemData(UserModel? user) =>
    user != null &&
    !user.mustChangePassword &&
    user.isOnboardingAdmin &&
    user.canViewSystemData;

/// Set when the server refuses a read although the session said it may. It
/// lasts until every system page is closed, or the account changes.
final systemAccessLostProvider =
    NotifierProvider.autoDispose<SystemAccessLost, bool>(SystemAccessLost.new);

class SystemAccessLost extends Notifier<bool> {
  @override
  bool build() {
    ref.watch(currentUserProvider);
    return false;
  }

  void lost() => state = true;
}

/// What the shared gate follows.
final systemAccessProvider = Provider.autoDispose<bool>(
  (ref) =>
      canViewSystemData(ref.watch(currentUserProvider)) &&
      !ref.watch(systemAccessLostProvider),
);

/// No request is sent for an account the session does not allow.
class SystemAccessDenied implements Exception {
  const SystemAccessDenied();
}

Future<Object?> _read(
  Ref ref,
  String path, [
  Map<String, Object?>? query,
]) async {
  if (!canViewSystemData(ref.watch(currentUserProvider))) {
    throw const SystemAccessDenied();
  }
  try {
    return await ref.watch(platformAdminRepositoryProvider).read(path, query);
  } on DioException catch (error) {
    if (error.response?.statusCode == 403 && ref.mounted) {
      ref.read(systemAccessLostProvider.notifier).lost();
    }
    rethrow;
  }
}

/// Money must be the server's decimal string, never a number (P05).
void _checkMoney(Json item, List<String> keys) {
  for (final key in keys) {
    if (item[key] is! String) throw FormatException('Expected text: $key');
  }
}

final systemOverviewProvider = FutureProvider.autoDispose<Json>((ref) async {
  final overview = asJson(await _read(ref, '/system-admin/overview'));
  for (final invoice in asJsonList(overview['recentInvoices'])) {
    _checkMoney(invoice, const ['netAmount', 'balanceDue']);
  }
  asJsonList(overview['recentActivity']);
  return overview;
}, retry: (_, _) => null);

/// The branch requests waiting for a decision. Their own endpoint, as on the
/// web, so a failure here leaves the rest of the overview as it is.
final systemBranchRequestsProvider = FutureProvider.autoDispose<int>((
  ref,
) async {
  if (!canViewSystemData(ref.watch(currentUserProvider))) {
    throw const SystemAccessDenied();
  }
  final answer = asJson(
    await ref
        .watch(platformAdminRepositoryProvider)
        .read('/onboarding/branch-requests'),
  );
  return answer['pending']! as int;
}, retry: (_, _) => null);

/// The server's page size.
const systemPageSize = 25;

/// The longest search the server accepts.
const systemSearchLength = 120;

/// One page of a list, as the server searches, filters and pages it. [list]
/// is the path after `/system-admin/`.
typedef SystemQuery = ({
  String list,
  String search,
  String? companyId,
  String? status,
  int page,
});

typedef SystemRecords = ({List<Json> items, int total});

final systemRecordsProvider = FutureProvider.autoDispose
    .family<SystemRecords, SystemQuery>((ref, query) async {
      final answer = asJson(
        await _read(ref, '/system-admin/${query.list}', {
          'page': query.page,
          if (query.search.isNotEmpty) 'search': query.search,
          'companyId': ?query.companyId,
          'status': ?query.status,
        }),
      );
      final items = asJsonList(answer['items']);
      if (query.list == 'invoices') {
        for (final invoice in items) {
          _checkMoney(invoice, const ['netAmount', 'balanceDue']);
        }
      }
      return (items: items, total: answer['total']! as int);
    }, retry: (_, _) => null);

/// One invoice with its items and totals, by its ID.
final systemInvoiceProvider = FutureProvider.autoDispose.family<Json, int>((
  ref,
  id,
) async {
  final invoice = asJson(await _read(ref, '/system-admin/invoices/$id'));
  _checkMoney(invoice, const [
    'netAmount',
    'balanceDue',
    'discountAmount',
    'vatableAmount',
    'vatExemptAmount',
    'zeroRatedAmount',
    'outputVatAmount',
    'withholdingTax',
    'amountPaid',
  ]);
  for (final line in asJsonList(invoice['lines'])) {
    _checkMoney(line, const ['quantity', 'unitPrice', 'netAmount']);
  }
  return invoice;
}, retry: (_, _) => null);

/// The web's dash for a value that is not there.
const systemNoValue = '—';

String systemText(Json item, String key) {
  final value = item[key];
  return value == null || value == '' ? systemNoValue : '$value';
}

/// `partially_paid` as "Partially paid", as the web words it.
String systemLabel(Object? value) {
  final words = '${value ?? ''}'.replaceAll(RegExp('[_-]+'), ' ').trim();
  return words.isEmpty
      ? systemNoValue
      : words[0].toUpperCase() + words.substring(1);
}

/// The role an account holds, in the web's words.
String systemRoleLabel(Object? access) => switch (access) {
  'system_administrator' => 'Superadmin',
  'administrator' => 'Admin',
  'staff' => 'Accountant (Cashier)',
  _ => systemLabel(access),
};

/// Application saves are logged with an internal record key; say what they
/// are instead, as the web does.
String systemActivity(Json event) => '${event['activity'] ?? ''}'.replaceFirst(
  RegExp(r'applicant-onboarding-v1/\S+ page data'),
  'onboarding application',
);

/// An instant in Manila time.
String systemInstant(Object? value) {
  final instant = value is String ? DateTime.tryParse(value) : null;
  return instant == null ? systemNoValue : formatManilaInstant(instant);
}

/// A business date: a calendar day, never shifted (P06).
String systemDate(Object? value) => value is String
    ? BusinessDate.tryParse(value)?.label ?? value
    : systemNoValue;
