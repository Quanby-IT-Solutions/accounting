/// RON-321: reviewing onboarding applications, the web's page
/// (`apps/web/features/applicant-onboarding/components/applicant-review.tsx`)
/// over `applicantOnboarding.listReview`, `getReview`, `decide` and the
/// private document download. Only the server says who may review.
library;

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/auth/presentation/providers/auth_provider.dart';
import 'package:mobile/services/api/api_client.dart';

/// The web's `statusLabel`.
const reviewStatusLabels = {
  ApplicantStatus.draft: 'Draft',
  ApplicantStatus.submitted: 'Pending review',
  ApplicantStatus.changesRequested: 'Corrections requested',
  ApplicantStatus.approved: 'Approved',
};

/// The web's `detailLabels`, in its order.
const reviewDetailLabels = {
  'legalName': 'Registered business name',
  'tradeName': 'Trade name',
  'tin': 'TIN',
  'branchCode': 'Branch code',
  'rdo': 'Revenue District Office',
  'address': 'Registered address',
  'contactName': 'Contact person',
  'position': 'Position',
  'phone': 'Phone',
  'taxpayerSize': 'Taxpayer size',
  'branchCount': 'Number of branches',
  'system': 'Invoicing system',
  'systemVersion': 'System name and version',
  'notes': 'Applicant notes',
  'categories': 'Business activities',
};

/// The web's `documentLabels`.
const reviewDocumentLabels = {
  ApplicantDocumentKind.birRegistration: 'BIR Certificate of Registration',
  ApplicantDocumentKind.representativeId: 'Representative’s government ID',
  ApplicantDocumentKind.systemDetails:
      'Invoicing system details and branch list',
  ApplicantDocumentKind.casPermit: 'CAS/CBA acknowledgement or permit',
  ApplicantDocumentKind.representativeAuthority:
      'Proof of representative’s authority',
  ApplicantDocumentKind.businessRegistration: 'SEC, DTI or CDA registration',
  ApplicantDocumentKind.businessPermit: 'Mayor’s or business permit',
  ApplicantDocumentKind.providerCertification:
      'Provider or developer certification',
  ApplicantDocumentKind.sampleInvoice: 'Sample invoice',
};

/// One row of the review queue.
class ReviewEntry {
  const ReviewEntry({
    required this.userId,
    required this.name,
    required this.email,
    required this.legalName,
    required this.status,
    required this.submittedAt,
  });

  final String userId;
  final String name;
  final String email;
  final String legalName;
  final ApplicantStatus status;
  final DateTime? submittedAt;

  String get title => legalName.isEmpty ? name : legalName;
}

class ReviewQueue {
  const ReviewQueue({required this.items, required this.nextCursor});

  final List<ReviewEntry> items;
  final String? nextCursor;
}

ReviewQueue parseReviewQueue(Object? json) {
  if (json is! Map || json['items'] is! List) {
    throw const FormatException('Expected a queue');
  }
  return ReviewQueue(
    items: [
      for (final row in json['items'] as List)
        if (row is Map &&
            row['userId'] is String &&
            ApplicantStatus.parse(row['status']) != null)
          ReviewEntry(
            userId: row['userId'] as String,
            name: row['name'] as String? ?? '',
            email: row['email'] as String? ?? '',
            legalName: row['legalName'] as String? ?? '',
            status: ApplicantStatus.parse(row['status'])!,
            submittedAt: DateTime.tryParse(row['submittedAt'] as String? ?? ''),
          )
        else
          throw const FormatException('Expected an application'),
    ],
    nextCursor: json['nextCursor'] as String?,
  );
}

class OnboardingReviewRepository {
  OnboardingReviewRepository(this._dio);

  final Dio _dio;

  static String get _base => '${ApiConstants.versionedUrl}/onboarding';

  Options get _fresh => Options(headers: {'Cache-Control': 'no-store'});

  Future<ReviewQueue> list(String? cursor) async {
    final response = await _dio.get<Object?>(
      '$_base/review',
      queryParameters: {'cursor': ?cursor},
      options: _fresh,
    );
    return parseReviewQueue(response.data);
  }

  Future<ApplicantApplication> get(String userId) async {
    final response = await _dio.get<Object?>(
      '$_base/review/${Uri.encodeComponent(userId)}',
      options: _fresh,
    );
    final application = ApplicantApplication.fromJson(response.data);
    if (application == null || application.userId != userId) {
      throw const FormatException('Expected the application');
    }
    return application;
  }

  /// `approve` or `request_changes`, for the [version] that was read.
  Future<void> decide(
    String userId,
    Map<String, Object?> body,
    Options options,
  ) => _dio.post<Object?>(
    '$_base/review/${Uri.encodeComponent(userId)}/decision',
    data: body,
    options: options,
  );

  /// One private document's bytes, held in memory only.
  Future<Uint8List> document(String userId, String documentId) async {
    final response = await _dio.get<List<int>>(
      '$_base/applications/${Uri.encodeComponent(userId)}'
      '/documents/${Uri.encodeComponent(documentId)}',
      options: _fresh.copyWith(responseType: ResponseType.bytes),
    );
    final bytes = response.data;
    if (bytes == null || bytes.isEmpty) {
      throw const FormatException('Empty document');
    }
    return Uint8List.fromList(bytes);
  }
}

final onboardingReviewRepositoryProvider = Provider<OnboardingReviewRepository>(
  (ref) => OnboardingReviewRepository(ref.watch(dioProvider)),
);

/// One page of the queue for the signed-in reviewer. Never cached.
final reviewQueueProvider = FutureProvider.autoDispose
    .family<ReviewQueue, String?>((ref, cursor) {
      ref.watch(currentUserProvider.select((user) => user?.id));
      return ref.watch(onboardingReviewRepositoryProvider).list(cursor);
    }, retry: (_, _) => null);

final reviewApplicationProvider = FutureProvider.autoDispose
    .family<ApplicantApplication, String>((ref, userId) {
      ref.watch(currentUserProvider.select((user) => user?.id));
      return ref.watch(onboardingReviewRepositoryProvider).get(userId);
    }, retry: (_, _) => null);

final reviewDocumentProvider = FutureProvider.autoDispose
    .family<Uint8List, ({String userId, String documentId})>((ref, key) {
      ref.watch(currentUserProvider.select((user) => user?.id));
      return ref
          .watch(onboardingReviewRepositoryProvider)
          .document(key.userId, key.documentId);
    }, retry: (_, _) => null);
