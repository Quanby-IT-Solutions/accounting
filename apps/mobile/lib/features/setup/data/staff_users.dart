import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'staff_users.g.dart';

/// The server answered something that is not a user list.
class MalformedStaffUsers implements Exception {
  const MalformedStaffUsers();
}

/// The two roles a company gives its staff (`APP_ROLES`).
const adminRole = 'super_administrator';
const accountantRole = 'accountant';

enum StaffRole {
  admin('Admin'),
  accountant('Accountant'),

  /// A legacy account that is neither an Admin nor an Accountant.
  other('Other');

  const StaffRole(this.label);

  final String label;
}

/// One user as `users.list` returns it (SET-9, M23).
class StaffUser {
  const StaffUser({
    required this.id,
    required this.companyId,
    required this.email,
    required this.name,
    required this.fullname,
    required this.username,
    required this.position,
    required this.serverRole,
    required this.isAdmin,
    required this.isPlatformAdmin,
    required this.isSuspended,
    required this.locked,
    required this.mustChangePassword,
    required this.branchId,
    required this.allowedRoutes,
  });

  factory StaffUser.fromJson(Object? json) {
    if (json is! Map ||
        json['id'] is! String ||
        json['email'] is! String ||
        json['isSuspended'] is! bool) {
      throw const MalformedStaffUsers();
    }
    String text(String key) =>
        json[key] is String ? json[key] as String : '';
    final routes = json['allowedRoutes'];
    return StaffUser(
      id: json['id'] as String,
      companyId: json['companyId'] as String?,
      email: json['email'] as String,
      name: text('name'),
      fullname: text('fullname'),
      username: text('username'),
      position: text('position'),
      serverRole: text('role'),
      isAdmin: json['isAdmin'] == true,
      isPlatformAdmin: json['isPlatformAdmin'] == true,
      isSuspended: json['isSuspended'] as bool,
      locked: json['lockedAt'] != null,
      mustChangePassword: json['mustChangePassword'] == true,
      branchId: json['branchId'] is int ? json['branchId'] as int : null,
      allowedRoutes: [
        if (routes is List) ...routes.whereType<String>(),
      ],
    );
  }

  final String id;
  final String? companyId;
  final String email;

  /// The display name.
  final String name;
  final String fullname;
  final String username;
  final String position;

  /// The role as the server stores it; [role] is what the app shows.
  final String serverRole;
  final bool isAdmin;
  final bool isPlatformAdmin;

  /// Deactivated. A deactivated account is kept, never deleted.
  final bool isSuspended;
  final bool locked;
  final bool mustChangePassword;
  final int? branchId;

  /// Page grants (changed by SET-10).
  final List<String> allowedRoutes;

  StaffRole get role => isAdmin || isPlatformAdmin
      ? StaffRole.admin
      : serverRole == accountantRole
      ? StaffRole.accountant
      : StaffRole.other;
}

/// [companyId]'s users from a `users.list` answer. A platform administrator
/// is answered with every company's users, so the others are left out.
List<StaffUser> parseStaffUsers(Object? json, {required String companyId}) {
  if (json is! List) throw const MalformedStaffUsers();
  return [
    for (final row in json) StaffUser.fromJson(row),
  ].where((user) => user.companyId == companyId).toList();
}

/// A save the server refused with a reason.
class StaffUserRefused implements Exception {
  const StaffUserRefused(this.message);

  final String message;
}

StaffUserRefused? staffUserRefusalOf(DioException error) {
  final status = error.response?.statusCode;
  if (status != 400 && status != 409) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  if (message is! String || message.trim().isEmpty) return null;
  final text = message.trim();
  if (text.contains('://')) return null;
  return StaffUserRefused(
    text.length > 300 ? text.substring(0, 300) : text,
  );
}

/// `users.list`, `users.create` and `users.update`. There is no delete: a
/// user is deactivated (`isSuspended: true`).
class StaffUserRepository {
  StaffUserRepository(this._dio);

  final Dio _dio;

  String get _url => '${ApiConstants.versionedUrl}/users';

  Future<List<StaffUser>> load({required String companyId}) async {
    final response = await _dio.get<Object?>(
      _url,
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseStaffUsers(response.data, companyId: companyId);
  }

  /// A registered write that is never resent automatically. [key] is the
  /// intent's key, kept by the screen until the server answers. [body] holds
  /// the temporary password: never log or store it.
  Future<void> create(Map<String, Object?> body, {required String key}) =>
      sendWrite(WriteOperation.userCreate, (options) async {
        await _dio.post<Object?>(_url, data: body, options: options);
      }, key: key);

  /// Sends only [changes]: the server ends the user's sessions on a security
  /// change, so an unchanged field must not travel.
  Future<void> update(
    String id,
    Map<String, Object?> changes, {
    required String key,
  }) => sendWrite(WriteOperation.userUpdate, (options) async {
    await _dio.patch<Object?>(
      '$_url/${Uri.encodeComponent(id)}',
      data: changes,
      options: options,
    );
  }, key: key);
}

@riverpod
StaffUserRepository staffUserRepository(Ref ref) =>
    StaffUserRepository(ref.watch(dioProvider));
