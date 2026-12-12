import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/navigation/unsaved_changes_guard.dart';
import 'package:mobile/features/account/data/account_profile.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/calendar_date_field.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';

const saveProfileLabel = 'Save profile';

const _labels = <String, (String, String?, TextInputType)>{
  'name': ('Display name', null, TextInputType.name),
  'firstname': ('First name', null, TextInputType.name),
  'lastname': ('Last name', null, TextInputType.name),
  'fullname': ('Full name', null, TextInputType.name),
  'phoneNumber': ('Phone number', null, TextInputType.phone),
  'address': ('Address', null, TextInputType.streetAddress),
  'nationality': ('Nationality', null, TextInputType.text),
  'birthdate': ('Birth date', 'YYYY-MM-DD', TextInputType.datetime),
  'gender': ('Gender', null, TextInputType.text),
};

/// The user's own details (`users.update`, self fields only).
class ProfileSection extends ConsumerStatefulWidget {
  const ProfileSection({
    super.key,
    required this.userId,
    required this.profile,
    required this.canEdit,
    this.layout,
  });

  /// Places the section, its pinned footer actions and the saved display
  /// name on the screen; without it the footer follows the fields.
  final Widget Function(
    BuildContext context,
    Widget section,
    List<Widget> footer,
    String name,
  )?
  layout;

  final String userId;
  final AccountProfile profile;
  final bool canEdit;

  @override
  ConsumerState<ProfileSection> createState() => _ProfileSectionState();
}

class _ProfileSectionState extends ConsumerState<ProfileSection> {
  late Map<String, String> _saved = widget.profile.fields;
  late final Map<String, TextEditingController> _text = {
    for (final key in selfProfileKeys)
      key: TextEditingController(text: _saved[key]),
  };
  final _errors = <String, String>{};
  String? _banner;
  bool _justSaved = false;
  bool _busy = false;

  /// The intent's key, kept until the server answers (P08, P09).
  String? _key;

  @override
  void dispose() {
    for (final controller in _text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  /// Fields that differ from what is saved.
  Map<String, String> get _changes => {
    for (final key in selfProfileKeys)
      if (_text[key]!.text.trim() != _saved[key]!.trim())
        key: _text[key]!.text.trim(),
  };

  void _edited(String key) => setState(() {
    _errors.remove(key);
    _justSaved = false;
    // A new edit is a new intent.
    _key = null;
  });

  Future<void> _save() async {
    if (_busy || !widget.canEdit) return;
    final changes = _changes;
    final errors = {
      if (changes['name'] == '') 'name': 'Enter your display name.',
      if (changes['birthdate'] case final date?
          when date.isNotEmpty &&
              !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date))
        'birthdate': 'Use YYYY-MM-DD.',
    };
    setState(() {
      _errors
        ..clear()
        ..addAll(errors);
      _banner = null;
      _busy = errors.isEmpty;
    });
    if (errors.isNotEmpty) return;
    final key = _key ??= newIdempotencyKey();
    try {
      final profile = await ref
          .read(accountRepositoryProvider)
          .update(widget.userId, changes, key: key);
      if (!mounted) return;
      _key = null;
      setState(() {
        _saved = profile.fields;
        for (final field in selfProfileKeys) {
          _text[field]!.text = profile.fields[field]!;
        }
        _justSaved = true;
      });
    } on Object catch (error) {
      if (!mounted) return;
      final message = accountFailureMessage(error);
      setState(() {
        if (error is DioException && !responseLost(error)) _key = null;
        _banner = message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final enabled = widget.canEdit && !_busy;
    final dirty = _changes.isNotEmpty;
    final status = Semantics(
      liveRegion: true,
      child: Text(
        dirty
            ? 'Unsaved changes'
            : _justSaved
            ? 'Profile saved'
            : 'All changes saved',
        style: AppTypography.helper(theme),
      ),
    );
    final section = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          header: true,
          child: Text('Profile', style: theme.textTheme.titleMedium),
        ),
        if (!widget.canEdit) status,
        for (final key in selfProfileKeys) ...[
          const SizedBox(height: 16),
          if (key == 'birthdate')
            CalendarDateField(
              label: _labels[key]!.$1,
              controller: _text[key]!,
              enabled: enabled,
              helperText: _labels[key]!.$2,
              errorText: _errors[key],
              clearable: true,
              lastDate: DateTime.now(),
              onChanged: (_) => _edited(key),
            )
          else
            TextFormField(
              controller: _text[key],
              enabled: enabled,
              keyboardType: _labels[key]!.$3,
              onChanged: (_) => _edited(key),
              decoration: InputDecoration(
                labelText: _labels[key]!.$1,
                helperText: _labels[key]!.$2,
                errorText: _errors[key],
                border: const OutlineInputBorder(),
              ),
            ),
        ],
      ],
    );
    final footer = <Widget>[
      if (widget.canEdit) ...[
        if (_banner case final banner?) ...[
          FormErrorBanner(message: banner),
          const SizedBox(height: 8),
        ],
        status,
        const SizedBox(height: 8),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: enabled && dirty ? _save : null,
          child: Text(_busy ? 'Saving…' : saveProfileLabel),
        ),
      ],
    ];
    final name = _saved['name'] ?? '';
    return UnsavedChangesGuard(
      dirty: dirty,
      child:
          widget.layout?.call(context, section, footer, name) ??
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [section, const SizedBox(height: 16), ...footer],
          ),
    );
  }
}
