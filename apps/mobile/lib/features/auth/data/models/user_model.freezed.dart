// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'user_model.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$UserModel {

 String get id; String get name; String get email; String? get image; bool get emailVerified;/// The account must set a new password before any protected work
/// (ACC-2). The server enforces it; the app routes to the change screen.
 bool get mustChangePassword;// Workspace facts from the session (FND-4 capability keys). The server
// projects them for the session's selected company.
 bool get isAdmin; bool get isFirmAdmin; bool get isReadOnlyWorkspace; bool get isClientWorkspace; String? get workspaceRole;/// ACC-9: the account is an applicant who must finish the onboarding
/// application first. `get-session` projects it; the sign-in answer
/// carries the stored [restrictedRedirectPath] instead.
 bool get onboardingRequired;/// ACC-9: the account is a dedicated onboarding reviewer, who may only
/// review applications (on the web). From `get-session` only.
 bool get isOnboardingAdmin;/// RON-368: the server lets this reviewer read the system administration
/// pages (every company's records, view only). From `get-session` only,
/// never derived from a role or from `isPlatformAdmin` (PRD D6).
 bool get canViewSystemData;/// RON-381: whether email two-factor is on, as `get-session` says it;
/// null when the answer doesn't.
 bool? get twoFactorEnabled;/// ACC-9: `/onboarding` for an applicant, in the sign-in answer.
 String? get restrictedRedirectPath; DateTime? get createdAt; DateTime? get updatedAt;
/// Create a copy of UserModel
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$UserModelCopyWith<UserModel> get copyWith => _$UserModelCopyWithImpl<UserModel>(this as UserModel, _$identity);

  /// Serializes this UserModel to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is UserModel&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.email, email) || other.email == email)&&(identical(other.image, image) || other.image == image)&&(identical(other.emailVerified, emailVerified) || other.emailVerified == emailVerified)&&(identical(other.mustChangePassword, mustChangePassword) || other.mustChangePassword == mustChangePassword)&&(identical(other.isAdmin, isAdmin) || other.isAdmin == isAdmin)&&(identical(other.isFirmAdmin, isFirmAdmin) || other.isFirmAdmin == isFirmAdmin)&&(identical(other.isReadOnlyWorkspace, isReadOnlyWorkspace) || other.isReadOnlyWorkspace == isReadOnlyWorkspace)&&(identical(other.isClientWorkspace, isClientWorkspace) || other.isClientWorkspace == isClientWorkspace)&&(identical(other.workspaceRole, workspaceRole) || other.workspaceRole == workspaceRole)&&(identical(other.onboardingRequired, onboardingRequired) || other.onboardingRequired == onboardingRequired)&&(identical(other.isOnboardingAdmin, isOnboardingAdmin) || other.isOnboardingAdmin == isOnboardingAdmin)&&(identical(other.canViewSystemData, canViewSystemData) || other.canViewSystemData == canViewSystemData)&&(identical(other.twoFactorEnabled, twoFactorEnabled) || other.twoFactorEnabled == twoFactorEnabled)&&(identical(other.restrictedRedirectPath, restrictedRedirectPath) || other.restrictedRedirectPath == restrictedRedirectPath)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.updatedAt, updatedAt) || other.updatedAt == updatedAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode => Object.hash(runtimeType,id,name,email,image,emailVerified,mustChangePassword,isAdmin,isFirmAdmin,isReadOnlyWorkspace,isClientWorkspace,workspaceRole,onboardingRequired,isOnboardingAdmin,canViewSystemData,twoFactorEnabled,restrictedRedirectPath,createdAt,updatedAt);

@override
String toString() {
  return 'UserModel(id: $id, name: $name, email: $email, image: $image, emailVerified: $emailVerified, mustChangePassword: $mustChangePassword, isAdmin: $isAdmin, isFirmAdmin: $isFirmAdmin, isReadOnlyWorkspace: $isReadOnlyWorkspace, isClientWorkspace: $isClientWorkspace, workspaceRole: $workspaceRole, onboardingRequired: $onboardingRequired, isOnboardingAdmin: $isOnboardingAdmin, canViewSystemData: $canViewSystemData, twoFactorEnabled: $twoFactorEnabled, restrictedRedirectPath: $restrictedRedirectPath, createdAt: $createdAt, updatedAt: $updatedAt)';
}


}

/// @nodoc
abstract mixin class $UserModelCopyWith<$Res>  {
  factory $UserModelCopyWith(UserModel value, $Res Function(UserModel) _then) = _$UserModelCopyWithImpl;
@useResult
$Res call({
 String id, String name, String email, String? image, bool emailVerified, bool mustChangePassword, bool isAdmin, bool isFirmAdmin, bool isReadOnlyWorkspace, bool isClientWorkspace, String? workspaceRole, bool onboardingRequired, bool isOnboardingAdmin, bool canViewSystemData, bool? twoFactorEnabled, String? restrictedRedirectPath, DateTime? createdAt, DateTime? updatedAt
});




}
/// @nodoc
class _$UserModelCopyWithImpl<$Res>
    implements $UserModelCopyWith<$Res> {
  _$UserModelCopyWithImpl(this._self, this._then);

  final UserModel _self;
  final $Res Function(UserModel) _then;

/// Create a copy of UserModel
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? name = null,Object? email = null,Object? image = freezed,Object? emailVerified = null,Object? mustChangePassword = null,Object? isAdmin = null,Object? isFirmAdmin = null,Object? isReadOnlyWorkspace = null,Object? isClientWorkspace = null,Object? workspaceRole = freezed,Object? onboardingRequired = null,Object? isOnboardingAdmin = null,Object? canViewSystemData = null,Object? twoFactorEnabled = freezed,Object? restrictedRedirectPath = freezed,Object? createdAt = freezed,Object? updatedAt = freezed,}) {
  return _then(_self.copyWith(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,email: null == email ? _self.email : email // ignore: cast_nullable_to_non_nullable
as String,image: freezed == image ? _self.image : image // ignore: cast_nullable_to_non_nullable
as String?,emailVerified: null == emailVerified ? _self.emailVerified : emailVerified // ignore: cast_nullable_to_non_nullable
as bool,mustChangePassword: null == mustChangePassword ? _self.mustChangePassword : mustChangePassword // ignore: cast_nullable_to_non_nullable
as bool,isAdmin: null == isAdmin ? _self.isAdmin : isAdmin // ignore: cast_nullable_to_non_nullable
as bool,isFirmAdmin: null == isFirmAdmin ? _self.isFirmAdmin : isFirmAdmin // ignore: cast_nullable_to_non_nullable
as bool,isReadOnlyWorkspace: null == isReadOnlyWorkspace ? _self.isReadOnlyWorkspace : isReadOnlyWorkspace // ignore: cast_nullable_to_non_nullable
as bool,isClientWorkspace: null == isClientWorkspace ? _self.isClientWorkspace : isClientWorkspace // ignore: cast_nullable_to_non_nullable
as bool,workspaceRole: freezed == workspaceRole ? _self.workspaceRole : workspaceRole // ignore: cast_nullable_to_non_nullable
as String?,onboardingRequired: null == onboardingRequired ? _self.onboardingRequired : onboardingRequired // ignore: cast_nullable_to_non_nullable
as bool,isOnboardingAdmin: null == isOnboardingAdmin ? _self.isOnboardingAdmin : isOnboardingAdmin // ignore: cast_nullable_to_non_nullable
as bool,canViewSystemData: null == canViewSystemData ? _self.canViewSystemData : canViewSystemData // ignore: cast_nullable_to_non_nullable
as bool,twoFactorEnabled: freezed == twoFactorEnabled ? _self.twoFactorEnabled : twoFactorEnabled // ignore: cast_nullable_to_non_nullable
as bool?,restrictedRedirectPath: freezed == restrictedRedirectPath ? _self.restrictedRedirectPath : restrictedRedirectPath // ignore: cast_nullable_to_non_nullable
as String?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,updatedAt: freezed == updatedAt ? _self.updatedAt : updatedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

}


/// Adds pattern-matching-related methods to [UserModel].
extension UserModelPatterns on UserModel {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _UserModel value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _UserModel() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _UserModel value)  $default,){
final _that = this;
switch (_that) {
case _UserModel():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _UserModel value)?  $default,){
final _that = this;
switch (_that) {
case _UserModel() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( String id,  String name,  String email,  String? image,  bool emailVerified,  bool mustChangePassword,  bool isAdmin,  bool isFirmAdmin,  bool isReadOnlyWorkspace,  bool isClientWorkspace,  String? workspaceRole,  bool onboardingRequired,  bool isOnboardingAdmin,  bool canViewSystemData,  bool? twoFactorEnabled,  String? restrictedRedirectPath,  DateTime? createdAt,  DateTime? updatedAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _UserModel() when $default != null:
return $default(_that.id,_that.name,_that.email,_that.image,_that.emailVerified,_that.mustChangePassword,_that.isAdmin,_that.isFirmAdmin,_that.isReadOnlyWorkspace,_that.isClientWorkspace,_that.workspaceRole,_that.onboardingRequired,_that.isOnboardingAdmin,_that.canViewSystemData,_that.twoFactorEnabled,_that.restrictedRedirectPath,_that.createdAt,_that.updatedAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( String id,  String name,  String email,  String? image,  bool emailVerified,  bool mustChangePassword,  bool isAdmin,  bool isFirmAdmin,  bool isReadOnlyWorkspace,  bool isClientWorkspace,  String? workspaceRole,  bool onboardingRequired,  bool isOnboardingAdmin,  bool canViewSystemData,  bool? twoFactorEnabled,  String? restrictedRedirectPath,  DateTime? createdAt,  DateTime? updatedAt)  $default,) {final _that = this;
switch (_that) {
case _UserModel():
return $default(_that.id,_that.name,_that.email,_that.image,_that.emailVerified,_that.mustChangePassword,_that.isAdmin,_that.isFirmAdmin,_that.isReadOnlyWorkspace,_that.isClientWorkspace,_that.workspaceRole,_that.onboardingRequired,_that.isOnboardingAdmin,_that.canViewSystemData,_that.twoFactorEnabled,_that.restrictedRedirectPath,_that.createdAt,_that.updatedAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( String id,  String name,  String email,  String? image,  bool emailVerified,  bool mustChangePassword,  bool isAdmin,  bool isFirmAdmin,  bool isReadOnlyWorkspace,  bool isClientWorkspace,  String? workspaceRole,  bool onboardingRequired,  bool isOnboardingAdmin,  bool canViewSystemData,  bool? twoFactorEnabled,  String? restrictedRedirectPath,  DateTime? createdAt,  DateTime? updatedAt)?  $default,) {final _that = this;
switch (_that) {
case _UserModel() when $default != null:
return $default(_that.id,_that.name,_that.email,_that.image,_that.emailVerified,_that.mustChangePassword,_that.isAdmin,_that.isFirmAdmin,_that.isReadOnlyWorkspace,_that.isClientWorkspace,_that.workspaceRole,_that.onboardingRequired,_that.isOnboardingAdmin,_that.canViewSystemData,_that.twoFactorEnabled,_that.restrictedRedirectPath,_that.createdAt,_that.updatedAt);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _UserModel implements UserModel {
  const _UserModel({required this.id, required this.name, required this.email, this.image, this.emailVerified = false, this.mustChangePassword = false, this.isAdmin = false, this.isFirmAdmin = false, this.isReadOnlyWorkspace = false, this.isClientWorkspace = false, this.workspaceRole, this.onboardingRequired = false, this.isOnboardingAdmin = false, this.canViewSystemData = false, this.twoFactorEnabled, this.restrictedRedirectPath, this.createdAt, this.updatedAt});
  factory _UserModel.fromJson(Map<String, dynamic> json) => _$UserModelFromJson(json);

@override final  String id;
@override final  String name;
@override final  String email;
@override final  String? image;
@override@JsonKey() final  bool emailVerified;
/// The account must set a new password before any protected work
/// (ACC-2). The server enforces it; the app routes to the change screen.
@override@JsonKey() final  bool mustChangePassword;
// Workspace facts from the session (FND-4 capability keys). The server
// projects them for the session's selected company.
@override@JsonKey() final  bool isAdmin;
@override@JsonKey() final  bool isFirmAdmin;
@override@JsonKey() final  bool isReadOnlyWorkspace;
@override@JsonKey() final  bool isClientWorkspace;
@override final  String? workspaceRole;
/// ACC-9: the account is an applicant who must finish the onboarding
/// application first. `get-session` projects it; the sign-in answer
/// carries the stored [restrictedRedirectPath] instead.
@override@JsonKey() final  bool onboardingRequired;
/// ACC-9: the account is a dedicated onboarding reviewer, who may only
/// review applications (on the web). From `get-session` only.
@override@JsonKey() final  bool isOnboardingAdmin;
/// RON-368: the server lets this reviewer read the system administration
/// pages (every company's records, view only). From `get-session` only,
/// never derived from a role or from `isPlatformAdmin` (PRD D6).
@override@JsonKey() final  bool canViewSystemData;
/// RON-381: whether email two-factor is on, as `get-session` says it;
/// null when the answer doesn't.
@override final  bool? twoFactorEnabled;
/// ACC-9: `/onboarding` for an applicant, in the sign-in answer.
@override final  String? restrictedRedirectPath;
@override final  DateTime? createdAt;
@override final  DateTime? updatedAt;

/// Create a copy of UserModel
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$UserModelCopyWith<_UserModel> get copyWith => __$UserModelCopyWithImpl<_UserModel>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$UserModelToJson(this, );
}

@override
bool operator ==(Object other) {
  return identical(this, other) || (other.runtimeType == runtimeType&&other is _UserModel&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.email, email) || other.email == email)&&(identical(other.image, image) || other.image == image)&&(identical(other.emailVerified, emailVerified) || other.emailVerified == emailVerified)&&(identical(other.mustChangePassword, mustChangePassword) || other.mustChangePassword == mustChangePassword)&&(identical(other.isAdmin, isAdmin) || other.isAdmin == isAdmin)&&(identical(other.isFirmAdmin, isFirmAdmin) || other.isFirmAdmin == isFirmAdmin)&&(identical(other.isReadOnlyWorkspace, isReadOnlyWorkspace) || other.isReadOnlyWorkspace == isReadOnlyWorkspace)&&(identical(other.isClientWorkspace, isClientWorkspace) || other.isClientWorkspace == isClientWorkspace)&&(identical(other.workspaceRole, workspaceRole) || other.workspaceRole == workspaceRole)&&(identical(other.onboardingRequired, onboardingRequired) || other.onboardingRequired == onboardingRequired)&&(identical(other.isOnboardingAdmin, isOnboardingAdmin) || other.isOnboardingAdmin == isOnboardingAdmin)&&(identical(other.canViewSystemData, canViewSystemData) || other.canViewSystemData == canViewSystemData)&&(identical(other.twoFactorEnabled, twoFactorEnabled) || other.twoFactorEnabled == twoFactorEnabled)&&(identical(other.restrictedRedirectPath, restrictedRedirectPath) || other.restrictedRedirectPath == restrictedRedirectPath)&&(identical(other.createdAt, createdAt) || other.createdAt == createdAt)&&(identical(other.updatedAt, updatedAt) || other.updatedAt == updatedAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode => Object.hash(runtimeType,id,name,email,image,emailVerified,mustChangePassword,isAdmin,isFirmAdmin,isReadOnlyWorkspace,isClientWorkspace,workspaceRole,onboardingRequired,isOnboardingAdmin,canViewSystemData,twoFactorEnabled,restrictedRedirectPath,createdAt,updatedAt);

@override
String toString() {
  return 'UserModel(id: $id, name: $name, email: $email, image: $image, emailVerified: $emailVerified, mustChangePassword: $mustChangePassword, isAdmin: $isAdmin, isFirmAdmin: $isFirmAdmin, isReadOnlyWorkspace: $isReadOnlyWorkspace, isClientWorkspace: $isClientWorkspace, workspaceRole: $workspaceRole, onboardingRequired: $onboardingRequired, isOnboardingAdmin: $isOnboardingAdmin, canViewSystemData: $canViewSystemData, twoFactorEnabled: $twoFactorEnabled, restrictedRedirectPath: $restrictedRedirectPath, createdAt: $createdAt, updatedAt: $updatedAt)';
}


}

/// @nodoc
abstract mixin class _$UserModelCopyWith<$Res> implements $UserModelCopyWith<$Res> {
  factory _$UserModelCopyWith(_UserModel value, $Res Function(_UserModel) _then) = __$UserModelCopyWithImpl;
@override @useResult
$Res call({
 String id, String name, String email, String? image, bool emailVerified, bool mustChangePassword, bool isAdmin, bool isFirmAdmin, bool isReadOnlyWorkspace, bool isClientWorkspace, String? workspaceRole, bool onboardingRequired, bool isOnboardingAdmin, bool canViewSystemData, bool? twoFactorEnabled, String? restrictedRedirectPath, DateTime? createdAt, DateTime? updatedAt
});




}
/// @nodoc
class __$UserModelCopyWithImpl<$Res>
    implements _$UserModelCopyWith<$Res> {
  __$UserModelCopyWithImpl(this._self, this._then);

  final _UserModel _self;
  final $Res Function(_UserModel) _then;

/// Create a copy of UserModel
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? name = null,Object? email = null,Object? image = freezed,Object? emailVerified = null,Object? mustChangePassword = null,Object? isAdmin = null,Object? isFirmAdmin = null,Object? isReadOnlyWorkspace = null,Object? isClientWorkspace = null,Object? workspaceRole = freezed,Object? onboardingRequired = null,Object? isOnboardingAdmin = null,Object? canViewSystemData = null,Object? twoFactorEnabled = freezed,Object? restrictedRedirectPath = freezed,Object? createdAt = freezed,Object? updatedAt = freezed,}) {
  return _then(_UserModel(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,email: null == email ? _self.email : email // ignore: cast_nullable_to_non_nullable
as String,image: freezed == image ? _self.image : image // ignore: cast_nullable_to_non_nullable
as String?,emailVerified: null == emailVerified ? _self.emailVerified : emailVerified // ignore: cast_nullable_to_non_nullable
as bool,mustChangePassword: null == mustChangePassword ? _self.mustChangePassword : mustChangePassword // ignore: cast_nullable_to_non_nullable
as bool,isAdmin: null == isAdmin ? _self.isAdmin : isAdmin // ignore: cast_nullable_to_non_nullable
as bool,isFirmAdmin: null == isFirmAdmin ? _self.isFirmAdmin : isFirmAdmin // ignore: cast_nullable_to_non_nullable
as bool,isReadOnlyWorkspace: null == isReadOnlyWorkspace ? _self.isReadOnlyWorkspace : isReadOnlyWorkspace // ignore: cast_nullable_to_non_nullable
as bool,isClientWorkspace: null == isClientWorkspace ? _self.isClientWorkspace : isClientWorkspace // ignore: cast_nullable_to_non_nullable
as bool,workspaceRole: freezed == workspaceRole ? _self.workspaceRole : workspaceRole // ignore: cast_nullable_to_non_nullable
as String?,onboardingRequired: null == onboardingRequired ? _self.onboardingRequired : onboardingRequired // ignore: cast_nullable_to_non_nullable
as bool,isOnboardingAdmin: null == isOnboardingAdmin ? _self.isOnboardingAdmin : isOnboardingAdmin // ignore: cast_nullable_to_non_nullable
as bool,canViewSystemData: null == canViewSystemData ? _self.canViewSystemData : canViewSystemData // ignore: cast_nullable_to_non_nullable
as bool,twoFactorEnabled: freezed == twoFactorEnabled ? _self.twoFactorEnabled : twoFactorEnabled // ignore: cast_nullable_to_non_nullable
as bool?,restrictedRedirectPath: freezed == restrictedRedirectPath ? _self.restrictedRedirectPath : restrictedRedirectPath // ignore: cast_nullable_to_non_nullable
as String?,createdAt: freezed == createdAt ? _self.createdAt : createdAt // ignore: cast_nullable_to_non_nullable
as DateTime?,updatedAt: freezed == updatedAt ? _self.updatedAt : updatedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}


}

// dart format on
