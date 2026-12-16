/// RON-366 and RON-367: branch requests, the web's
/// `features/branch-requests` over `branchRequestsContract`. A company asks
/// for a new branch, or a change to one, with its BIR documents; the
/// onboarding team approves it or asks for corrections. Nothing here is
/// cached, queued or logged.
library;

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/applicant_onboarding/data/applicant_document_picker.dart';
import 'package:mobile/services/api/api_client.dart';

/// The server answered something that is not a branch request.
class MalformedBranchRequest implements Exception {
  const MalformedBranchRequest();
}

/// The registered details of a branch, with the web's labels and help.
enum BranchDetail {
  code(
    'Branch code',
    maxLength: 3,
    help: '001 for your first branch, then 002',
    numeric: true,
  ),
  tinBranchSuffix(
    'TIN branch suffix',
    maxLength: 5,
    help: 'The last five digits on the branch’s COR',
    numeric: true,
  ),
  name('Branch name', maxLength: 160),
  address(
    'Registered address',
    maxLength: 300,
    help: 'Exactly as it appears on the branch’s COR',
  ),
  rdo(
    'Revenue District Office',
    maxLength: 120,
    help: 'For example, RDO 39 South Quezon City',
  );

  const BranchDetail(
    this.label, {
    required this.maxLength,
    this.help,
    this.numeric = false,
  });

  final String label;
  final int maxLength;
  final String? help;
  final bool numeric;
}

/// The documents of a branch request: one file each, only the certificate
/// is required.
enum BranchDocumentKind {
  birRegistration(
    'bir-registration',
    'BIR Certificate of Registration of this branch (BIR Form 2303)',
    'BIR issues a separate certificate for each branch.',
    required: true,
  ),
  birNotification(
    'bir-notification',
    'Proof that BIR was notified about this branch',
    'For example, the letter you filed with BIR and their receiving stamp.',
  ),
  ptiDocument(
    'pti-document',
    'Permit to Issue (PTI) document of this branch',
    'The permit document BIR issued for this branch, if you already have it.',
  );

  const BranchDocumentKind(
    this.wire,
    this.label,
    this.help, {
    this.required = false,
  });

  final String wire;
  final String label;
  final String help;
  final bool required;

  static BranchDocumentKind? parse(Object? wire) =>
      values.where((kind) => kind.wire == wire).firstOrNull;
}

/// The web's `branchItemLabels`: the label of a detail or document key.
String branchItemLabel(String item) =>
    BranchDetail.values.where((d) => d.name == item).firstOrNull?.label ??
    BranchDocumentKind.parse(item)?.label ??
    item;

enum BranchRequestStatus {
  submitted('submitted'),
  changesRequested('changes_requested'),
  approved('approved'),
  cancelled('cancelled');

  const BranchRequestStatus(this.wire);

  final String wire;
}

class BranchRequestDocument {
  const BranchRequestDocument({
    required this.id,
    required this.kind,
    required this.name,
    required this.mimeType,
  });

  final String id;
  final BranchDocumentKind kind;
  final String name;
  final String mimeType;

  bool get isPdf => mimeType == 'application/pdf';
}

/// One thing the reviewer asked to correct: [item] is a [BranchDetail] name
/// or a [BranchDocumentKind] wire value.
typedef BranchCorrection = ({String item, String? remark});

class BranchRequest {
  const BranchRequest({
    required this.id,
    required this.isNew,
    required this.status,
    required this.version,
    required this.companyName,
    required this.branchId,
    required this.requestedByName,
    required this.requestedByEmail,
    required this.details,
    required this.current,
    required this.documents,
    required this.corrections,
    required this.reviewNote,
    required this.updated,
    required this.submittedAt,
  });

  factory BranchRequest.fromJson(Object? json) {
    Never bad() => throw const MalformedBranchRequest();
    if (json is! Map) bad();
    final status = BranchRequestStatus.values
        .where((s) => s.wire == json['status'])
        .firstOrNull;
    final details = json['details'];
    final documents = json['documents'];
    final corrections = json['corrections'];
    final current = json['current'];
    final by = json['requestedBy'];
    final updated = json['updated'];
    final id = json['id'];
    final version = json['version'];
    if (id is! String ||
        version is! int ||
        status == null ||
        !const {'new', 'change'}.contains(json['type']) ||
        details is! Map ||
        documents is! List ||
        corrections is! List) {
      bad();
    }
    return BranchRequest(
      id: id,
      isNew: json['type'] == 'new',
      status: status,
      version: version,
      companyName: json['companyName'] as String? ?? '',
      branchId: (json['branchId'] as num?)?.toInt(),
      requestedByName: by is Map ? by['name'] as String? ?? '' : '',
      requestedByEmail: by is Map ? by['email'] as String? ?? '' : '',
      details: {
        for (final detail in BranchDetail.values)
          detail: details[detail.name] is String
              ? details[detail.name] as String
              : bad(),
      },
      current: current is Map
          ? {
              for (final detail in BranchDetail.values)
                if (current[detail.name] is String)
                  detail: current[detail.name] as String,
            }
          : null,
      documents: [
        for (final row in documents)
          if (row is Map &&
              row['id'] is String &&
              BranchDocumentKind.parse(row['kind']) != null)
            BranchRequestDocument(
              id: row['id'] as String,
              kind: BranchDocumentKind.parse(row['kind'])!,
              name: row['name'] as String? ?? '',
              mimeType: row['mimeType'] as String? ?? '',
            )
          else
            bad(),
      ],
      corrections: [
        for (final row in corrections)
          if (row is Map && row['item'] is String)
            (item: row['item'] as String, remark: row['remark'] as String?)
          else
            bad(),
      ],
      reviewNote: json['reviewNote'] as String?,
      updated: updated is List ? updated.whereType<String>().toList() : null,
      submittedAt: DateTime.tryParse(json['submittedAt'] as String? ?? ''),
    );
  }

  final String id;
  final bool isNew;
  final BranchRequestStatus status;
  final int version;
  final String companyName;

  /// The approved branch a change is for, or the branch an approval made.
  final int? branchId;
  final String requestedByName;
  final String requestedByEmail;
  final Map<BranchDetail, String> details;

  /// The approved registration a change would replace.
  final Map<BranchDetail, String>? current;
  final List<BranchRequestDocument> documents;
  final List<BranchCorrection> corrections;
  final String? reviewNote;

  /// What the client changed after the last corrections, or null.
  final List<String>? updated;
  final DateTime? submittedAt;

  String get name => details[BranchDetail.name]!;
  String get code => details[BranchDetail.code]!;

  BranchRequestDocument? documentOf(BranchDocumentKind kind) =>
      documents.where((document) => document.kind == kind).firstOrNull;

  BranchCorrection? correctionOf(String item) =>
      corrections.where((correction) => correction.item == item).firstOrNull;
}

/// The contract's checks on the details, with its words. The server checks
/// again; its answer wins.
Map<String, String> branchDetailProblems(Map<BranchDetail, String> details) {
  String v(BranchDetail detail) => (details[detail] ?? '').trim();
  return {
    if (!RegExp(r'^\d{3}$').hasMatch(v(BranchDetail.code)))
      BranchDetail.code.name: 'Use a three-digit branch code.'
    else if (v(BranchDetail.code) == '000')
      BranchDetail.code.name:
          '000 is the head office. Use 001, 002, and so on.',
    if (!RegExp(r'^\d{5}$').hasMatch(v(BranchDetail.tinBranchSuffix)))
      BranchDetail.tinBranchSuffix.name:
          'The TIN branch suffix has five digits, for example 00001.',
    if (v(BranchDetail.name).isEmpty)
      BranchDetail.name.name: 'Enter the branch name.',
    if (v(BranchDetail.address).isEmpty)
      BranchDetail.address.name: 'Enter the registered address.',
    if (v(BranchDetail.rdo).isEmpty)
      BranchDetail.rdo.name: 'Enter the branch’s RDO.',
  };
}

const missingBranchCertificateMessage = 'Upload this document to continue.';

/// The form key (`error.details.field`) a refusal names, or null.
String? branchRequestFieldOf(DioException error) {
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final details = nested is Map ? nested['details'] : null;
  final field = details is Map ? details['field'] : null;
  final known =
      BranchDetail.values.any((detail) => detail.name == field) ||
      BranchDocumentKind.parse(field) != null;
  return known ? field as String : null;
}

/// The fixed sentence shown on the refused [field] (never server text).
String branchFieldRefusal(String field, int? status) =>
    switch ((field, status)) {
      ('code', 409) =>
        'This branch code is already used or already requested. Use another '
            'one.',
      ('code', _) => 'This branch code was not accepted. Check it.',
      ('tinBranchSuffix', _) =>
        'The TIN branch suffix has five digits, for example 00001.',
      _ when BranchDocumentKind.parse(field) != null =>
        'This document was not accepted. Choose it again.',
      _ => 'This was not accepted. Check it.',
    };

/// RON-410: the request is no longer open, so it cannot be edited (web words).
const branchRequestClosedMessage =
    'This request was already decided or cancelled.';

/// RON-410: the server has a newer version than the one that was edited.
const branchRequestMovedOnMessage =
    'This request changed while you were editing it, so your changes were '
    'not saved. Its latest details are below.';

/// The fixed sentence for a refused request that names no field.
String branchRequestRefusal(int? status) => switch (status) {
  400 =>
    'Some details were not accepted. Check them and the documents, then send '
        'again.',
  403 => 'Only a company administrator can request a branch.',
  404 => 'This branch or request is no longer there. Go back and refresh.',
  409 =>
    'This request changed, or another one for this branch is open. Go back '
        'and refresh before sending it again.',
  413 => applicantDocumentSizeMessage,
  429 => 'Too many uploads in progress. Try again shortly.',
  _ => 'The request could not be sent. Try again.',
};

/// The fixed sentence for a refused cancellation.
String branchCancelRefusal(int? status) => switch (status) {
  403 => 'Only a company administrator can cancel a branch request.',
  404 || 409 =>
    'This request changed or was already decided, so it was not cancelled. '
        'The list shows it as it is now.',
  _ => 'The request could not be cancelled. Try again.',
};

/// How long one request with its documents may take. The server gives up
/// after 60 s.
const branchRequestTimeout = Duration(seconds: 90);

typedef BranchReviewPage = ({
  List<BranchRequest> items,
  int total,
  int pending,
});

class BranchRequestsRepository {
  BranchRequestsRepository(this._dio);

  final Dio _dio;

  static String get _own => '${ApiConstants.versionedUrl}/branch-requests';
  static String get _review =>
      '${ApiConstants.versionedUrl}/onboarding/branch-requests';

  static Options get _fresh => Options(headers: {'Cache-Control': 'no-store'});

  static List<BranchRequest> _rows(Object? rows) => rows is List
      ? [for (final row in rows) BranchRequest.fromJson(row)]
      : throw const MalformedBranchRequest();

  /// `branchRequests.list`: the company's open requests (at most 30).
  Future<List<BranchRequest>> open() async =>
      _rows((await _dio.get<Object?>(_own, options: _fresh)).data);

  /// `POST /branch-requests`: [request] as the JSON field and one part per
  /// file. The same [request] and [files] are the same body every time.
  Future<BranchRequest> submit(
    Map<String, Object?> request,
    Map<BranchDocumentKind, PreparedApplicantDocument> files,
    Options options,
  ) async {
    final response = await _dio.post<Object?>(
      _own,
      data: FormData.fromMap({
        'request': jsonEncode(request),
        for (final MapEntry(key: kind, value: file) in files.entries)
          kind.wire: MultipartFile.fromBytes(
            file.bytes,
            filename: file.name,
            contentType: DioMediaType.parse(file.type.mime),
          ),
      }),
      options: options.copyWith(
        contentType: Headers.multipartFormDataContentType,
        sendTimeout: branchRequestTimeout,
        receiveTimeout: branchRequestTimeout,
      ),
    );
    return BranchRequest.fromJson(response.data);
  }

  /// `branchRequests.cancel`, for the version that was read.
  Future<void> cancel(String id, int version, Options options) =>
      _dio.post<Object?>(
        '$_own/${Uri.encodeComponent(id)}/cancel',
        data: {'version': version},
        options: options,
      );

  /// `branchRequests.listReview`: one page of ten, the waiting ones first.
  Future<BranchReviewPage> review({required int page, String? search}) async {
    final data = (await _dio.get<Object?>(
      _review,
      queryParameters: {'page': page, 'search': ?search},
      options: _fresh,
    )).data;
    if (data is! Map || data['total'] is! int || data['pending'] is! int) {
      throw const MalformedBranchRequest();
    }
    return (
      items: _rows(data['items']),
      total: data['total'] as int,
      pending: data['pending'] as int,
    );
  }

  /// `branchRequests.decide`: the request as decided.
  Future<BranchRequest> decide(
    String id,
    Map<String, Object?> body,
    Options options,
  ) async => BranchRequest.fromJson(
    (await _dio.post<Object?>(
      '$_review/${Uri.encodeComponent(id)}/decision',
      data: body,
      options: options,
    )).data,
  );

  /// One private document's bytes, held in memory only.
  Future<Uint8List> document(
    String requestId,
    String documentId, {
    required bool reviewer,
  }) async {
    final response = await _dio.get<List<int>>(
      '${reviewer ? _review : _own}/${Uri.encodeComponent(requestId)}'
      '/documents/${Uri.encodeComponent(documentId)}',
      options: _fresh.copyWith(responseType: ResponseType.bytes),
    );
    final bytes = response.data;
    if (bytes == null || bytes.isEmpty) throw const MalformedBranchRequest();
    return Uint8List.fromList(bytes);
  }
}

final branchRequestsRepositoryProvider = Provider<BranchRequestsRepository>(
  (ref) => BranchRequestsRepository(ref.watch(dioProvider)),
);
