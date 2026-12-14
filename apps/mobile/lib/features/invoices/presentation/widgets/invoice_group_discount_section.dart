import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile/core/theme/app_styles.dart';
import 'package:mobile/core/theme/brand_colors.dart';
import 'package:mobile/features/invoices/data/invoice_group_discount.dart';
import 'package:mobile/features/invoices/presentation/providers/invoice_draft_controller.dart';
import 'package:mobile/features/invoices/presentation/widgets/invoice_editor_parts.dart';

/// The web's section heading.
const groupDiscountTitle = 'Shared-bill statutory discount';
const addGroupBeneficiaryLabel = 'Add beneficiary';
const removeGroupBeneficiaryLabel = 'Remove beneficiary';
const reverifyGroupLabel = 'Reverify group discount for today';

/// Shown when the item list that tells the food lines could not be read.
const groupItemsFailedText =
    'The item list could not be loaded, so the food lines of this group '
    'discount can’t be checked. Check the connection and try again.';

/// The web's date review text for a saved group prepared on [date].
String groupDateReviewIntro(String date) =>
    'This group discount was prepared for '
    '${date.isEmpty ? 'an unrecorded date' : date}. Review beneficiary IDs, '
    'head count, item prices, discounts and tax treatments for today’s '
    'Philippine date before confirming.';

/// The web's note once the review is confirmed for [date].
String groupReviewConfirmedText(String date) =>
    'Group review confirmed for $date. The server determines the final '
    'issuance date.';

/// INV-20: the web's "Shared-bill statutory discount" (RMC 38-2012): the
/// computation, the head count and the qualified diners, shown with a food
/// line or while a saved group needs its date review. The server allocates
/// and prices it in the preview; nothing here calculates money (P05).
class InvoiceGroupDiscountSection extends StatefulWidget {
  const InvoiceGroupDiscountSection({
    super.key,
    required this.controller,
    this.itemsFailed = false,
    this.onRetryItems,
  });

  final InvoiceDraftController controller;

  /// The item list (for a saved draft's food lines) could not be read.
  final bool itemsFailed;
  final VoidCallback? onRetryItems;

  @override
  State<InvoiceGroupDiscountSection> createState() =>
      _InvoiceGroupDiscountSectionState();
}

class _InvoiceGroupDiscountSectionState
    extends State<InvoiceGroupDiscountSection> {
  final _texts = <String, TextEditingController>{};

  /// A stable ID per beneficiary row, so a row's fields keep their text when
  /// an earlier row is removed.
  final _rowIds = <int>[];
  int _nextRowId = 0;

  TextEditingController _text(String key, String value) {
    final text = _texts.putIfAbsent(
      key,
      () => TextEditingController(text: value),
    );
    // A load, a clear or a switch replaced the value.
    if (text.text != value) text.text = value;
    return text;
  }

  void _syncRows(int count) {
    if (_rowIds.length == count) return;
    // Loaded or cleared from outside: every row is new.
    for (final id in _rowIds) {
      _disposeRow(id);
    }
    _rowIds
      ..clear()
      ..addAll([for (var i = 0; i < count; i++) _nextRowId++]);
  }

  void _disposeRow(int id) {
    final keys = [
      for (final key in _texts.keys)
        if (key.startsWith('row-$id-')) key,
    ];
    for (final key in keys) {
      final text = _texts.remove(key)!;
      WidgetsBinding.instance.addPostFrameCallback((_) => text.dispose());
    }
  }

  void _add() {
    _rowIds.add(_nextRowId++);
    widget.controller.addGroupBeneficiary();
  }

  void _remove(int index) {
    _disposeRow(_rowIds.removeAt(index));
    widget.controller.removeGroupBeneficiary(index);
  }

  @override
  void dispose() {
    for (final text in _texts.values) {
      text.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final draft = widget.controller;
    final group = draft.groupDiscount;
    final locked = draft.locked;
    final helper = AppTypography.helper(theme);
    const gap = SizedBox(height: AppSpacing.s12);
    _syncRows(group.rows.length);
    final status = draft.groupStatus;
    final loaded = draft.loadedDraft;
    return EditorGroup(
      title: groupDiscountTitle,
      children: [
        Text(groupDiscountHelpText, style: helper),
        if (draft.groupWaitingForItems) ...[
          gap,
          if (widget.itemsFailed) ...[
            const EditorCallout(children: [Text(groupItemsFailedText)]),
            const SizedBox(height: AppSpacing.s8),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: OutlinedButton(
                key: const ValueKey('group-items-retry'),
                onPressed: widget.onRetryItems,
                child: const Text('Try again'),
              ),
            ),
          ] else
            Semantics(
              liveRegion: true,
              child: Text(groupWaitingText, style: helper),
            ),
        ],
        gap,
        DropdownButtonFormField<GroupDiscountMode>(
          key: ValueKey('group-mode-${group.mode.wire}'),
          initialValue: group.mode,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Computation'),
          items: [
            for (final mode in GroupDiscountMode.values)
              DropdownMenuItem(value: mode, child: Text(mode.label)),
          ],
          onChanged: locked
              ? null
              : (mode) {
                  if (mode != null) draft.setGroupMode(mode);
                },
        ),
        gap,
        TextField(
          key: const ValueKey('group-head-count'),
          controller: _text('headCount', group.headCount),
          readOnly: locked,
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: const InputDecoration(labelText: 'Head count'),
          onChanged: draft.setGroupHeadCount,
        ),
        for (final (index, row) in group.rows.indexed)
          _BeneficiaryRow(
            key: ValueKey('group-row-${_rowIds[index]}'),
            index: index,
            row: row,
            locked: locked,
            text: (field, value) =>
                _text('row-${_rowIds[index]}-$field', value),
            onChanged: (next) => draft.setGroupBeneficiary(index, next),
            onRemove: () => _remove(index),
          ),
        gap,
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: OutlinedButton.icon(
            key: const ValueKey('group-add'),
            onPressed: locked ? null : _add,
            icon: const Icon(Icons.person_add_alt_1_outlined),
            label: const Text(addGroupBeneficiaryLabel),
          ),
        ),
        if (draft.groupDateReviewRequired) ...[
          gap,
          Container(
            key: const ValueKey('group-date-review'),
            padding: const EdgeInsets.all(AppSpacing.s12),
            decoration: BoxDecoration(
              borderRadius: AppRadii.fieldRadius,
              border: Border.all(color: theme.colorScheme.outlineVariant),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(groupDateReviewIntro(loaded?.transactionDate ?? '')),
                if (!draft.hasFoodLine && draft.foodItemsKnown) ...[
                  const SizedBox(height: AppSpacing.s8),
                  Text(groupNoFoodReviewText, style: helper),
                ],
                const SizedBox(height: AppSpacing.s8),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: OutlinedButton(
                    key: const ValueKey('group-reverify'),
                    onPressed: draft.canReverifyGroup
                        ? draft.reverifyGroupForToday
                        : null,
                    child: const Text(reverifyGroupLabel),
                  ),
                ),
                if (draft.groupReviewedToday) ...[
                  const SizedBox(height: AppSpacing.s8),
                  Semantics(
                    liveRegion: true,
                    child: Text(
                      groupReviewConfirmedText(draft.groupReviewedFor ?? ''),
                      key: const ValueKey('group-review-confirmed'),
                      style: helper,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
        if (status != null) ...[
          gap,
          Semantics(
            liveRegion: true,
            child: Text(
              status,
              key: const ValueKey('group-status'),
              style: theme.textTheme.bodyMedium,
            ),
          ),
        ],
        if (draft.groupSaveBlock case final block?
            when !draft.groupWaitingForItems) ...[
          gap,
          EditorCallout(
            hue: StatusHue.caution,
            icon: Icons.info_outline,
            children: [Text(block, key: const ValueKey('group-block'))],
          ),
        ],
        EditorReasons(draft.groupErrors),
      ],
    );
  }
}

/// One qualified diner: category, name, ID number, signature and the
/// exclusive share, with Remove beneficiary, as the web's row.
class _BeneficiaryRow extends StatelessWidget {
  const _BeneficiaryRow({
    super.key,
    required this.index,
    required this.row,
    required this.locked,
    required this.text,
    required this.onChanged,
    required this.onRemove,
  });

  final int index;
  final GroupBeneficiaryRow row;
  final bool locked;
  final TextEditingController Function(String field, String value) text;
  final ValueChanged<GroupBeneficiaryRow> onChanged;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const gap = SizedBox(height: AppSpacing.s12);
    final number = index + 1;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SizedBox(height: AppSpacing.s16),
        const EditorDivider(indent: 0),
        const SizedBox(height: AppSpacing.s12),
        Semantics(
          header: true,
          child: Text(
            'Beneficiary $number',
            style: AppTypography.groupLabel(theme),
          ),
        ),
        gap,
        DropdownButtonFormField<String>(
          key: ValueKey('group-category-$index-${row.classification}'),
          initialValue: row.classification,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Category'),
          items: [
            const DropdownMenuItem(value: '', child: Text('Choose')),
            for (final (code, label) in groupBeneficiaryCategories)
              DropdownMenuItem(value: code, child: Text(label)),
            // A saved category the form doesn't offer stays as saved.
            if (row.classification.isNotEmpty &&
                !groupBeneficiaryCategories.any(
                  (entry) => entry.$1 == row.classification,
                ))
              DropdownMenuItem(
                value: row.classification,
                child: Text(row.classification),
              ),
          ],
          onChanged: locked
              ? null
              : (value) => onChanged(row.copyWith(classification: value ?? '')),
        ),
        gap,
        TextField(
          key: ValueKey('group-name-$index'),
          controller: text('name', row.name),
          readOnly: locked,
          decoration: const InputDecoration(labelText: 'Name'),
          onChanged: (value) => onChanged(row.copyWith(name: value)),
        ),
        gap,
        TextField(
          key: ValueKey('group-id-$index'),
          controller: text('idNo', row.idNo),
          readOnly: locked,
          decoration: const InputDecoration(labelText: 'ID no.'),
          onChanged: (value) => onChanged(row.copyWith(idNo: value)),
        ),
        gap,
        TextField(
          key: ValueKey('group-signature-$index'),
          controller: text('signature', row.signature),
          readOnly: locked,
          decoration: const InputDecoration(labelText: 'Signature'),
          onChanged: (value) => onChanged(row.copyWith(signature: value)),
        ),
        gap,
        TextField(
          key: ValueKey('group-share-$index'),
          controller: text('exclusiveShare', row.exclusiveShare),
          readOnly: locked,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: [
            FilteringTextInputFormatter.allow(RegExp(r'[0-9.]')),
          ],
          decoration: const InputDecoration(labelText: 'Exclusive share'),
          onChanged: (value) => onChanged(row.copyWith(exclusiveShare: value)),
        ),
        const SizedBox(height: AppSpacing.s8),
        Align(
          alignment: AlignmentDirectional.centerStart,
          child: Semantics(
            label: '$removeGroupBeneficiaryLabel $number',
            excludeSemantics: true,
            button: true,
            child: OutlinedButton(
              key: ValueKey('group-remove-$index'),
              onPressed: locked ? null : onRemove,
              child: const Text(removeGroupBeneficiaryLabel),
            ),
          ),
        ),
      ],
    );
  }
}
