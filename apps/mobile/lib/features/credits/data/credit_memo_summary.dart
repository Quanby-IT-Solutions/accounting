import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/credits/data/credit_history.dart';
import 'package:mobile/features/credits/data/credit_request.dart';

/// What the chips of the Credit Memos list narrow it to (RON-379): where a
/// request stands, in the words of its step track. A rejected memo shows
/// only under All.
enum CreditMemoFilter {
  all('All'),
  requested('Requested'),
  approved('Approved'),
  posted('Posted');

  const CreditMemoFilter(this.label);
  final String label;

  bool matches(CreditMemo memo) => switch (this) {
    all => true,
    requested => !memo.posted && memo.status == CreditStatus.pending,
    approved => !memo.posted && memo.status == CreditStatus.approved,
    posted => memo.posted,
  };
}

/// The list's two summary figures (RON-379), over every memo of the
/// workspace: the register answers them all at once. Sums are exact cents;
/// a total is null when an amount can't be added exactly.
class CreditMemoSummary {
  const CreditMemoSummary._({
    required this.postedCount,
    required this.postedTotal,
    required this.awaitingCount,
    required this.awaitingTotal,
  });

  /// [today] (Manila) names the month the posted credits are counted in.
  factory CreditMemoSummary.of(List<CreditMemo> memos, BusinessDate today) {
    final posted = memos.where((memo) {
      final at = memo.postedAt ?? memo.requestedAt;
      return memo.posted &&
          at != null &&
          BusinessDate.todayInManila(at).startOfMonth.toIso() ==
              today.startOfMonth.toIso();
    });
    final awaiting = memos.where(CreditMemoFilter.requested.matches);
    return CreditMemoSummary._(
      postedCount: posted.length,
      postedTotal: _total(posted),
      awaitingCount: awaiting.length,
      awaitingTotal: _total(awaiting),
    );
  }

  /// Credit memos posted in the month, and what they credited.
  final int postedCount;
  final String? postedTotal;

  /// Credit memos waiting for approval, and what they ask for.
  final int awaitingCount;
  final String? awaitingTotal;

  static String? _total(Iterable<CreditMemo> memos) {
    var sum = BigInt.zero;
    for (final memo in memos) {
      final amount = scaledDecimal(memo.amount, moneyPlaces);
      if (amount == null) return null;
      sum += amount;
    }
    return unscaled(sum, moneyPlaces);
  }
}

const _months = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December', //
];

/// "December 2026".
String monthLabel(BusinessDate date) =>
    '${_months[date.month - 1]} ${date.year}';

/// [memos] by the Manila month they were requested in, in the order given
/// (the server's: newest first).
List<(String, List<CreditMemo>)> memosByMonth(Iterable<CreditMemo> memos) {
  final groups = <String, List<CreditMemo>>{};
  for (final memo in memos) {
    final at = memo.requestedAt;
    final label = at == null
        ? 'Date not recorded'
        : monthLabel(BusinessDate.todayInManila(at));
    groups.putIfAbsent(label, () => []).add(memo);
  }
  return [for (final entry in groups.entries) (entry.key, entry.value)];
}
