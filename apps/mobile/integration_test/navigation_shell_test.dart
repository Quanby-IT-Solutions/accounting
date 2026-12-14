// FND-4. Opt-in, on-device proof of the capability keys against a running
// sandbox (FND-2): the app's own AccessRepository reads route-access and the
// session for each role. Not part of `flutter test`. Start
// `pnpm --filter @repo/e2e-web sandbox`, then:
//
//   flutter test integration_test/navigation_shell_test.dart -d <device> \
//     --dart-define=API_BASE_URL=http://10.0.2.2:3000/api \
//     --dart-define=SANDBOX_CREDENTIALS=<path readable on the device>
import 'dart:convert';
import 'dart:io';

import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/features/auth/data/auth_repository.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/storage/secure_storage_service.dart';

const _baseUrl = String.fromEnvironment('API_BASE_URL');
const credentialsPath = String.fromEnvironment('SANDBOX_CREDENTIALS');

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  final skip = _baseUrl.isEmpty || credentialsPath.isEmpty;

  Map<String, dynamic> file() =>
      jsonDecode(File(credentialsPath).readAsStringSync())
          as Map<String, dynamic>;
  Map<String, dynamic> role(String name) => (file()['accounts'] as List)
      .cast<Map<String, dynamic>>()
      .firstWhere((item) => item['role'] == name);

  /// A signed-in app client for [who]. Sign-in is limited to 10 a minute;
  /// a 429 waits for the server's X-Retry-After, as a person would.
  Future<ApiClient> signedIn(Map<String, dynamic> who) async {
    FlutterSecureStorage.setMockInitialValues({});
    final storage = SecureStorageService();
    final client = await createApiClient(storage);
    final auth = AuthRepository(client.dio, storage, client.cookieJar);
    Future<void> attempt() => auth.beginSignIn(
      email: who['email'] as String,
      password: who['password'] as String,
    );
    try {
      await attempt();
    } on DioException catch (error) {
      if (error.response?.statusCode != 429) rethrow;
      final wait =
          int.tryParse(error.response?.headers.value('x-retry-after') ?? '') ??
          60;
      await Future<void>.delayed(Duration(seconds: wait + 1));
      await attempt();
    }
    return client;
  }

  Workspace workspace({int? branchId}) => Workspace(
    userId: 'u',
    companyId: 'c',
    companyName: 'Sandbox',
    branchId: branchId,
    branchName: branchId == null ? 'All branches' : 'Branch',
    canSwitchCompany: false,
    canSwitchBranch: false,
  );

  test(
    'a business administrator gets the administrator keys',
    () async {
      final client = await signedIn(role('business-admin'));
      final access = await AccessRepository(
        client.dio,
      ).load(workspace(branchId: 1));
      for (final key in [
        Capability.dashboardReportView,
        Capability.invoiceRegisterView,
        Capability.invoiceDraftWrite,
        Capability.creditMemoView,
        Capability.setupCompanyManage,
        Capability.setupBranchManage,
        Capability.setupUserManage,
      ]) {
        expect(access.can(key), isTrue, reason: key);
      }
      // COL-1: an administrator in a branch may collect (was gated).
      expect(access.can(Capability.collectionPaymentRecord), isTrue);
      // "All branches" cannot draft (P04).
      final all = await AccessRepository(client.dio).load(workspace());
      expect(all.can(Capability.invoiceDraftWrite), isFalse);
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'assigned branch staff can invoice but not manage users or branches',
    () async {
      final client = await signedIn(role('branch-staff'));
      final access = await AccessRepository(
        client.dio,
      ).load(workspace(branchId: 3));
      expect(access.can(Capability.invoiceDraftWrite), isTrue);
      expect(access.can(Capability.setupUserManage), isFalse);
      expect(access.can(Capability.setupBranchManage), isFalse);
      expect(
        shellDestinations
            .firstWhere((d) => d.id == 'user-management')
            .visible(access),
        isFalse,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'a read-only workspace keeps views and loses every write',
    () async {
      final client = await signedIn(role('read-only'));
      await client.dio.post<dynamic>(
        ApiConstants.switchClientWorkspace,
        data: {'companyId': file()['clientWorkspaceId']},
      );
      final access = await AccessRepository(
        client.dio,
      ).load(workspace(branchId: 1));
      expect(access.readOnly, isTrue);
      expect(access.can(Capability.invoiceRegisterView), isTrue);
      // account.profile.manage is the user's own profile, granted by /account
      // alone in the DOMAIN-MODEL table, so a read-only workspace keeps it.
      for (final key
          in Capability.all
              .difference({Capability.accountProfileManage})
              .where(
                (k) =>
                    k.endsWith('.write') ||
                    k.endsWith('.manage') ||
                    k.endsWith('.record') ||
                    k.endsWith('.retry') ||
                    k.endsWith('.send') ||
                    k.endsWith('.request') ||
                    k.endsWith('.approve') ||
                    k.endsWith('.post'),
              )) {
        expect(access.can(key), isFalse, reason: key);
      }
      expect(
        actionAvailability(access, Capability.invoiceDraftWrite),
        ActionAvailability.readOnly,
      );
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );

  test(
    'a grant removed on the server: the next refresh ends that session; '
    'the next session no longer has it',
    () async {
      final staff = role('branch-staff');
      final admin = await signedIn(role('business-admin'));
      var staffClient = await signedIn(staff);
      final userId =
          ((await staffClient.dio.get<dynamic>(ApiConstants.getSession)).data
                  as Map)['user']['id']
              as String;
      final original = (await AccessRepository(
        staffClient.dio,
      ).load(workspace(branchId: 3))).facts.allowedRoutes;
      Future<void> setRoutes(Set<String> routes) async {
        final changed = await admin.dio.patch<dynamic>(
          '${ApiConstants.versionedUrl}/users/$userId',
          data: {'id': userId, 'allowedRoutes': routes.toList()},
        );
        expect(changed.statusCode, 200);
      }

      // CRD-1: Credit Memos follows the invoice grants, as on the server.
      const invoiceGrants = {
        GrantRoutes.salesInvoice,
        GrantRoutes.salesInvoiceOfficialReceipt,
      };
      final start = original.any(invoiceGrants.contains)
          ? original
          : {...original, GrantRoutes.salesInvoice};
      try {
        // Start from a known state: the staff member has Credit Memos.
        if (start != original) {
          await setRoutes(start);
          staffClient = await signedIn(staff);
        }
        final before = await AccessRepository(
          staffClient.dio,
        ).load(workspace(branchId: 3));
        expect(before.can(Capability.creditMemoView), isTrue);

        await setRoutes({...start}..removeAll(invoiceGrants));

        // The server ended the staff member's sessions with the change.
        await expectLater(
          AccessRepository(staffClient.dio).load(workspace(branchId: 3)),
          throwsA(
            isA<DioException>().having(
              (e) => e.response?.statusCode,
              'status',
              401,
            ),
          ),
        );
        final again = await signedIn(staff);
        final after = await AccessRepository(
          again.dio,
        ).load(workspace(branchId: 3));
        expect(after.can(Capability.creditMemoView), isFalse);
        expect(
          shellDestinations
              .firstWhere((d) => d.id == 'credit-memos')
              .visible(after),
          isFalse,
        );
      } finally {
        await setRoutes(start);
      }
    },
    skip: skip,
    timeout: const Timeout(Duration(minutes: 3)),
  );
}
