import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/format/money.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/features/setup/data/company_logo.dart';
import 'package:mobile/features/setup/data/invoice_template.dart';
import 'package:mobile/features/setup/presentation/providers/company_logo_provider.dart';
import 'package:mobile/shared/widgets/lists/fact_row.dart';

/// RON-334: the template editor's live preview, as on the web: the example
/// invoice drawn on the phone from what is in the form right now, saved or
/// not. A simplified layout; "Preview PDF" is the server's printed one. The
/// figures are the web's fixed sample, not a calculation. Closed until asked
/// for.
class TemplateLivePreview extends StatefulWidget {
  const TemplateLivePreview({
    super.key,
    required this.draft,
    required this.format,
    required this.vatRegistration,
    required this.footer,
  });

  /// The entries as typed.
  final TemplateDraft draft;
  final InvoiceFormat format;

  /// `vat`, `non_vat` or `unconfigured`, from the saved template.
  final String vatRegistration;
  final String footer;

  @override
  State<TemplateLivePreview> createState() => _TemplateLivePreviewState();
}

class _TemplateLivePreviewState extends State<TemplateLivePreview> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OutlinedButton.icon(
          key: const ValueKey('template-live-preview-toggle'),
          onPressed: () => setState(() => _open = !_open),
          icon: Icon(
            _open ? Icons.visibility_off_outlined : Icons.visibility_outlined,
          ),
          label: Text(_open ? 'Hide live preview' : 'Show live preview'),
        ),
        if (_open) ...[
          const SizedBox(height: AppSpacing.s8),
          Text(
            'Updates as you edit, saved or not. A simplified example, not an '
            'invoice; Preview PDF shows the printed layout.',
            style: AppTypography.helper(theme),
          ),
          const SizedBox(height: AppSpacing.s8),
          _Paper(widget: widget),
        ],
      ],
    );
  }
}

class _Paper extends StatelessWidget {
  const _Paper({required this.widget});

  final TemplateLivePreview widget;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final helper = AppTypography.helper(theme);
    final draft = widget.draft;
    final nonVat = widget.vatRegistration == 'non_vat';
    final exempt = widget.format == InvoiceFormat.vatExempt;
    final zeroRated = !nonVat && widget.format == InvoiceFormat.vatZeroRated;
    final mixed = nonVat && widget.format == InvoiceFormat.nonVatMixed;
    final taxable = widget.vatRegistration == 'vat' && !exempt && !zeroRated;
    final item = switch (widget.format) {
      InvoiceFormat.vatExempt => 'VAT-Exempt Retail Item',
      InvoiceFormat.vatZeroRated => 'Zero-Rated Retail Item',
      InvoiceFormat.nonVatMixed => 'Mixed Sales Transaction',
      _ => switch (draft.documentTitle) {
        'Service Invoice' => 'Professional Service Fee',
        'Commercial Invoice' => 'Commercial goods',
        _ => 'Product / Service Line',
      },
    };
    final tinLabel = switch (widget.vatRegistration) {
      'non_vat' => 'NON-VAT REG TIN',
      'vat' => 'VAT REG TIN',
      _ => 'REG TIN',
    };
    Widget line(String text, [TextStyle? style]) => Text(text, style: style);
    Widget money(String label, String value) =>
        FactRow(label, formatMoney(value), joined: true);
    return Semantics(
      container: true,
      label: 'Live preview of the invoice template',
      child: Container(
        padding: const EdgeInsets.all(AppSpacing.s16),
        decoration: AppSurfaces.card(theme.colorScheme),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            line('DRAFT - NOT ISSUED', AppTypography.groupLabel(theme)),
            const SizedBox(height: AppSpacing.s8),
            if (draft.logoUrl.isNotEmpty) ...[
              _Logo(url: draft.logoUrl, alt: draft.logoAlt),
              const SizedBox(height: AppSpacing.s8),
            ],
            if (draft.brandName.trim().isNotEmpty)
              line(draft.brandName, AppTypography.sectionTitle(theme)),
            if (draft.sellerRegisteredName.trim().isNotEmpty)
              line(draft.sellerRegisteredName),
            if (draft.sellerTin.trim().isNotEmpty)
              line('$tinLabel ${draft.sellerTin}', helper),
            if (draft.sellerAddress.trim().isNotEmpty)
              line(draft.sellerAddress, helper),
            const SizedBox(height: AppSpacing.s16),
            line(
              draft.documentTitle.toUpperCase(),
              AppTypography.rowTitle(theme),
            ),
            line('No. ${'1'.padLeft(draft.numberDigits, '0')}'),
            const SizedBox(height: AppSpacing.s8),
            line('Sold to: Customer name', helper),
            line('Address: Customer address', helper),
            const Divider(height: AppSpacing.s24),
            line(item),
            money('1 x ${formatMoney('1600.00')}', '1600.00'),
            const Divider(height: AppSpacing.s24),
            money('Total Sales', '1600.00'),
            if (taxable) ...[
              money('VATable Sales', '1428.57'),
              money('VAT', '171.43'),
            ],
            if (!nonVat && exempt) money('VAT-Exempt Sales', '1600.00'),
            if (zeroRated) money('Zero-Rated Sales', '1600.00'),
            if (nonVat) ...[
              money(
                'Non-VAT Sales',
                exempt
                    ? '0.00'
                    : mixed
                    ? '800.00'
                    : '1600.00',
              ),
              money(
                'Exempt Sales',
                exempt
                    ? '1600.00'
                    : mixed
                    ? '800.00'
                    : '0.00',
              ),
            ],
            money('Total Amount Due', '1600.00'),
            if (widget.footer.trim().isNotEmpty) ...[
              const SizedBox(height: AppSpacing.s12),
              line(widget.footer, helper),
            ],
          ],
        ),
      ),
    );
  }
}

/// The picked logo, from the server's storage; any other address is not
/// fetched.
class _Logo extends ConsumerWidget {
  const _Logo({required this.url, required this.alt});

  final String url;
  final String alt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = logoStorageKey(url);
    final label = alt.isEmpty ? 'Invoice logo' : alt;
    final missing = Text(
      'Logo (shown in Preview PDF)',
      style: AppTypography.helper(Theme.of(context)),
    );
    if (key == null) return missing;
    return ref
        .watch(companyLogoBytesProvider(key))
        .when(
          loading: () => const LinearProgressIndicator(),
          error: (_, _) => missing,
          data: (bytes) => Align(
            alignment: AlignmentDirectional.centerStart,
            child: Image.memory(
              bytes,
              height: 64,
              fit: BoxFit.contain,
              semanticLabel: label,
              errorBuilder: (_, _, _) => missing,
            ),
          ),
        );
  }
}
