import 'package:mobile/features/invoices/data/invoice_pickers.dart';
import 'package:mobile/features/setup/data/products_services.dart';

/// INV-20: the web's "Shared-bill statutory discount" on a sales invoice
/// (`apps/web/.../accounting/sales-invoice/page.tsx`, RMC 38-2012): several
/// qualified diners (senior citizen, PWD, NAAC, solo parent, Medal of
/// Valor) sharing one food bill.
///
/// The phone sends what the web sends (`groupHeadCount`,
/// `groupDiscountMode`, `groupBeneficiaries`) and the server allocates and
/// prices the discount (`allocateGroupStatutoryDiscount` in
/// `packages/contracts/src/bir-functional.ts`, run by the totals preview and
/// the save). The phone works out no share, rate or amount (P05): every
/// figure it shows is the server's preview.

/// How the shared bill is split (`GROUP_DISCOUNT_MODES`), worded as the
/// web's Computation select.
enum GroupDiscountMode {
  perPerson('per_person', 'By number of persons'),
  exclusiveItems('exclusive_items', 'Exclusive items / most expensive meal'),
  separateInvoice('separate_invoice', 'Separate invoice per beneficiary');

  const GroupDiscountMode(this.wire, this.label);

  final String wire;
  final String label;

  /// The saved mode; anything else reads as [perPerson], as on the web.
  static GroupDiscountMode fromWire(Object? value) =>
      values.firstWhere((mode) => mode.wire == value, orElse: () => perPerson);
}

/// The beneficiary categories the web's group form offers, in its order
/// and with its words (`GROUP_BENEFICIARY_CLASSIFICATIONS`).
const groupBeneficiaryCategories = [
  ('senior_citizen', 'Senior Citizen'),
  ('pwd', 'PWD'),
  ('national_athlete_coach', 'NAAC'),
  ('solo_parent', 'Solo Parent'),
  ('medal_of_valor_awardee', 'MOV awardee'),
  ('medal_of_valor_dependent', 'MOV dependent'),
];

/// The web's help text under the section heading.
const groupDiscountHelpText =
    'Choose pro-rata by head count, exclusive items or the most expensive '
    'meal combo, or a separate invoice for one beneficiary. Regular line '
    'discounts are taken off the bill before the statutory discount.';

/// The web's save refusals (`submitForm`), word for word.
const groupIncompleteRowText =
    'Remove the unfinished beneficiary row, or enter its category, name and '
    'ID number.';
const groupAndSingleText =
    'Use either one verified beneficiary or a group allocation, not both.';
const groupDateReviewText =
    'Reverify the shared-bill discount for today’s Philippine date '
    'before saving.';

/// Shown while a saved draft's group discount waits for the item list,
/// which says which lines are food (phone only: the web has it loaded).
const groupWaitingText =
    'Loading the item list to check the food lines before this group '
    'discount can be saved.';

/// The web's note when a saved group discount has no food line any more.
const groupNoFoodReviewText =
    'Review the food item classification and tax setup to recalculate this '
    'saved group discount.';

/// One beneficiary row, as typed. [exclusiveShare] is the VAT-inclusive
/// share as a decimal string; it is only sent in exclusive-items mode.
class GroupBeneficiaryRow {
  const GroupBeneficiaryRow({
    this.classification = '',
    this.name = '',
    this.idNo = '',
    this.signature = '',
    this.exclusiveShare = '',
  });

  final String classification;
  final String name;
  final String idNo;
  final String signature;
  final String exclusiveShare;

  /// Category, name and ID number are all entered (the web's
  /// `completeGroupBeneficiaries`).
  bool get complete =>
      classification.isNotEmpty &&
      name.trim().isNotEmpty &&
      idNo.trim().isNotEmpty;

  /// Something is entered (the web's `started`).
  bool get started =>
      classification.isNotEmpty ||
      name.trim().isNotEmpty ||
      idNo.trim().isNotEmpty ||
      signature.trim().isNotEmpty ||
      exclusiveShare.trim().isNotEmpty;

  GroupBeneficiaryRow copyWith({
    String? classification,
    String? name,
    String? idNo,
    String? signature,
    String? exclusiveShare,
  }) => GroupBeneficiaryRow(
    classification: classification ?? this.classification,
    name: name ?? this.name,
    idNo: idNo ?? this.idNo,
    signature: signature ?? this.signature,
    exclusiveShare: exclusiveShare ?? this.exclusiveShare,
  );

  String get _key =>
      [classification, name, idNo, signature, exclusiveShare].join('\u0001');
}

/// The group form: head count, computation and beneficiaries, as typed.
class GroupDiscountDraft {
  const GroupDiscountDraft({
    this.headCount = '',
    this.mode = GroupDiscountMode.perPerson,
    this.rows = const [],
  });

  /// The web's form from a saved `groupDiscountAllocation`
  /// (`buildFormFromInvoice`): the head count, the mode, and each
  /// allocation's category, name, ID, signature and share.
  factory GroupDiscountDraft.fromSaved(Map allocation) {
    String text(Map from, String key) {
      final value = from[key];
      return value is String ? value : (value is num ? '$value' : '');
    }

    final headCount = allocation['headCount'];
    final rows = allocation['allocations'];
    return GroupDiscountDraft(
      headCount: headCount == null ? '' : '$headCount',
      mode: GroupDiscountMode.fromWire(allocation['mode']),
      rows: [
        if (rows is List)
          for (final row in rows)
            if (row is Map)
              GroupBeneficiaryRow(
                classification: text(row, 'classification'),
                name: text(row, 'name'),
                idNo: text(row, 'idNo'),
                signature: text(row, 'signature'),
                exclusiveShare: text(row, 'shareInclusive'),
              ),
      ],
    );
  }

  final String headCount;
  final GroupDiscountMode mode;
  final List<GroupBeneficiaryRow> rows;

  /// Nothing entered: the web's cleared form.
  bool get isEmpty =>
      headCount.isEmpty && mode == GroupDiscountMode.perPerson && rows.isEmpty;

  List<GroupBeneficiaryRow> get completeRows => [
    for (final row in rows)
      if (row.complete) row,
  ];

  /// A row is started but misses its category, name or ID number.
  bool get hasIncompleteRow => rows.any((row) => row.started && !row.complete);

  /// The web's `groupBenefitReady`: at least one complete beneficiary, a
  /// head count of at least that many, and no unfinished row.
  bool get ready {
    final complete = completeRows.length;
    final count = num.tryParse(headCount.trim()) ?? 0;
    return complete > 0 && count >= complete && !hasIncompleteRow;
  }

  GroupDiscountDraft copyWith({
    String? headCount,
    GroupDiscountMode? mode,
    List<GroupBeneficiaryRow>? rows,
  }) => GroupDiscountDraft(
    headCount: headCount ?? this.headCount,
    mode: mode ?? this.mode,
    rows: rows ?? this.rows,
  );

  /// What a change to any of it is compared by.
  String get key =>
      [headCount, mode.wire, for (final row in rows) row._key].join('\u0002');
}

/// A number as the web's `Number(text)` puts it on the wire: a whole number
/// as an integer, a decimal as a double, an empty text as `0`, anything
/// else as `null` (`NaN`, which JSON writes as `null`). The server checks
/// it; the phone does no arithmetic with it.
Object? _wireNumber(String text) {
  final trimmed = text.trim();
  if (trimmed.isEmpty) return 0;
  final whole = int.tryParse(trimmed);
  if (whole != null) return whole;
  final value = double.tryParse(trimmed);
  if (value == null || !value.isFinite) return null;
  // `Number("100.00")` is written as 100, as JavaScript writes it.
  return value == value.truncateToDouble() ? value.toInt() : value;
}

/// The group fields of the request body, as the web builds them: only when
/// the invoice has a food line and at least one beneficiary is complete.
/// Unfinished rows are left out (a save refuses them first).
///
/// `exclusiveShare` is a JSON number in the contract
/// (`z.number().positive()`), so the typed decimal goes as the web's
/// `Number(...)` does; it is sent only in exclusive-items mode.
Map<String, Object?> groupDiscountPayload(
  GroupDiscountDraft draft, {
  required bool hasFoodLine,
}) {
  final complete = draft.completeRows;
  if (!hasFoodLine || complete.isEmpty) return const {};
  final exclusive = draft.mode == GroupDiscountMode.exclusiveItems;
  return {
    'groupHeadCount': _wireNumber(draft.headCount),
    'groupDiscountMode': draft.mode.wire,
    'groupBeneficiaries': [
      for (final row in complete)
        {
          'classification': row.classification,
          'name': row.name.trim(),
          'idNo': row.idNo.trim(),
          if (row.signature.trim().isNotEmpty)
            'signature': row.signature.trim(),
          if (exclusive && row.exclusiveShare.trim().isNotEmpty)
            'exclusiveShare': _wireNumber(row.exclusiveShare),
        },
    ],
  };
}

/// The short label the remarks count by (`benefitRule(...).label`).
String _remarkLabel(String classification) => switch (classification) {
  'solo_parent' => 'Solo Parent',
  'national_athlete_coach' => 'NAAC',
  'pwd' => 'PWD',
  'medal_of_valor_awardee' || 'medal_of_valor_dependent' => 'MOV',
  _ => 'SC',
};

/// The port of `groupDiscountRemarks`: the line the web adds to the notes,
/// for example "Group bill: 4 persons, 1 SC, 1 PWD; discount allocated by
/// number of persons (RMC 38-2012)". Text only, no amounts.
String groupDiscountRemarks({
  required GroupDiscountMode mode,
  required int headCount,
  required List<String> classifications,
}) {
  final counts = <String, int>{};
  for (final classification in classifications) {
    final label = _remarkLabel(classification);
    counts[label] = (counts[label] ?? 0) + 1;
  }
  final who = [
    for (final MapEntry(:key, :value) in counts.entries) '$value $key',
  ].join(', ');
  final how = switch (mode) {
    GroupDiscountMode.exclusiveItems =>
      'discount allocated by exclusive items / most expensive meal combo '
          '(RMC 38-2012)',
    GroupDiscountMode.separateInvoice =>
      'separate invoice per beneficiary (RMC 38-2012)',
    GroupDiscountMode.perPerson =>
      'discount allocated by number of persons (RMC 38-2012)',
  };
  return 'Group bill: $headCount persons, $who; $how';
}

/// The remarks for [draft] once it is [GroupDiscountDraft.ready] with a
/// whole head count, else `null` (the web adds them only for an allocation
/// it could make).
String? groupRemarksFor(GroupDiscountDraft draft) {
  final count = int.tryParse(draft.headCount.trim());
  if (!draft.ready || count == null || count < 1 || count > 100) return null;
  return groupDiscountRemarks(
    mode: draft.mode,
    headCount: count,
    classifications: [for (final row in draft.completeRows) row.classification],
  );
}

/// The notes the web saves: the typed notes, then the remarks on a new line
/// unless the notes already hold them.
String notesWithGroupRemarks(String notes, String? remarks) {
  if (remarks == null || notes.contains(remarks)) return notes;
  return [notes.trim(), remarks].where((part) => part.isNotEmpty).join('\n');
}

/// Whether [item] is a food or restaurant-meal item (`isFood`, "Yes" from
/// `/workspace-data/products-services`), as the web reads it.
bool isFoodItem(CatalogItem item) {
  final value = item.record['isFood'];
  return value == true || value == 'Yes';
}

/// Whether [line] is a food line: its catalog item is food, by [foodItemIds]
/// (the catalog's food items) or by its own record. A free-text line never
/// is.
bool isFoodLine(LinePick line, Set<String>? foodItemIds) {
  if (line.isFreeText) return false;
  return (foodItemIds?.contains(line.itemId) ?? false) || isFoodItem(line.item);
}
