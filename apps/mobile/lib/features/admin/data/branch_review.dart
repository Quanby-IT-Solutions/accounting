/// RON-367: reviewing branch requests, the web's
/// `features/branch-requests/components/branch-review.tsx` over
/// `branchRequests.listReview` and `decide`. Only the server says who may
/// review; nothing here is cached.
library;

import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/features/setup/data/branch_requests.dart';

/// Rows on one page of the server's list.
const branchReviewPageSize = 10;

typedef BranchReviewQuery = ({int page, String? search});

/// One page of the requests for the signed-in reviewer.
final branchReviewProvider = FutureProvider.autoDispose
    .family<BranchReviewPage, BranchReviewQuery>((ref, query) {
      ref.watch(currentUserProvider.select((user) => user?.id));
      return ref
          .watch(branchRequestsRepositoryProvider)
          .review(page: query.page, search: query.search);
    }, retry: (_, _) => null);

/// One request as the server has it now, or null when it is not in the list
/// (the server leaves out a cancelled one). There is no read for a single
/// request, so the pages are read until it is found; the ones waiting for a
/// decision come first.
final branchReviewRequestProvider = FutureProvider.autoDispose
    .family<BranchRequest?, String>((ref, id) async {
      ref.watch(currentUserProvider.select((user) => user?.id));
      final repository = ref.watch(branchRequestsRepositoryProvider);
      for (var page = 1; ; page++) {
        final result = await repository.review(page: page);
        for (final request in result.items) {
          if (request.id == id) return request;
        }
        if (result.items.isEmpty ||
            page * branchReviewPageSize >= result.total) {
          return null;
        }
      }
    }, retry: (_, _) => null);

/// What the server's copy says about a decision whose answer was lost.
enum DecisionTrace {
  /// The request carries exactly this decision.
  recorded,

  /// It is still waiting at the version that was decided.
  notRecorded,

  /// It moved on in another way: someone else decided it, or it is gone.
  superseded,
}

/// Compares [saved] with the decision [body] that was sent (P08).
DecisionTrace traceOfDecision(BranchRequest? saved, Map<String, Object?> body) {
  final version = body['version']! as int;
  if (saved == null) return DecisionTrace.superseded;
  if (saved.version == version) return DecisionTrace.notRecorded;
  if (saved.version != version + 1) return DecisionTrace.superseded;
  final approved = body['decision'] == 'approve';
  final same = approved
      ? saved.status == BranchRequestStatus.approved
      : saved.status == BranchRequestStatus.changesRequested &&
            saved.reviewNote == body['note'] &&
            jsonEncode(correctionsJson(saved.corrections)) ==
                jsonEncode(body['corrections'] ?? const <Object?>[]);
  return same ? DecisionTrace.recorded : DecisionTrace.superseded;
}

/// Corrections as the contract takes them.
List<Map<String, Object?>> correctionsJson(List<BranchCorrection> items) => [
  for (final (:item, :remark) in items) {'item': item, 'remark': ?remark},
];

/// The web's status words for a reviewer.
String branchReviewStatus(BranchRequest request) => switch (request.status) {
  BranchRequestStatus.changesRequested => 'Corrections requested',
  BranchRequestStatus.approved => 'Approved',
  BranchRequestStatus.cancelled => 'Cancelled',
  BranchRequestStatus.submitted =>
    request.updated == null ? 'For review' : 'Resubmitted, for review',
};

/// The fixed sentence for a refused decision (never server text).
String branchDecisionRefusal(int? status) => switch (status) {
  400 => 'The decision was not accepted. Check it and try again.',
  403 =>
    'Your account can’t decide this request. Another reviewer must decide a '
        'request you sent yourself.',
  404 => 'This request is no longer there.',
  409 =>
    'Not recorded: the request changed, or its branch code is already used. '
        'It is shown as it is now.',
  _ => 'The decision could not be recorded. Try again.',
};
