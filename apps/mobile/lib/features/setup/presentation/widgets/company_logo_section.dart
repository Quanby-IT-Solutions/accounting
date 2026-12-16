import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';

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
    this.plain = false,
  });

  /// Inside another card, without its own (RON-399).
  final bool plain;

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
    final colors = theme.colorScheme;
    final busy = !enabled || uploading;
    // UIUX-P5: the header card of the profile. The logo in a rounded tile,
    // what it is beside it, and the quiet actions under it.
    return Material(
      color: plain ? Colors.transparent : AppSurfaces.cardFill(colors),
      shape: plain ? null : AppSurfaces.cardShape(colors),
      child: Padding(
        padding: EdgeInsets.all(plain ? 0 : AppSpacing.s16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            _LogoPreview(url: url, picked: picked),
            const SizedBox(height: AppSpacing.s12),
            Text(
              'PNG, JPG or WebP, up to 5 MB. It appears on your company '
              'profile and invoices. A logo is not a permit or a '
              'registration.',
              style: AppTypography.helper(theme),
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
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ExcludeSemantics(
                      child: Icon(
                        Icons.error_outline,
                        size: 18,
                        color: colors.error,
                      ),
                    ),
                    const SizedBox(width: AppSpacing.s8),
                    Expanded(
                      child: Text(
                        text,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: colors.error,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (canChange) ...[
              const SizedBox(height: AppSpacing.s4),
              Wrap(
                spacing: AppSpacing.s4,
                children: [
                  TextButton.icon(
                    onPressed: busy ? null : onChooseFile,
                    icon: const Icon(Icons.upload_file_outlined, size: 18),
                    label: const Text('Choose logo file'),
                  ),
                  TextButton.icon(
                    onPressed: busy ? null : onChoosePhoto,
                    icon: const Icon(Icons.photo_library_outlined, size: 18),
                    label: const Text('Choose from photos'),
                  ),
                  if (url.isNotEmpty)
                    TextButton.icon(
                      onPressed: busy ? null : onRemove,
                      icon: const Icon(Icons.delete_outline, size: 18),
                      label: const Text('Remove logo'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The logo in a rounded tile beside the card's title and one line saying
/// what is there. At large text the tile sits above the words.
class _LogoPreview extends ConsumerWidget {
  const _LogoPreview({required this.url, required this.picked});

  final String url;
  final Uint8List? picked;

  static const double _tile = 72;

  Widget _image(Uint8List bytes, Widget fallback) => Image.memory(
    bytes,
    width: _tile,
    height: _tile,
    fit: BoxFit.contain,
    semanticLabel: 'Company logo',
    errorBuilder: (_, _, _) => fallback,
  );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final placeholder = Icon(
      Icons.business_outlined,
      size: 28,
      color: colors.onSurfaceVariant,
    );
    const hidden = 'A logo is saved. It can’t be shown here.';
    const shown = 'Shown on your company profile and invoices.';
    // What the tile holds, and the line beside it.
    final (Widget tile, String caption) = () {
      if (url.isEmpty) return (placeholder as Widget, 'No logo');
      if (picked case final bytes?) {
        return (_image(bytes, placeholder), shown);
      }
      final key = logoStorageKey(url);
      if (key == null) return (placeholder as Widget, hidden);
      return switch (ref.watch(companyLogoBytesProvider(key))) {
        AsyncData(:final value) => (_image(value, placeholder), shown),
        AsyncError() => (placeholder as Widget, hidden),
        _ => (
          const SizedBox.square(
                dimension: 24,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
              as Widget,
          shown,
        ),
      };
    }();
    final frame = Container(
      width: _tile,
      height: _tile,
      alignment: Alignment.center,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: colors.surfaceContainer,
        borderRadius: AppRadii.cardRadius,
        border: Border.fromBorderSide(AppSurfaces.hairline(colors)),
      ),
      child: tile,
    );
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          header: true,
          child: Text(
            'Company Logo',
            style: AppTypography.sectionTitle(theme).copyWith(fontSize: 17),
          ),
        ),
        const SizedBox(height: AppSpacing.s4),
        Text(caption, style: AppTypography.helper(theme)),
      ],
    );
    if (MediaQuery.textScalerOf(context).scale(1) > 1.5) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          frame,
          const SizedBox(height: AppSpacing.s12),
          words,
        ],
      );
    }
    return Row(
      children: [
        frame,
        const SizedBox(width: AppSpacing.s16),
        Expanded(child: words),
      ],
    );
  }
}
