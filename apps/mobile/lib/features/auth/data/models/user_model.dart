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

    /// ACC-9: the account is an applicant who must finish the onboarding
    /// application first. `get-session` projects it; the sign-in answer
    /// carries the stored [restrictedRedirectPath] instead.
    @Default(false) bool onboardingRequired,

    /// ACC-9: the account is a dedicated onboarding reviewer, who may only
    /// review applications (on the web). From `get-session` only.
    @Default(false) bool isOnboardingAdmin,

    /// RON-368: the server lets this reviewer read the system administration
    /// pages (every company's records, view only). From `get-session` only,
    /// never derived from a role or from `isPlatformAdmin` (PRD D6).
    @Default(false) bool canViewSystemData,
    /// RON-381: whether email two-factor is on, as `get-session` says it;
    /// null when the answer doesn't.
    bool? twoFactorEnabled,

    /// ACC-9: `/onboarding` for an applicant, in the sign-in answer.
    String? restrictedRedirectPath,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) = _UserModel;

  factory UserModel.fromJson(Map<String, dynamic> json) =>
      _$UserModelFromJson(json);
}
