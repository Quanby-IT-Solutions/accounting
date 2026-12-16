import 'dart:convert';

import 'package:mobile/features/offline/data/queued_writes.dart';
import 'package:mobile/services/api/offline_interceptors.dart';
import 'package:mobile/features/offline/presentation/offline_save.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/access/access_provider.dart';
import 'package:mobile/core/access/capabilities.dart';
import 'package:mobile/core/lifecycle/resume_revalidation.dart';
import 'package:mobile/core/navigation/destinations.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/staff_access.dart';
import 'package:mobile/features/setup/data/staff_users.dart';
import 'package:mobile/features/setup/presentation/providers/staff_access_provider.dart';
import 'package:mobile/features/setup/presentation/providers/staff_users_provider.dart';
import 'package:mobile/features/workspace/data/workspace_models.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';
import 'package:mobile/shared/widgets/states/view_state.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_list_widgets.dart';
import 'package:mobile/features/setup/presentation/widgets/setup_person_header.dart';
import 'package:mobile/shared/widgets/display/app_avatar.dart';
import 'package:mobile/shared/widgets/lists/grouped_list_card.dart';
import 'package:mobile/shared/widgets/lists/status_pill.dart';

/// One staff member's assigned branch and page checklist (SET-10, M23).
class StaffAccessFormScreen extends ConsumerStatefulWidget {
  const StaffAccessFormScreen({super.key, required this.userId});

  final String userId;

  @override
  ConsumerState<StaffAccessFormScreen> createState() =>
      _StaffAccessFormScreenState();
}

class _StaffAccessFormScreenState extends ConsumerState<StaffAccessFormScreen> {
  Object? _workspace;

  @override
  void initState() {
    super.initState();
    _workspace = ref.read(currentWorkspaceProvider);
  }

  @override
  Widget build(BuildContext context) {
    // A switch closes the screen: another company's selection is never kept
    // or sent (P03).
    ref.listen(currentWorkspaceProvider, (_, next) {
      if (next == _workspace || !mounted) return;
      // Anything open above the screen (the branch menu) closes with it.
      final route = ModalRoute.of(context);
      Navigator.of(context)
        ..popUntil((r) => r == route)
        ..pop();
    });
    final access = ref.watch(accessProvider).value;
    final provider = staffAccessUserProvider(widget.userId);
    return Scaffold(
      appBar: const AppCompactHeader.sub(title: 'Pages and branch'),
      body: access == null
          ? const StateView(ViewState.loading)
          : !access.grant(GrantRoutes.userManagement)
          ? const StateView(ViewState.denied)
          : switch (ref.watch(provider)) {
              AsyncData(:final value?) => _AccessForm(user: value),
              AsyncData() => const Center(
                child: Text('This user is no longer in this company.'),
              ),
              AsyncError(:final error) => StateView(
                viewStateForError(error),
                onRetry: () => ref.invalidate(provider),
              ),
              _ => const StateView(ViewState.loading),
            },
    );
  }
}

class _AccessForm extends ConsumerStatefulWidget {
  const _AccessForm({required this.user});

  final StaffUser user;

  @override
  ConsumerState<_AccessForm> createState() => _AccessFormState();
}

class _AccessFormState extends ConsumerState<_AccessForm> {
  /// The account as it was when the form opened; changes are measured
  /// against it.
  late final StaffUser _saved = widget.user;
  late final Set<String> _pages = {dashboardPage, ..._saved.allowedRoutes};
  late int? _branchId = _saved.branchId;
  String? _branchError;
  String? _banner;
  bool _busy = false;

  /// The intent's key and the body it stands for, kept until the server
  /// answers (P08, P09).
  String? _key;
  String? _keyBody;

  /// RON-318: "Find a page or category".
  String _pageSearch = '';
  final _branchAnchor = GlobalKey();
  final _bannerAnchor = GlobalKey();

  bool get _dirty =>
      !setEquals(_pages, {dashboardPage, ..._saved.allowedRoutes}) ||
      _branchId != _saved.branchId;

  /// Brings the field in error, else the banner, into view.
  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!mounted) return;
    final target = _branchError != null
        ? _branchAnchor.currentContext
        : _bannerAnchor.currentContext;
    if (target != null) revealFirstError(target);
  });

  /// Why this account's access is only shown, never edited here.
  String? get _fixed {
    if (_saved.isPlatformAdmin) {
      return 'Platform administrator accounts are managed elsewhere.';
    }
    return switch (_saved.role) {
      StaffRole.admin =>
        'An Admin works in all of the company’s branches with every company '
            'page. There is nothing to assign.',
      StaffRole.other =>
        'This older account has no role. Choose a role for it in User '
            'Management before changing its access.',
      StaffRole.accountant => null,
    };
  }

  Future<void> _save(List<BranchWorkspace> branches) async {
    if (_busy) return;
    final active = branches.any((b) => b.id == _branchId);
    setState(() {
      _branchError = active ? null : 'Choose an active branch.';
      _banner = active ? null : 'Not saved. Choose a branch.';
    });
    if (!active) {
      _reveal();
      return;
    }
    final changes = staffAccessChanges(
      savedPages: _saved.allowedRoutes,
      pages: _pages,
      savedBranchId: _saved.branchId,
      branchId: _branchId,
    );
    if (changes.isEmpty) {
      Navigator.of(context).pop('No changes to save');
      return;
    }
    final workspace = ref.read(currentWorkspaceProvider);
    bool stillHere() =>
        mounted && ref.read(currentWorkspaceProvider) == workspace;
    setState(() => _busy = true);
    final intent = jsonEncode(changes);
    try {
      if (_keyBody != intent) {
        // The whole page list is sent, so a change made since the form
        // opened must not be overwritten. Not asked again for a resend: the
        // lost save may be what changed it.
        if (await _changedElsewhere()) {
          if (!mounted || !stillHere()) return;
          setState(
            () => _banner =
                'Not saved. This user’s access changed since you opened it. '
                'Go back and open it again.',
          );
          _reveal();
          return;
        }
        if (!mounted || !stillHere()) return;
        _keyBody = intent;
        _key = newIdempotencyKey();
      }
      await ref
          .read(staffUserRepositoryProvider)
          .update(_saved.id, changes, key: _key!);
      if (!mounted || !stillHere()) return;
      ref.invalidate(staffUsersProvider);
      Navigator.of(context).pop('Access saved');
    } on DioException catch (error) {
      if (error.error is StaleContextResponse || !stillHere()) return;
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
              ? 'The answer was lost. Your choices are kept; save again to '
                    'send the same change.'
              : 'Not saved. Your choices are kept. Try again.';
        }
      });
      _reveal();
    } on MalformedStaffUsers {
      if (!mounted || !stillHere()) return;
      setState(() => _banner = 'Not saved. Your choices are kept. Try again.');
      _reveal();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Whether the server's pages or branch differ from what the form opened.
  Future<bool> _changedElsewhere() async {
    final users = await ref
        .read(staffUserRepositoryProvider)
        .load(companyId: _saved.companyId!);
    final now = users.where((user) => user.id == _saved.id).firstOrNull;
    return now == null ||
        now.branchId != _saved.branchId ||
        !setEquals(now.allowedRoutes.toSet(), _saved.allowedRoutes.toSet());
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final access = ref.watch(accessProvider).value;
    final availability = access == null
        ? ActionAvailability.hidden
        : queueableAvailability(
            access,
            Capability.setupUserManage,
            ref.watch(resumeRevalidationProvider),
          );
    final fixed = _fixed;
    final canEdit =
        availability == ActionAvailability.enabled && fixed == null && !_busy;
    final branches = fixed == null ? ref.watch(staffBranchesProvider) : null;
    final banner = _banner;
    final footer =
        branches != null &&
            availability != ActionAvailability.hidden &&
            availability != ActionAvailability.readOnly
        ? <Widget>[
            Semantics(
              liveRegion: true,
              container: true,
              child: Text(
                _dirty ? 'Unsaved changes' : 'All changes saved',
                style: AppTypography.helper(theme),
              ),
            ),
            const SizedBox(height: 4),
            Text(
              'Saving a change signs this person out of their sessions.',
              style: AppTypography.helper(theme),
            ),
            const SizedBox(height: 8),
            FilledButton(
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(AppSizes.control),
              ),
              onPressed: canEdit && branches.hasValue && _dirty
                  ? () => _save(branches.requireValue)
                  : null,
              child: Text(_busy ? 'Saving…' : 'Save access'),
            ),
          ]
        : const <Widget>[];
    final sections = <Widget>[
      if (banner != null) FormErrorBanner(key: _bannerAnchor, message: banner),
      _header(theme),
      if (availability != ActionAvailability.enabled)
        _note(
          disabledReason(availability) ??
              'Only a company Admin can manage users.',
        ),
      if (fixed != null) _note(fixed),
      if (branches != null) ...[
        FormSection(
          title: 'Branch access',
          children: [
            KeyedSubtree(key: _branchAnchor, child: _branch(branches, canEdit)),
          ],
        ),
        _checklist(theme, canEdit),
      ],
    ];
    return UnsavedChangesGuard(
      dirty: canEdit && branches != null && _dirty,
      child: ActionFooterLayout(
        actions: footer,
        // Not lazy: the whole checklist is laid out and read in order.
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
    );
  }

  /// Who the access belongs to: avatar, name, email and role.
  Widget _header(ThemeData theme) => SetupPersonHeader(
    name: _saved.name,
    email: _saved.email,
    tags: [
      StatusPill(_saved.role.label, tone: StatusTone.tag),
      if (_saved.isSuspended) const StatusPill('Inactive'),
    ],
  );

  /// The page grants, one hairline group per area (the web's categories).
  /// A row is its page, with the box at the right; the whole row toggles.
  Widget _checklist(ThemeData theme, bool canEdit) {
    final colors = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Pages',
            style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(
          'The pages this person can open. ${_pages.length} selected.',
          style: AppTypography.helper(theme),
        ),
        const SizedBox(height: AppSpacing.s8),
        TextField(
          key: const ValueKey('page-search'),
          decoration: const InputDecoration(
            labelText: 'Find a page or category',
            prefixIcon: Icon(Icons.search),
            border: OutlineInputBorder(),
          ),
          onChanged: (value) => setState(() => _pageSearch = value),
        ),
        Wrap(
          spacing: AppSpacing.s8,
          children: [
            TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: canEdit
                  ? () => setState(() => _pages.addAll(allStaffPages))
                  : null,
              child: const Text('Select all'),
            ),
            TextButton(
              style: TextButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: canEdit
                  ? () => setState(
                      () => _pages
                        ..clear()
                        ..add(dashboardPage),
                    )
                  : null,
              child: const Text('Clear'),
            ),
          ],
        ),
        if (findStaffPages(_pageSearch).isEmpty)
          _note('No pages match this search.'),
        for (final (category, pages) in findStaffPages(_pageSearch)) ...[
          const SizedBox(height: AppSpacing.s8),
          AppGroupLabel(category),
          GroupedListCard(
            children: [
              for (final page in pages)
                // Dashboard is a lock row: not tappable, at normal contrast
                // (UIUX P11), not the greyed disabled look.
                CheckboxListTile(
                  key: ValueKey('page-${page.route}'),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: AppSpacing.s16,
                  ),
                  controlAffinity: ListTileControlAffinity.trailing,
                  title: Text(page.label),
                  subtitle: page.route == dashboardPage
                      ? const Text('Always included')
                      : null,
                  secondary: page.route == dashboardPage
                      ? ExcludeSemantics(
                          child: Icon(
                            Icons.lock_outline,
                            color: colors.onSurfaceVariant,
                          ),
                        )
                      : null,
                  enabled: page.route == dashboardPage ? true : null,
                  fillColor: page.route == dashboardPage
                      ? WidgetStatePropertyAll(BrandColors.accentInk(colors))
                      : null,
                  checkColor: page.route == dashboardPage
                      ? colors.surface
                      : null,
                  value: _pages.contains(page.route),
                  onChanged: canEdit && page.route != dashboardPage
                      ? (on) => setState(() {
                          on == true
                              ? _pages.add(page.route)
                              : _pages.remove(page.route);
                        })
                      : null,
                ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _branch(AsyncValue<List<BranchWorkspace>> branches, bool canEdit) =>
      switch (branches) {
        AsyncData(:final value) => DropdownButtonFormField<int>(
          key: const ValueKey('branch'),
          // A branch that is no longer active is not offered.
          initialValue: value.any((b) => b.id == _branchId) ? _branchId : null,
          isExpanded: true,
          decoration: InputDecoration(
            labelText: 'Assigned branch',
            helperText: 'Staff work only in their assigned branch.',
            helperMaxLines: 3,
            errorText: _branchError,
            errorMaxLines: 3,
          ),
          items: [
            for (final branch in value)
              DropdownMenuItem(value: branch.id, child: Text(branch.label)),
          ],
          onChanged: canEdit ? (id) => setState(() => _branchId = id) : null,
        ),
        AsyncError() => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _note('Branches could not be loaded.'),
            TextButton(
              onPressed: () => ref.invalidate(staffBranchesProvider),
              child: const Text('Retry'),
            ),
          ],
        ),
        _ => const LinearProgressIndicator(),
      };

  Widget _note(String text) => SetupNote(text);
}
