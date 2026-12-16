import 'dart:convert';

import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/auth/domain/password_policy.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_person_header.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

final _emailShape = RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$');

/// Add or edit one staff account, or deactivate it (SET-9). Page grants and
/// branch reassignment are SET-10.
class StaffUserFormScreen extends ConsumerStatefulWidget {
  const StaffUserFormScreen({super.key, this.user});

  /// `null` adds a new user.
  final StaffUser? user;

  @override
  ConsumerState<StaffUserFormScreen> createState() =>
      _StaffUserFormScreenState();
}

class _StaffUserFormScreenState extends ConsumerState<StaffUserFormScreen> {
  late final TextEditingController _email;
  late final TextEditingController _name;
  late final TextEditingController _fullname;
  late final TextEditingController _username;
  late final TextEditingController _position;
  final _password = TextEditingController();
  bool _showPassword = false;
  String? _role;
  int? _branchId;
  final _errors = <String, String>{};
  String? _banner;
  bool _busy = false;
  Object? _workspace;
  final _anchors = <String, GlobalKey>{};
  final _bannerAnchor = GlobalKey();

  /// The intent's key and the body it stands for, kept until the server
  /// answers (P08, P09). The temporary password is never part of that copy;
  /// typing in its field starts a new intent instead.
  String? _key;
  String? _keyBody;

  StaffUser? get _saved => widget.user;

  /// The role the saved account shows; `null` for a legacy "Other" account.
  String? get _savedRole => switch (_saved?.role) {
    StaffRole.admin => adminRole,
    StaffRole.accountant => accountantRole,
    _ => null,
  };

  /// A new Accountant, or an Admin becoming one, needs one active branch.
  bool get _needsBranch =>
      _role == accountantRole &&
      (_saved == null || (_role != _savedRole && _saved!.branchId == null));

  @override
  void initState() {
    super.initState();
    final user = _saved;
    _email = TextEditingController(text: user?.email);
    _name = TextEditingController(text: user?.name);
    _fullname = TextEditingController(text: user?.fullname);
    _username = TextEditingController(text: user?.username);
    _position = TextEditingController(text: user?.position);
    _role = user == null ? accountantRole : _savedRole;
    _workspace = ref.read(currentWorkspaceProvider);
    // The footer status and the discard guard follow the typed text.
    for (final controller in [
      _email,
      _name,
      _fullname,
      _username,
      _position,
      _password,
    ]) {
      controller.addListener(() => setState(() {}));
    }
  }

  bool get _dirty {
    final user = _saved;
    return _email.text != (user?.email ?? '') ||
        _name.text != (user?.name ?? '') ||
        _fullname.text != (user?.fullname ?? '') ||
        _username.text != (user?.username ?? '') ||
        _position.text != (user?.position ?? '') ||
        _password.text.isNotEmpty ||
        _branchId != null ||
        _role != (user == null ? accountantRole : _savedRole);
  }

  GlobalKey _anchor(String key) => _anchors.putIfAbsent(key, GlobalKey.new);

  /// Brings the first field in error, else the banner, into view.
  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!mounted) return;
    var target = _bannerAnchor.currentContext;
    for (final key in ['email', 'name', 'password', 'branchId']) {
      final field = _anchors[key]?.currentContext;
      if (_errors.containsKey(key) && field != null) {
        target = field;
        break;
      }
    }
    if (target != null) revealFirstError(target);
  });

  @override
  void dispose() {
    for (final controller in [
      _email,
      _name,
      _fullname,
      _username,
      _position,
      _password,
    ]) {
      controller.dispose();
    }
    super.dispose();
  }

  bool _stillHere(Object? workspace) =>
      mounted && ref.read(currentWorkspaceProvider) == workspace;

  Future<void> _save() async {
    final user = _saved;
    final email = _email.text.trim().toLowerCase();
    final name = _name.text.trim();
    final errors = <String, String>{
      if (!_emailShape.hasMatch(email)) 'email': 'Enter a valid email address.',
      if (name.isEmpty) 'name': 'Display name is required.',
      if (_needsBranch && _branchId == null)
        'branchId': 'Choose an active branch.',
      if (user == null && !isPasswordValid(_password.text))
        'password': passwordChecks(
          _password.text,
        ).firstWhere((check) => !check.met).label,
    };
    setState(() {
      _errors
        ..clear()
        ..addAll(errors);
      _banner = errors.isEmpty
          ? null
          : 'Not saved. Check the highlighted fields.';
    });
    if (errors.isNotEmpty) {
      _reveal();
      return;
    }
    final optional = {
      'fullname': (_fullname.text.trim(), user?.fullname),
      'username': (_username.text.trim(), user?.username),
      'position': (_position.text.trim(), user?.position),
    };
    if (user == null) {
      await _send({
        'email': email,
        'name': name,
        for (final entry in optional.entries)
          if (entry.value.$1.isNotEmpty) entry.key: entry.value.$1,
        'password': _password.text,
        'role': _role,
        if (_needsBranch) 'branchId': _branchId,
      }, done: 'User added. They must change the password at first sign-in.');
      return;
    }
    final changes = <String, Object?>{
      if (email != user.email.toLowerCase()) 'email': email,
      if (name != user.name) 'name': name,
      for (final entry in optional.entries)
        if (entry.value.$1 != entry.value.$2) entry.key: entry.value.$1,
      if (_role != null && _role != _savedRole) 'role': _role,
      if (_needsBranch) 'branchId': _branchId,
    };
    if (changes.isEmpty) {
      Navigator.of(context).pop('No changes to save');
      return;
    }
    await _send(changes, done: 'User saved');
  }

  Future<void> _deactivate() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Deactivate this user?'),
        content: const Text(
          'They are signed out and can no longer sign in. The account and its '
          'records are kept.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Deactivate'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _send({'isSuspended': true}, done: 'User deactivated');
  }

  /// SET-15: the web's "Account active" switch turned back on
  /// (`isSuspended: false`). Never for your own account; the server checks
  /// again.
  Future<void> _reactivate() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Reactivate this user?'),
        content: const Text(
          'They can sign in again. The account keeps its saved pages and '
          'branch.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Reactivate'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _send({'isSuspended': false}, done: 'User reactivated');
  }

  Future<void> _send(Map<String, Object?> body, {required String done}) async {
    if (_busy) return;
    final workspace = ref.read(currentWorkspaceProvider);
    final user = _saved;
    setState(() {
      _busy = true;
      _banner = null;
    });
    final intent = jsonEncode({...body}..remove('password'));
    if (_keyBody != intent) {
      _keyBody = intent;
      _key = newIdempotencyKey();
    }
    final repository = ref.read(staffUserRepositoryProvider);
    try {
      if (user == null) {
        await repository.create(body, key: _key!);
      } else {
        await repository.update(user.id, body, key: _key!);
      }
      if (!mounted || !_stillHere(workspace)) return;
      _password.clear();
      ref.invalidate(staffUsersProvider);
      Navigator.of(context).pop(done);
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !_stillHere(workspace)) return;
      if (error.error is QueuedOffline) {
        _keyBody = null;
        if (mounted) Navigator.of(context).pop(queuedMessage);
        return;
      }
      final refusal = staffUserRefusalOf(error);
      setState(() {
        if (!responseLost(error)) _keyBody = null;
        if (refusal != null) {
          _banner = 'Not saved: ${refusal.message}';
        } else if (error.response?.statusCode == 403) {
          _banner =
              'Not saved. The server did not accept this change for your '
              'account in this workspace.';
        } else if (error.error is WritesPaused) {
          _banner = 'Not saved: $checkingAccessReason';
        } else {
          _banner = responseLost(error)
              ? 'The answer was lost. Your entries are kept; save again to '
                    'send the same change.'
              : 'Not saved. Your entries are kept. Try again.';
        }
      });
      _reveal();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    // A switch closes the form: nothing typed for another company is kept
    // or sent (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next == _workspace || !mounted) return;
      // Anything open above the form (a menu, the confirmation) closes too.
      final route = ModalRoute.of(context);
      Navigator.of(context)
        ..popUntil((r) => r == route)
        ..pop();
    });
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupUserManage,
            ref.watch(resumeRevalidationProvider),
          );
    final user = _saved;
    final self =
        user != null && user.id == ref.watch(currentWorkspaceProvider)?.userId;
    final platformOnly = user != null && user.isPlatformAdmin && !self;
    final canEdit =
        availability == ActionAvailability.enabled && !platformOnly && !_busy;
    final shown =
        availability != ActionAvailability.hidden &&
        availability != ActionAvailability.readOnly &&
        !platformOnly;
    final banner = _banner;
    final deactivate = shown && user != null && !self && !user.isSuspended;
    // SET-15: the web's Active switch, off for your own account.
    final reactivate = shown && user != null && !self && user.isSuspended;
    final footer = shown
        ? <Widget>[
            if (user != null || _dirty) ...[
              Semantics(
                liveRegion: true,
                container: true,
                child: Text(
                  _dirty ? 'Unsaved changes' : 'All changes saved',
                  style: AppTypography.helper(theme),
                ),
              ),
              const SizedBox(height: 8),
            ],
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.control),
              ),
              onPressed: canEdit && (user == null || _dirty) ? _save : null,
              child: Text(
                _busy
                    ? 'Saving…'
                    : user == null
                    ? 'Create user'
                    : 'Save user',
              ),
            ),
          ]
        : const <Widget>[];
    final sections = <Widget>[
      if (banner != null) FormErrorBanner(key: _bannerAnchor, message: banner),
      if (availability != ActionAvailability.enabled)
        _note(
          disabledReason(availability) ??
              'Only a company Admin can manage users.',
        ),
      if (platformOnly)
        _note('Platform administrator accounts are managed elsewhere.'),
      // UIUX-P5: who it is first, then what they sign in with, then what
      // they may do.
      if (user != null) _identity(theme, user, self),
      FormSection(
        title: 'Account',
        children: [
          _field(_email, 'email', 'Email', canEdit, email: true),
          if (self) _note('Changing your own email signs you out.'),
          _field(_name, 'name', 'Display name', canEdit),
          _field(_fullname, 'fullname', 'Full name', canEdit),
          _field(_username, 'username', 'Username', canEdit),
        ],
      ),
      FormSection(
        title: 'Role and branch',
        children: [
          _field(_position, 'position', 'Position', canEdit),
          DropdownButtonFormField<String>(
            key: const ValueKey('role'),
            initialValue: _role,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'Role',
              helperText: self ? 'You can not change your own role.' : null,
              helperMaxLines: 3,
            ),
            items: const [
              DropdownMenuItem(value: adminRole, child: Text('Admin')),
              DropdownMenuItem(
                value: accountantRole,
                child: Text('Accountant (Cashier)'),
              ),
            ],
            onChanged: canEdit && !self
                ? (value) => setState(() => _role = value)
                : null,
          ),
          ..._branch(canEdit),
          if (user == null && _role == accountantRole)
            _note(
              'A new Accountant starts with the standard Accountant pages.',
            ),
        ],
      ),
      if (user == null)
        FormSection(
          title: 'Password',
          children: [_passwordField(theme, canEdit)],
        ),
      if (user != null && (user.isSuspended || deactivate || reactivate))
        FormSection(
          title: 'Status',
          children: [
            if (user.isSuspended)
              _note('This user is deactivated and can not sign in.'),
            if (deactivate)
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: theme.colorScheme.error,
                ),
                onPressed: canEdit ? _deactivate : null,
                child: const Text('Deactivate user'),
              ),
            if (reactivate)
              OutlinedButton(
                onPressed: canEdit ? _reactivate : null,
                child: const Text('Reactivate user'),
              ),
          ],
        ),
    ];
    return UnsavedChangesGuard(
      dirty: canEdit && _dirty,
      child: Scaffold(
        appBar: AppCompactHeader.sub(title: user == null ? 'Add user' : 'User'),
        body: ActionFooterLayout(
          actions: footer,
          // Not lazy: a field scrolled away must keep its place.
          builder: (context, inline) => ListView(
            padding: AppLayout.scrollPadding(context, const EdgeInsets.all(16)),
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < sections.length; i++) ...[
                    if (i > 0) const SizedBox(height: AppSpacing.s24),
                    sections[i],
                  ],
                  ...inline,
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _passwordField(ThemeData theme, bool canEdit) => Column(
    key: _anchor('password'),
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      TextFormField(
        key: const ValueKey('password'),
        controller: _password,
        enabled: canEdit,
        obscureText: !_showPassword,
        autocorrect: false,
        enableSuggestions: false,
        // Not the signed-in Admin's password: no autofill or saving.
        keyboardType: TextInputType.visiblePassword,
        autofillHints: const [],
        enableIMEPersonalizedLearning: false,
        // The server's receipt ignores the password, so a changed one
        // must not reuse the key.
        onChanged: (_) => _keyBody = null,
        decoration: InputDecoration(
          labelText: 'Temporary password',
          errorText: _errors['password'],
          errorMaxLines: 3,
          suffixIcon: IconButton(
            tooltip: _showPassword ? 'Hide password' : 'Show password',
            onPressed: () => setState(() => _showPassword = !_showPassword),
            icon: Icon(_showPassword ? Icons.visibility_off : Icons.visibility),
          ),
        ),
      ),
      // Stays in view beside an error (UIUX P6).
      const SizedBox(height: 4),
      Text(
        '12 to 128 characters with upper and lower case, a number and a '
        'symbol. Changed at first sign-in.',
        style: AppTypography.helper(theme),
      ),
    ],
  );

  List<Widget> _branch(bool canEdit) {
    if (_role == adminRole) {
      return [_note('An Admin works in all of the company’s branches.')];
    }
    if (_role != accountantRole) return const [];
    final branches = ref.watch(staffBranchesProvider);
    if (!_needsBranch) {
      final id = _saved?.branchId;
      final match = branches.value?.where((b) => b.id == id).firstOrNull;
      return [
        _note(
          'Branch: ${match?.label ?? (id == null ? 'not assigned' : 'assigned')}'
          '. Change it under Pages and branch access.',
        ),
      ];
    }
    return switch (branches) {
      AsyncData(:final value) => [
        KeyedSubtree(
          key: _anchor('branchId'),
          child: DropdownButtonFormField<int>(
            key: const ValueKey('branch'),
            initialValue: _branchId,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'Branch',
              errorText: _errors['branchId'],
              errorMaxLines: 3,
            ),
            items: [
              for (final branch in value)
                DropdownMenuItem(value: branch.id, child: Text(branch.label)),
            ],
            onChanged: canEdit ? (id) => setState(() => _branchId = id) : null,
          ),
        ),
      ],
      AsyncError() => [
        _note('Branches could not be loaded.'),
        TextButton(
          onPressed: () => ref.invalidate(staffBranchesProvider),
          child: const Text('Retry'),
        ),
      ],
      _ => const [LinearProgressIndicator()],
    };
  }

  Widget _note(String text) =>
      Text(text, style: AppTypography.helper(Theme.of(context)));

  /// The saved account at the top of the form: who is being edited, and
  /// whether they can sign in.
  Widget _identity(ThemeData theme, StaffUser user, bool self) =>
      SetupPersonHeader(
        name: user.name,
        email: user.email,
        tags: [
          if (self) const StatusPill('You', tone: StatusTone.tag),
          if (user.isSuspended) const StatusPill('Inactive'),
          if (user.locked) const StatusPill('Locked', tone: StatusTone.tag),
        ],
      );

  Widget _field(
    TextEditingController controller,
    String key,
    String label,
    bool enabled, {
    bool email = false,
  }) => KeyedSubtree(
    key: _anchor(key),
    child: TextFormField(
      key: ValueKey(key),
      controller: controller,
      enabled: enabled,
      keyboardType: email ? TextInputType.emailAddress : TextInputType.text,
      autocorrect: !email,
      decoration: InputDecoration(
        labelText: label,
        errorText: _errors[key],
        errorMaxLines: 3,
      ),
    ),
  );
}
