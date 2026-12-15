import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/features/setup/data/branch_registry.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'pos_terminals.g.dart';

/// The server answered something that is not a terminal registry.
class MalformedTerminals implements Exception {
  const MalformedTerminals();
}

const terminalStatuses = ['Draft', 'For Review', 'Active'];
const trainingModes = ['Enabled', 'Disabled'];
const onlineStatuses = ['Online', 'Offline'];

/// What a save sends from a saved record, besides `mode`, `id`, `status` and
/// `branchId`. The assigned series, the legacy `sequence*` fields and the
/// branch name are never among them.
const terminalEditableKeys = [
  'terminalCode',
  'machineIdentificationNo',
  'serialNo',
  'model',
  'softwareVersion',
  'permitToUseNo',
  'accreditationNo',
  'trainingMode',
  'onlineStatus',
  'notes',
];

/// The registry's path under the versioned API. Saves stay in this file's
/// repository; others may only read it.
const posTerminalsReadPath = '/workspace-data/pos-terminals';

/// One terminal as `GET /workspace-data/pos-terminals` returns it (SET-6).
class Terminal {
  const Terminal(this.record);

  final Map<String, Object?> record;

  String text(String key) {
    final value = record[key];
    return value == null ? '' : '$value';
  }

  String get id => text('id');
  String get terminalCode => text('terminalCode');
  String get machineIdentificationNo => text('machineIdentificationNo');
  String get serialNo => text('serialNo');
  String get status => text('status');
  bool get archived => status == 'Archived';

  /// The stable branch reference; [branchName] is only for display.
  int get branchId => int.parse(text('branchId'));
  String get branchName => text('branch');

  /// The assigned invoice series, shown read-only. Empty when there is none.
  String get invoiceSeries {
    final value = text('invoiceSeries');
    return value == '-' ? '' : value;
  }

  bool get seriesExhausted => record['invoiceSeriesExhausted'] == true;
  bool get seriesNearlyExhausted =>
      record['invoiceSeriesNearlyExhausted'] == true;

  /// The body a save sends: the saved record's editable values with [edits]
  /// on top, linked to [branchId] (its own branch unless changed).
  Map<String, Object?> draft(Map<String, String> edits, {int? branchId}) => {
    'id': id,
    'status': status,
    for (final key in terminalEditableKeys) key: text(key),
    ...edits,
    'branchId': branchId ?? this.branchId,
  };
}

class TerminalRegistry {
  const TerminalRegistry(this.terminals, this.branches);

  final List<Terminal> terminals;

  /// The company branches the server offers this workspace, by stable ID.
  final List<RegistryBranch> branches;

  /// Branches a terminal can be put on.
  List<RegistryBranch> get activeBranches => [
    for (final branch in branches)
      if (branch.isActive == true) branch,
  ];
}

List<Terminal> parseTerminals(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedTerminals();
  }
  return [
    for (final row in json['records'] as List)
      if (row is Map &&
          row['id'] != null &&
          int.tryParse('${row['branchId']}') != null)
        Terminal(Map<String, Object?>.from(row))
      else
        throw const MalformedTerminals(),
  ];
}

/// `GET /workspace-data/branches`: the list the web's terminal form uses. It
/// needs no branch-setup page grant, unlike `einvoiceFunctional`'s directory.
List<RegistryBranch> parseTerminalBranches(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedTerminals();
  }
  return [
    for (final row in json['records'] as List)
      if (row is Map && int.tryParse('${row['id']}') != null)
        RegistryBranch(
          id: int.parse('${row['id']}'),
          code: '${row['code'] ?? ''}',
          name: '${row['name'] ?? ''}',
          address: '${row['address'] ?? ''}',
          tinBranchSuffix: '${row['tinBranchSuffix'] ?? ''}',
          isHeadOffice: row['isHeadOffice'] == 'Yes',
          isActive: row['status'] == 'Active',
        )
      else
        throw const MalformedTerminals(),
  ];
}

/// A save the server refused with a reason (400, 404 or 409): the field it
/// names, if any, and its message.
class TerminalRefused implements Exception {
  const TerminalRefused(this.message, {this.field});

  final String message;
  final String? field;
}

TerminalRefused? terminalRefusalOf(DioException error) {
  if (!const {400, 404, 409}.contains(error.response?.statusCode)) return null;
  final body = error.response?.data;
  final nested = body is Map ? body['error'] : null;
  final message = nested is Map
      ? nested['message']
      : body is Map
      ? body['message']
      : null;
  final field = body is Map ? body['field'] : null;
  if (message is! String || message.trim().isEmpty) return null;
  final text = message.trim();
  return TerminalRefused(
    text.length > 300 ? text.substring(0, 300) : text,
    field: field is String ? field : null,
  );
}

class TerminalRepository {
  TerminalRepository(this._dio);

  final Dio _dio;

  static const _terminals = posTerminalsReadPath;
  static const _branches = '/workspace-data/branches';

  /// Reads only. Opening the registry never creates a terminal or a series,
  /// and nothing about this phone is sent.
  Future<TerminalRegistry> load() async {
    Future<Object?> read(String path) async => (await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}$path',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    )).data;
    final answers = await Future.wait([read(_terminals), read(_branches)]);
    return TerminalRegistry(
      parseTerminals(answers[0]),
      parseTerminalBranches(answers[1]),
    );
  }

  /// `POST /workspace-data/pos-terminals` (`{mode, id, ...draft}`): a
  /// registered write that is never resent automatically. [key] is the
  /// intent's key, kept by the screen until the server answers.
  Future<void> save(
    Map<String, Object?> draft, {
    required bool create,
    required String key,
  }) => sendWrite(WriteOperation.terminalSave, (options) async {
    await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}$_terminals',
      data: {...draft, 'mode': create ? 'create' : 'edit'},
      options: options,
    );
  }, key: key);
}

@riverpod
TerminalRepository terminalRepository(Ref ref) =>
    TerminalRepository(ref.watch(dioProvider));
