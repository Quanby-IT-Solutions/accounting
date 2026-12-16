import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/account/data/account_image.dart';
import 'package:mobile/features/account/data/account_profile.dart';
import 'package:mobile/features/account/presentation/providers/account_provider.dart';
import 'package:mobile/features/account/presentation/widgets/signature_pad.dart';
import 'package:mobile/features/invoices/data/ocr_capture.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:mobile/shared/widgets/forms/form_error_banner.dart';

/// The two images a user keeps on their own account.
enum AccountImageSlot {
  avatar(
    title: 'Profile photo',
    noun: 'photo',
    takeLabel: 'Take photo now',
    folder: 'profile',
    maxSide: avatarMaxSide,
    empty: 'No photo saved.',
  ),
  signature(
    title: 'Signature',
    noun: 'signature',
    takeLabel: 'Photograph signature',
    folder: 'signatures',
    maxSide: signatureMaxSide,
    empty: 'No signature saved.',
  );

  const AccountImageSlot({
    required this.title,
    required this.noun,
    required this.takeLabel,
    required this.folder,
    required this.maxSide,
    required this.empty,
  });

  final String title;
  final String noun;
  final String takeLabel;
  final String folder;
  final double maxSide;
  final String empty;
}

/// One image: preview, pick (camera, photos or a file), save and remove.
/// Saving uploads the file, then stores its URL for [userId], the signed-in
/// user. A failure keeps the picked image.
class ImageSection extends ConsumerStatefulWidget {
  const ImageSection({
    super.key,
    required this.slot,
    required this.userId,
    required this.saved,
    required this.canEdit,
  });

  final AccountImageSlot slot;
  final String userId;
  final String? saved;
  final bool canEdit;

  @override
  ConsumerState<ImageSection> createState() => _ImageSectionState();
}

class _ImageSectionState extends ConsumerState<ImageSection> {
  late String? _saved = widget.saved;
  PreparedImage? _picked;

  /// The picked image's URL once uploaded, so a retry does not upload again.
  String? _uploaded;
  String? _error;
  String? _notice;
  bool _busy = false;

  /// RON-381: "Update" was tapped, so the ways to replace the saved
  /// signature are shown.
  bool _updating = false;

  /// The save's key and the value it saves, kept until the server answers.
  (String?, String)? _intent;

  AccountImageSlot get _slot => widget.slot;

  Future<void> _pick(
    Future<Uint8List?> Function(AccountImagePicker picker) source,
  ) async {
    if (_busy || !widget.canEdit) return;
    final picker = ref.read(accountImagePickerProvider);
    final clean = ref.read(signatureCleanerProvider);
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final bytes = await source(picker);
      if (bytes == null || !mounted) return;
      var image = await prepareAccountImage(
        bytes,
        convertHeic: picker.convertHeic,
      );
      if (_slot == AccountImageSlot.signature) image = await clean(image);
      if (!mounted) return;
      setState(() {
        _picked = image;
        _uploaded = null;
        _intent = null;
      });
    } on OcrCaptureProblem catch (problem) {
      if (mounted) setState(() => _error = problem.message);
    } on AccountImageProblem catch (problem) {
      if (mounted) setState(() => _error = problem.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// RON-318: a drawn signature is picked like a chosen one. It needs no
  /// clean-up: the pad draws black strokes on nothing, as the web's canvas.
  Future<void> _draw() async {
    if (_busy || !widget.canEdit) return;
    final drawn = await Navigator.of(context).push<PreparedImage>(
      MaterialPageRoute(builder: (_) => const SignaturePadScreen()),
    );
    if (drawn == null || !mounted) return;
    setState(() {
      _picked = drawn;
      _uploaded = null;
      _intent = null;
      _error = null;
      _notice = null;
    });
  }

  /// Stores [value] (an uploaded file's URL, or `null` to remove).
  Future<void> _store(String? value) async {
    final previous = _intent;
    final intent = previous != null && previous.$1 == value
        ? previous
        : (value, newIdempotencyKey());
    _intent = intent;
    final repository = ref.read(accountRepositoryProvider);
    switch (_slot) {
      case AccountImageSlot.avatar:
        await repository.update(widget.userId, {
          'image': value,
        }, key: intent.$2);
      case AccountImageSlot.signature:
        await repository.setSignature(widget.userId, value, key: intent.$2);
    }
  }

  Future<void> _run({required bool remove}) async {
    if (_busy || !widget.canEdit) return;
    final picked = _picked;
    if (!remove && picked == null) return;
    setState(() {
      _busy = true;
      _error = null;
      _notice = null;
    });
    try {
      final value = remove
          ? null
          : _uploaded ??= await ref
                .read(accountRepositoryProvider)
                .upload(picked!, folder: _slot.folder);
      if (!mounted) return;
      await _store(value);
      if (!mounted) return;
      setState(() {
        _saved = value;
        _picked = null;
        _uploaded = null;
        _intent = null;
        _updating = false;
        _notice = remove ? '${_slot.title} removed.' : '${_slot.title} saved.';
      });
    } on Object catch (error) {
      if (!mounted) return;
      final message = accountFailureMessage(error);
      setState(() {
        if (error is DioException && !responseLost(error)) {
          _intent = null;
          // A refused URL is uploaded afresh next time.
          final status = error.response?.statusCode ?? 0;
          if (status >= 400 && status < 500) _uploaded = null;
        }
        _error = message;
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirmRemove() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Remove your ${_slot.noun}?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (confirmed == true && mounted) await _run(remove: true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final enabled = widget.canEdit && !_busy;
    final noun = _slot.noun;
    final signature = _slot == AccountImageSlot.signature;
    // A saved signature keeps the ways to replace it behind "Update".
    final offerUpdate =
        signature &&
        widget.canEdit &&
        _saved != null &&
        _picked == null &&
        !_updating;
    return Column(
      key: ValueKey(_slot),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            _slot.title,
            style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        if (signature && (_picked != null || _saved != null))
          _SignatureFrame(
            showUpdate: offerUpdate,
            onUpdate: enabled ? () => setState(() => _updating = true) : null,
            child: _preview(theme),
          )
        else
          _preview(theme),
        // UIUX-P5: an icon and words on the danger wash, never red text.
        if (_error case final error?)
          Padding(
            padding: const EdgeInsets.only(top: AppSpacing.s12),
            child: FormErrorBanner(message: error),
          ),
        if (_notice case final notice?)
          Semantics(
            liveRegion: true,
            child: Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(notice),
            ),
          ),
        if (_busy) ...[
          const SizedBox(height: 8),
          LinearProgressIndicator(semanticsLabel: 'Working on your $noun'),
        ],
        if (widget.canEdit) ...[
          const SizedBox(height: AppSpacing.s12),
          Wrap(
            spacing: AppSpacing.s8,
            runSpacing: AppSpacing.s8,
            children: [
              if (!offerUpdate) ...[
                if (signature)
                  OutlinedButton.icon(
                    onPressed: enabled ? _draw : null,
                    icon: const Icon(Icons.draw_outlined),
                    label: const Text('Draw signature'),
                  ),
                OutlinedButton.icon(
                  onPressed: enabled
                      ? () => _pick((p) => p.takePhoto(_slot.maxSide))
                      : null,
                  icon: const Icon(Icons.photo_camera_outlined),
                  label: Text(_slot.takeLabel),
                ),
                OutlinedButton.icon(
                  onPressed: enabled
                      ? () => _pick((p) => p.choosePhoto(_slot.maxSide))
                      : null,
                  icon: const Icon(Icons.photo_library_outlined),
                  label: Text('Choose $noun'),
                ),
                // Needs no permission: the way in when camera or photo access
                // is refused.
                OutlinedButton.icon(
                  onPressed: enabled
                      ? () => _pick((p) => p.chooseFile())
                      : null,
                  icon: const Icon(Icons.upload_file_outlined),
                  label: Text('Choose $noun file'),
                ),
              ],
              if (_picked != null) ...[
                FilledButton(
                  onPressed: enabled ? () => _run(remove: false) : null,
                  child: Text('Save $noun'),
                ),
                TextButton(
                  onPressed: enabled
                      ? () => setState(() {
                          _picked = null;
                          _uploaded = null;
                          _intent = null;
                          _error = null;
                        })
                      : null,
                  child: Text('Discard $noun'),
                ),
              ] else if (_saved != null)
                TextButton(
                  onPressed: enabled ? _confirmRemove : null,
                  child: Text('Remove $noun'),
                ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _preview(ThemeData theme) {
    final picked = _picked;
    final saved = _saved;
    if (picked == null && saved == null) {
      return Text(_slot.empty, style: AppTypography.helper(theme));
    }
    const unavailable = Text('The saved image cannot be previewed here.');
    Widget image(Uint8List bytes, String label) => Align(
      alignment: Alignment.centerLeft,
      child: Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          // Signatures are black on transparent: keep them on white.
          color: _slot != AccountImageSlot.signature
              ? null
              : theme.brightness == Brightness.light
              ? theme.colorScheme.surface
              : theme.colorScheme.inverseSurface,
          borderRadius: AppRadii.mediumRadius,
        ),
        constraints: const BoxConstraints(maxHeight: 120, maxWidth: 320),
        child: Image.memory(
          bytes,
          semanticLabel: label,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => unavailable,
        ),
      ),
    );
    if (picked != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          image(picked.bytes, 'New ${_slot.noun}, not saved yet'),
          Text('Not saved yet.', style: theme.textTheme.bodySmall),
        ],
      );
    }
    return switch (ref.watch(accountImageBytesProvider(saved!))) {
      AsyncData(:final value) =>
        value == null ? unavailable : image(value, 'Saved ${_slot.noun}'),
      AsyncError() => unavailable,
      _ => const Align(
        alignment: Alignment.centerLeft,
        child: CircularProgressIndicator(),
      ),
    };
  }
}

/// The signature in an outlined box, with "Update" at its side (RON-381), or
/// under it at large text.
class _SignatureFrame extends StatelessWidget {
  const _SignatureFrame({
    required this.child,
    required this.showUpdate,
    required this.onUpdate,
  });

  final Widget child;
  final bool showUpdate;
  final VoidCallback? onUpdate;

  @override
  Widget build(BuildContext context) {
    final frame = Container(
      padding: const EdgeInsets.all(AppSpacing.s12),
      decoration: BoxDecoration(
        border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
        borderRadius: AppRadii.mediumRadius,
      ),
      child: child,
    );
    if (!showUpdate) return frame;
    final update = FilledButton.tonal(
      onPressed: onUpdate,
      child: const Text('Update', semanticsLabel: 'Update signature'),
    );
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          frame,
          const SizedBox(height: AppSpacing.s8),
          update,
        ],
      );
    }
    return Row(
      children: [
        Expanded(child: frame),
        const SizedBox(width: AppSpacing.s12),
        update,
      ],
    );
  }
}
