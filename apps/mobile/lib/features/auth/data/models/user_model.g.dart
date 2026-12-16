// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'user_model.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_UserModel _$UserModelFromJson(Map<String, dynamic> json) => _UserModel(
  id: json['id'] as String,
  name: json['name'] as String,
  email: json['email'] as String,
  image: json['image'] as String?,
  emailVerified: json['emailVerified'] as bool? ?? false,
  mustChangePassword: json['mustChangePassword'] as bool? ?? false,
  isAdmin: json['isAdmin'] as bool? ?? false,
  isFirmAdmin: json['isFirmAdmin'] as bool? ?? false,
  isReadOnlyWorkspace: json['isReadOnlyWorkspace'] as bool? ?? false,
  isClientWorkspace: json['isClientWorkspace'] as bool? ?? false,
  workspaceRole: json['workspaceRole'] as String?,
  onboardingRequired: json['onboardingRequired'] as bool? ?? false,
  isOnboardingAdmin: json['isOnboardingAdmin'] as bool? ?? false,
  canViewSystemData: json['canViewSystemData'] as bool? ?? false,
  twoFactorEnabled: json['twoFactorEnabled'] as bool?,
  restrictedRedirectPath: json['restrictedRedirectPath'] as String?,
  createdAt: json['createdAt'] == null
      ? null
      : DateTime.parse(json['createdAt'] as String),
  updatedAt: json['updatedAt'] == null
      ? null
      : DateTime.parse(json['updatedAt'] as String),
);

Map<String, dynamic> _$UserModelToJson(_UserModel instance) =>
    <String, dynamic>{
      'id': instance.id,
      'name': instance.name,
      'email': instance.email,
      'image': instance.image,
      'emailVerified': instance.emailVerified,
      'mustChangePassword': instance.mustChangePassword,
      'isAdmin': instance.isAdmin,
      'isFirmAdmin': instance.isFirmAdmin,
      'isReadOnlyWorkspace': instance.isReadOnlyWorkspace,
      'isClientWorkspace': instance.isClientWorkspace,
      'workspaceRole': instance.workspaceRole,
      'onboardingRequired': instance.onboardingRequired,
      'isOnboardingAdmin': instance.isOnboardingAdmin,
      'canViewSystemData': instance.canViewSystemData,
      'twoFactorEnabled': instance.twoFactorEnabled,
      'restrictedRedirectPath': instance.restrictedRedirectPath,
      'createdAt': instance.createdAt?.toIso8601String(),
      'updatedAt': instance.updatedAt?.toIso8601String(),
    };
