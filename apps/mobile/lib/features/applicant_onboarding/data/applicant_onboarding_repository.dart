import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_application.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/context_generation_interceptor.dart';
import 'package:mobile/services/local_db/workspace_cache.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'applicant_onboarding_repository.g.dart';

/// How long one document upload may take. The server gives up after 30 s.
const applicantUploadTimeout = Duration(seconds: 60);

/// A 2xx answer that is not an application: the outcome is not known.
class ApplicantAnswerInvalid implements Exception {
  const ApplicantAnswerInvalid();

  @override
  String toString() => 'ApplicantAnswerInvalid';
}

/// The applicant's routes (`applicantOnboardingContract`, ACC-9). The
/// session alone says whose application it is: an applicant sends no
/// workspace header (none is bound) and no user ID.
class ApplicantOnboardingRepository {
  ApplicantOnboardingRepository(this._dio);

  final Dio _dio;

  String get _base => '${ApiConstants.versionedUrl}/onboarding/application';

  static ApplicantApplication _parse(Object? data) {
    final application = ApplicantApplication.fromJson(data);
    if (application == null) throw const ApplicantAnswerInvalid();
    return application;
  }

  /// `GET /onboarding/application`: the application, or `null` when this
  /// account has none (it is not an applicant).
  Future<ApplicantApplication?> current() async {
    final response = await _dio.get<Object?>(_base);
    final data = response.data;
    if (data == null || data == '' || data == 'null') return null;
    return _parse(data);
  }

  /// `PUT /onboarding/application`.
  Future<ApplicantApplication> save(
    Map<String, Object?> payload,
    Options options,
  ) async {
    final response = await _dio.put<Object?>(
      _base,
      data: payload,
      options: options,
    );
    return _parse(response.data);
  }

  /// `POST /onboarding/application/submit`.
  Future<ApplicantApplication> submit(
    Map<String, Object?> payload,
    Options options,
  ) async {
    final response = await _dio.post<Object?>(
      '$_base/submit',
      data: payload,
      options: options,
    );
    return _parse(response.data);
  }

  /// `DELETE /onboarding/application/documents/{documentId}`, `{version}`.
  Future<ApplicantApplication> removeDocument(
    String documentId,
    int version,
    Options options,
  ) async {
    final response = await _dio.delete<Object?>(
      '$_base/documents/${Uri.encodeComponent(documentId)}',
      data: {'version': version},
      options: options,
    );
    return _parse(response.data);
  }

  /// `GET /onboarding/applications/{userId}/documents/{documentId}`: one
  /// stored file (RON-396), held in memory only.
  Future<Uint8List> document(String userId, String documentId) async {
    final response = await _dio.get<List<int>>(
      '${ApiConstants.versionedUrl}/onboarding/applications/'
      '${Uri.encodeComponent(userId)}/documents/'
      '${Uri.encodeComponent(documentId)}',
      options: Options(
        headers: {'Cache-Control': 'no-store'},
        responseType: ResponseType.bytes,
      ),
    );
    final bytes = response.data;
    if (bytes == null || bytes.isEmpty) {
      throw const FormatException('Empty document');
    }
    return Uint8List.fromList(bytes);
  }

  /// `POST /onboarding/application/documents`: the one `file` part and the
  /// two fields the server accepts (`kind`, `version`).
  Future<ApplicantApplication> upload(
    PreparedApplicantDocument document,
    ApplicantDocumentKind kind,
    int version,
    Options options,
  ) async {
    final response = await _dio.post<Object?>(
      '$_base/documents',
      data: FormData.fromMap({
        'file': MultipartFile.fromBytes(
          document.bytes,
          filename: document.name,
          contentType: DioMediaType.parse(document.type.mime),
        ),
        'kind': kind.wire,
        'version': '$version',
      }),
      options: options.copyWith(
        contentType: Headers.multipartFormDataContentType,
        sendTimeout: applicantUploadTimeout,
        receiveTimeout: applicantUploadTimeout,
      ),
    );
    return _parse(response.data);
  }
}

@riverpod
ApplicantOnboardingRepository applicantOnboardingRepository(Ref ref) =>
    ApplicantOnboardingRepository(ref.watch(dioProvider));

/// Where an applicant's `operation_record` rows are kept: the user's own
/// encrypted database (purged at sign-out like any other), under a context
/// with no company and no branch, because an applicant has neither.
CacheContext applicantRecordContext(String userId) => CacheContext(
  env: cacheEnvironment,
  userId: userId,
  companyId: '',
  branch: '',
  generation: 0,
);

/// What became of a write.
enum ApplicantWriteFailure {
  /// The application changed since it was loaded (409): reload first.
  conflict,

  /// The server refused it; nothing changed.
  refused,

  /// The answer was lost: the change may or may not have been saved.
  unknown,

  /// Not sent: changes are paused while access is checked again (WSP-4), or
  /// the request was cancelled before it left.
  notSent,
}

/// The failure [error] stands for.
ApplicantWriteFailure applicantWriteFailureOf(Object error) {
  if (error is ApplicantAnswerInvalid) return ApplicantWriteFailure.unknown;
  if (error is! DioException) return ApplicantWriteFailure.unknown;
  // A write discarded after it may have reached the server is unconfirmed
  // (StaleContextResponse.unconfirmed, type unknown), handled below.
  if (error.error is WritesPaused || error.type == DioExceptionType.cancel) {
    return ApplicantWriteFailure.notSent;
  }
  final status = error.response?.statusCode;
  if (status == null) return ApplicantWriteFailure.unknown;
  if (status == 409) return ApplicantWriteFailure.conflict;
  if (status >= 500 || status == 408) return ApplicantWriteFailure.unknown;
  return ApplicantWriteFailure.refused;
}

/// Which write a refusal message is for.
enum ApplicantWriteKind { save, upload, remove, submit }

/// The app's fixed sentence for a refused write (never the server's text).
String applicantRefusalMessage(ApplicantWriteKind kind, int? status) =>
    switch ((kind, status)) {
      (_, 403) => 'This account can’t change an onboarding application.',
      (ApplicantWriteKind.upload, 413) =>
        'Choose a non-empty PDF, JPG or PNG up to 5 MB.',
      (ApplicantWriteKind.upload, 429) =>
        'Too many uploads in progress. Try again shortly.',
      (ApplicantWriteKind.upload, 400) =>
        'This document was not accepted. Upload PDF, JPG or PNG files up to '
            '5 MB each, up to 3 per category and 20 in total.',
      (ApplicantWriteKind.remove, 404) =>
        'This document is no longer in your application.',
      (ApplicantWriteKind.submit, 400) =>
        'Complete the required business and contact details and upload the '
            'required documents before submitting.',
      (ApplicantWriteKind.save, 400) =>
        'Some details were not accepted. Check them and save again.',
      _ => 'Unable to update your application. Please try again.',
    };

/// The web's 409 sentence.
const applicantConflictMessage =
    'This application changed since you opened it. Reload the saved version '
    'before making more changes.';
