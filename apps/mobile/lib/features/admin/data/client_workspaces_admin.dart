/// RON-320: managing client workspaces, the web's Client Workspaces page
/// (`apps/web/features/client-workspaces/components/client-workspaces-page.tsx`)
/// over the same routes
/// (`apps/backend/src/modules/v1/client-workspaces/`). What an account may do
/// comes only from the server's `canCreate`, `canManage` and `canDelete`.
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/api_client.dart';

/// The web's `ROLE_LABELS`, in its order.
const clientRoleLabels = {
  'administrator': 'Client administrator',
  'accountant': 'Accountant (Cashier)',
  'viewer': 'Viewer',
};

class AdminClient {
  const AdminClient({
    required this.id,
    required this.name,
    required this.tradeName,
    required this.tin,
    required this.role,
    required this.isHome,
    required this.isArchived,
    required this.onboardingFinished,
    required this.canEnter,
    required this.canManage,
    required this.canDelete,
    required this.invoiceCount,
  });

  final String id;
  final String name;
  final String? tradeName;
  final String tin;
  final String? role;
  final bool isHome;
  final bool isArchived;
  final bool onboardingFinished;
  final bool canEnter;
  final bool canManage;
  final bool canDelete;
  final int invoiceCount;

  String get displayName =>
      (tradeName != null && tradeName!.isNotEmpty) ? tradeName! : name;

  String get accessLabel =>
      clientRoleLabels[role] ??
      (canEnter ? 'Authorized access' : 'Management only');

  String get statusLabel => isArchived
      ? 'Archived'
      : onboardingFinished
      ? 'Active'
      : 'Setup in progress';
}

class ClientStaff {
  const ClientStaff({
    required this.id,
    required this.name,
    required this.email,
  });

  final String id;
  final String name;
  final String email;

  String get label => name.isEmpty ? email : name;
}

class ClientMember {
  const ClientMember({
    required this.userId,
    required this.name,
    required this.email,
    required this.role,
  });

  final String userId;
  final String name;
  final String email;
  final String role;

  String get label => name.isEmpty ? email : name;
}

class ClientDirectory {
  const ClientDirectory({
    required this.activeCompanyId,
    required this.canCreate,
    required this.canManage,
    required this.creationScope,
    required this.firmName,
    required this.firmEnabled,
    required this.portfolioInvoiceCount,
    required this.workspaces,
    required this.staff,
  });

  final String? activeCompanyId;
  final bool canCreate;
  final bool canManage;
  final String? creationScope;
  final String? firmName;
  final bool firmEnabled;
  final int portfolioInvoiceCount;
  final List<AdminClient> workspaces;
  final List<ClientStaff> staff;

  AdminClient? byId(String id) =>
      workspaces.where((w) => w.id == id).firstOrNull;

  /// The web's sentence under "Add client workspace".
  String? get creationMessage => switch (creationScope) {
    'firm' =>
      'This client will be created under '
          '${firmName == null || firmName!.isEmpty ? 'your company' : firmName}'
          '. Your company administrator can see and open it without a staff '
          'assignment.',
    'standalone' =>
      'You receive administrator access to this separate client workspace.',
    _ => null,
  };
}

Map<String, Object?> _map(Object? value) {
  if (value is Map) return Map<String, Object?>.from(value);
  throw const FormatException('Expected an object');
}

List<Object?> _list(Object? value) {
  if (value is List) return value;
  throw const FormatException('Expected a list');
}

String _string(Object? value) {
  if (value is String) return value;
  throw const FormatException('Expected a string');
}

/// The server's directory, checked; a list that can't be verified throws.
ClientDirectory parseClientDirectory(Object? json) {
  final map = _map(json);
  final canManage = map['canManage'];
  if (canManage is! bool) throw const FormatException('Unverified list');
  final firm = map['firm'];
  return ClientDirectory(
    activeCompanyId: map['activeCompanyId'] as String?,
    canCreate: map['canCreate'] == true,
    canManage: canManage,
    creationScope: map['creationScope'] as String?,
    firmName: firm is Map ? firm['name'] as String? : null,
    firmEnabled: firm is Map && firm['enabled'] == true,
    portfolioInvoiceCount: map['portfolioInvoiceCount'] as int? ?? 0,
    workspaces: [
      for (final row in _list(map['workspaces']).map(_map))
        AdminClient(
          id: _string(row['id']),
          name: _string(row['name']),
          tradeName: row['tradeName'] as String?,
          tin: row['tin'] as String? ?? '',
          role: row['role'] as String?,
          isHome: row['isHome'] == true,
          isArchived: row['isArchived'] == true,
          onboardingFinished: row['onboardingFinished'] == true,
          canEnter: row['canEnter'] == true,
          canManage: row['canManage'] == true,
          canDelete: row['canDelete'] == true,
          invoiceCount: row['invoiceCount'] as int? ?? 0,
        ),
    ],
    staff: [
      for (final row in _list(map['staff'] ?? const []).map(_map))
        ClientStaff(
          id: _string(row['id']),
          name: row['name'] as String? ?? '',
          email: row['email'] as String? ?? '',
        ),
    ],
  );
}

class ClientWorkspacesAdminRepository {
  ClientWorkspacesAdminRepository(this._dio);

  final Dio _dio;

  static String get _base => ApiConstants.clientWorkspaces;

  static String _client(String id) => '$_base/${Uri.encodeComponent(id)}';

  Options get _fresh => Options(headers: {'Cache-Control': 'no-store'});

  Future<ClientDirectory> directory() async {
    final response = await _dio.get<Object?>(_base, options: _fresh);
    return parseClientDirectory(response.data);
  }

  Future<List<ClientMember>> members(String id) async {
    final response = await _dio.get<Object?>(
      '${_client(id)}/members',
      options: _fresh,
    );
    return [
      for (final row in _list(_map(response.data)['members']).map(_map))
        ClientMember(
          userId: _string(row['userId']),
          name: row['name'] as String? ?? '',
          email: row['email'] as String? ?? '',
          role: _string(row['role']),
        ),
    ];
  }

  /// `POST /client-workspaces`: an answer without the new company's ID is
  /// not a confirmation, as on the web.
  Future<void> create(Map<String, Object?> body, Options options) async {
    final response = await _dio.post<Object?>(
      _base,
      data: body,
      options: options,
    );
    final data = response.data;
    if (data is! Map || data['companyId'] is! String) {
      throw DioException(requestOptions: response.requestOptions);
    }
  }

  Future<void> setStatus(String id, String status, Options options) => _dio
      .patch<Object?>(_client(id), data: {'status': status}, options: options);

  Future<void> remove(String id, String confirmationName, Options options) =>
      _dio.delete<Object?>(
        _client(id),
        data: {'confirmationName': confirmationName},
        options: options,
      );

  Future<void> assign(String id, String userId, String role, Options options) =>
      _dio.post<Object?>(
        '${_client(id)}/members',
        data: {'userId': userId, 'role': role},
        options: options,
      );

  Future<void> revoke(String id, String userId, Options options) =>
      _dio.delete<Object?>(
        '${_client(id)}/members/${Uri.encodeComponent(userId)}',
        options: options,
      );
}

final clientWorkspacesAdminRepositoryProvider =
    Provider<ClientWorkspacesAdminRepository>(
      (ref) => ClientWorkspacesAdminRepository(ref.watch(dioProvider)),
    );

/// The directory, fresh from the server and never cached (P03).
final clientDirectoryProvider = FutureProvider.autoDispose<ClientDirectory>((
  ref,
) {
  ref.watch(currentWorkspaceProvider);
  return ref.watch(clientWorkspacesAdminRepositoryProvider).directory();
}, retry: (_, _) => null);

/// One client's assigned staff.
final clientMembersProvider = FutureProvider.autoDispose
    .family<List<ClientMember>, String>((ref, id) {
      ref.watch(currentWorkspaceProvider);
      return ref.watch(clientWorkspacesAdminRepositoryProvider).members(id);
    }, retry: (_, _) => null);
