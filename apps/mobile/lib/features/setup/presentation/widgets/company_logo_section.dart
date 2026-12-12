import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';
import 'package:mobile/shared/widgets/forms/sectioned_form_layout.dart';

/// SET-2: the logo section of Company Profile. The upload itself is run by
/// the screen, so scrolling this section away does not lose it.
class CompanyLogoSection extends StatelessWidget {
  const CompanyLogoSection({
    super.key,
    required this.url,
    required this.picked,
    required this.enabled,
    required this.canChange,
    required this.uploading,
    required this.message,
    required this.onChooseFile,
    required this.onChoosePhoto,
    required this.onRemove,
  });

  /// The logo the next save sends; empty for none.
  final String url;

  /// The bytes just uploaded, shown without asking the server again.
  final Uint8List? picked;
  final bool enabled;

  /// Whether the account may change the profile at all; without it there are
  /// no buttons.
  final bool canChange;
  final bool uploading;

  /// Why the last pick or upload failed.
  final String? message;
  final VoidCallback onChooseFile;
  final VoidCallback onChoosePhoto;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FormSection(
      title: 'Company logo',
      description:
          'PNG, JPG or WebP, up to 5 MB. It appears on your company profile '
          'and invoices. A logo is not a permit or a registration.',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Material(
              color: theme.colorScheme.surface,
              borderRadius: AppRadii.tileRadius,
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.s12),
                child: url.isEmpty
                    ? const Text('No logo')
                    : _LogoPreview(url: url, picked: picked),
              ),
            ),
            if (uploading) ...[
              const SizedBox(height: AppSpacing.s8),
              Semantics(
                liveRegion: true,
                label: 'Uploading logo',
                child: const LinearProgressIndicator(),
              ),
            ],
            if (message case final text?) ...[
              const SizedBox(height: AppSpacing.s8),
              Semantics(
                liveRegion: true,
                child: Text(
                  text,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: theme.colorScheme.error,
                  ),
                ),
              ),
            ],
            if (canChange) ...[
              const SizedBox(height: AppSpacing.s8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: enabled && !uploading ? onChooseFile : null,
                    child: const Text('Choose logo file'),
                  ),
                  OutlinedButton(
                    onPressed: enabled && !uploading ? onChoosePhoto : null,
                    child: const Text('Choose from photos'),
                  ),
                  if (url.isNotEmpty)
                    TextButton(
                      style: TextButton.styleFrom(
                        minimumSize: const Size(48, 48),
                      ),
                      onPressed: enabled && !uploading ? onRemove : null,
                      child: const Text('Remove logo'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ],
    );
  }
}

class _LogoPreview extends ConsumerWidget {
  const _LogoPreview({required this.url, required this.picked});

  final String url;
  final Uint8List? picked;

  static const _saved = Text('A logo is saved. It can’t be shown here.');

  Widget _image(Uint8List bytes) => Image.memory(
    bytes,
    height: 96,
    fit: BoxFit.contain,
    semanticLabel: 'Company logo',
    errorBuilder: (_, _, _) => _saved,
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (picked case final bytes?) return _image(bytes);
    final key = logoStorageKey(url);
    if (key == null) return _saved;
    return switch (ref.watch(companyLogoBytesProvider(key))) {
      AsyncData(:final value) => _image(value),
      AsyncError() => _saved,
      _ => const SizedBox(
        height: 96,
        child: Center(child: CircularProgressIndicator()),
      ),
    };
  }
}
