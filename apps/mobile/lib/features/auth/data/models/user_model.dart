import 'package:freezed_annotation/freezed_annotation.dart';

part 'user_model.freezed.dart';
part 'user_model.g.dart';

@freezed
abstract class UserModel with _$UserModel {
  const factory UserModel({
    required String id,
    required String name,
    required String email,
    String? image,
    @Default(false) bool emailVerified,

    /// The account must set a new password before any protected work
    /// (ACC-2). The server enforces it; the app routes to the change screen.
    @Default(false) bool mustChangePassword,

    // Workspace facts from the session (FND-4 capability keys). The server
    // projects them for the session's selected company.
    @Default(false) bool isAdmin,
    @Default(false) bool isFirmAdmin,
    @Default(false) bool isReadOnlyWorkspace,
    @Default(false) bool isClientWorkspace,
    String? workspaceRole,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) = _UserModel;

  factory UserModel.fromJson(Map<String, dynamic> json) =>
      _$UserModelFromJson(json);
}
