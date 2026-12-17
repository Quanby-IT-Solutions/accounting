import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/navigation/shell/app_compact_header.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';
import 'package:mobile/features/setup/presentation/widgets/invoice_paper.dart';
import 'package:mobile/features/workspace/presentation/providers/workspace_provider.dart';

/// RON-334, RON-402: the template editor's preview, as on the web: always
/// open, drawn on the phone from what is in the form right now, saved or
/// not. A tap opens it larger.
class TemplateLivePreview extends ConsumerWidget {
  const TemplateLivePreview({
    super.key,
    required this.draft,
    required this.format,
    required this.vatRegistration,
    required this.footer,
    this.showVatBreakdown = true,
    this.series,
  });

  /// The entries as typed.
  final TemplateDraft draft;
  final InvoiceFormat format;

  /// `vat`, `non_vat` or `unconfigured`, from the saved template.
  final String vatRegistration;
  final String footer;
  final bool showVatBreakdown;
  final PaperSeries? series;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final paper = InvoicePaper(
      draft: draft,
      format: format,
      vatRegistration: vatRegistration,
      footer: footer,
      showVatBreakdown: showVatBreakdown,
      series: series,
    );
    final key = logoStorageKey(draft.logoUrl);
    final logoMissing =
        draft.logoUrl.isNotEmpty &&
        (key == null || ref.watch(companyLogoBytesProvider(key)).hasError);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (logoMissing) ...[
          Semantics(
            liveRegion: true,
            child: Text(
              'The logo couldn’t be loaded, so the preview leaves it out.',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.error,
              ),
            ),
          ),
          if (key != null)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: () => ref.invalidate(companyLogoBytesProvider(key)),
                child: const Text('Try again'),
              ),
            ),
          const SizedBox(height: AppSpacing.s8),
        ],
        PaperThumbnail(
          paper: paper,
          label: 'Preview of the sample invoice. Opens it larger.',
        ),
      ],
    );
  }
}

/// A paper at the width of the page; a tap opens it larger.
class PaperThumbnail extends StatelessWidget {
  const PaperThumbnail({
    super.key,
    required this.paper,
    required this.label,
    this.title = 'Preview',
  });

  final Widget paper;

  /// What a screen reader says.
  final String label;

  /// The title of the larger view.
  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    void enlarge() => openPaper(context, paper, title: title);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Semantics(
          button: true,
          label: label,
          excludeSemantics: true,
          onTap: enlarge,
          child: GestureDetector(
            onTap: enlarge,
            child: Align(
              // Never larger than it prints, as on the web.
              child: DecoratedBox(
                position: DecorationPosition.foreground,
                decoration: BoxDecoration(
                  border: Border.fromBorderSide(
                    AppSurfaces.hairline(theme.colorScheme),
                  ),
                ),
                child: FittedBox(fit: BoxFit.scaleDown, child: paper),
              ),
            ),
          ),
        ),
        const SizedBox(height: AppSpacing.s8),
        Text(
          'Tap the preview to enlarge it.',
          style: AppTypography.helper(theme),
        ),
      ],
    );
  }
}

/// Opens [paper] at the width it prints.
void openPaper(BuildContext context, Widget paper, {String title = 'Preview'}) {
  Navigator.of(context).push<void>(
    MaterialPageRoute(
      builder: (_) => _LargePreview(paper: paper, title: title),
    ),
  );
}

/// The same paper at the width it prints, to pan and zoom.
class _LargePreview extends ConsumerStatefulWidget {
  const _LargePreview({required this.paper, required this.title});

  final String title;

  final Widget paper;

  @override
  ConsumerState<_LargePreview> createState() => _LargePreviewState();
}

class _LargePreviewState extends ConsumerState<_LargePreview> {
  static const _min = 0.5;
  static const _max = 4.0;
  final _view = TransformationController();

  @override
  void dispose() {
    _view.dispose();
    super.dispose();
  }

  void _zoom(double factor) {
    final now = _view.value.getMaxScaleOnAxis();
    final by = (now * factor).clamp(_min, _max) / now;
    _view.value = _view.value.clone()..scaleByDouble(by, by, by, 1);
  }

  @override
  Widget build(BuildContext context) {
    // A switch closes the preview: it belongs to the other company (P03).
    ref.listen(currentWorkspaceProvider, (previous, next) {
      if (next != previous && mounted) Navigator.of(context).maybePop();
    });
    return Scaffold(
      appBar: AppCompactHeader.sub(
        title: widget.title,
        actions: [
          IconButton(
            tooltip: 'Zoom out',
            onPressed: () => _zoom(1 / 1.5),
            icon: const Icon(Icons.zoom_out),
          ),
          IconButton(
            tooltip: 'Zoom in',
            onPressed: () => _zoom(1.5),
            icon: const Icon(Icons.zoom_in),
          ),
        ],
      ),
      body: SafeArea(
        child: InteractiveViewer(
          transformationController: _view,
          constrained: false,
          minScale: _min,
          maxScale: _max,
          boundaryMargin: const EdgeInsets.all(AppSpacing.s32),
          child: widget.paper,
        ),
      ),
    );
  }
}
