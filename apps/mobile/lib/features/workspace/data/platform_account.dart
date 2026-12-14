/// Whether an account with no company is a platform administrator, from the
/// session the server projects (`isPlatformAdmin`, `canReviewOnboarding`).
/// Never derived from a role (PRD D6).
library;

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/workspace/data/workspace_repository.dart';
import 'package:mobile/services/api/api_client.dart';

typedef PlatformAccount = ({bool canReviewOnboarding});

class PlatformAccountRepository {
  PlatformAccountRepository(this._dio);

  final Dio _dio;

  /// `null` for any other account. No answer is [WorkspaceLoadFailed], so a
  /// bad network is never read as "not an administrator" (P01).
  Future<PlatformAccount?> load() async {
    final Response<Object?> response;
    try {
      response = await _dio.get<Object?>(
        ApiConstants.getSession,
        queryParameters: const {'disableRefresh': 'true'},
      );
    } on DioException catch (error) {
      if (error.type == DioExceptionType.cancel) rethrow;
      final status = error.response?.statusCode;
      if (status == null || status >= 500) throw const WorkspaceLoadFailed();
      return null;
    }
    final body = response.data;
    final user = body is Map ? body['user'] : null;
    if (user is! Map || user['isPlatformAdmin'] != true) return null;
    return (canReviewOnboarding: user['canReviewOnboarding'] == true);
  }
}

final platformAccountRepositoryProvider = Provider<PlatformAccountRepository>(
  (ref) => PlatformAccountRepository(ref.watch(dioProvider)),
);
