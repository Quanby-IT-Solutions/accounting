import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'customers.g.dart';

/// The server answered something that is not a customer list.
class MalformedCustomers implements Exception {
  const MalformedCustomers();
}

const customerTypes = ['Walk-in', 'Individual', 'Company', 'Government'];
const customerArStatuses = [
  'Cash Only',
  'Good Standing',
  'Watchlist',
  'Blocked',
];

/// One customer as `GET /workspace-data/customers` returns it (SET-7). Every
/// value is the server's string; money stays a decimal string (P05).
class Customer {
  const Customer(this.record);

  /// The saved record, by the server's key. A save sends it back with the
  /// edits on top, as the web does.
  final Map<String, Object?> record;

  String text(String key) {
    final value = record[key];
    return value is String ? value : (value == null ? '' : '$value');
  }

  String get id => text('id');
  String get customerNo => text('customerNo');
  String get name => text('name');
  String get type => text('type');
  String get arStatus => text('arStatus');
  String get status => text('status');
  String get creditLimit => text('creditLimit');
  bool get active => status == 'Active';
  bool get walkIn => type == 'Walk-in';

  /// The protected walk-in record: its number, type, name and status are
  /// fixed, and it can't be archived (SET-7 AC2).
  bool get protected => text('isProtected') == 'Yes';

  /// The body a save sends: the saved record with [edits] on top.
  Map<String, Object?> draft(Map<String, String> edits) => {
    ...record,
    ...edits,
  };
}

List<Customer> parseCustomers(Object? json) {
  if (json is! Map || json['records'] is! List) {
    throw const MalformedCustomers();
  }
  return [
    for (final row in json['records'] as List)
      if (row is Map && row['id'] != null)
        Customer(Map<String, Object?>.from(row))
      else
        throw const MalformedCustomers(),
  ];
}

/// A save the server refused with a reason (400 or 409): the field it names,
/// if any, and its message.
class CustomerRefused implements Exception {
  const CustomerRefused(this.message, {this.field});

  final String message;
  final String? field;
}

CustomerRefused? customerRefusalOf(DioException error) {
  final status = error.response?.statusCode;
  if (status != 400 && status != 409) return null;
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
  return CustomerRefused(
    text.length > 300 ? text.substring(0, 300) : text,
    field: field is String ? field : null,
  );
}

class CustomersRepository {
  CustomersRepository(this._dio);

  final Dio _dio;

  Future<List<Customer>> load() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/customers',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCustomers(response.data);
  }

  /// `POST /workspace-data/customers` (`{mode, id, ...draft}`): a registered
  /// write that is never resent automatically. [key] is the intent's key,
  /// kept by the screen until the server answers.
  Future<void> save(
    Map<String, Object?> draft, {
    required bool create,
    required String key,
  }) => sendWrite(WriteOperation.customerSave, (options) async {
    await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/customers',
      data: {...draft, 'mode': create ? 'create' : 'edit'},
      options: options,
    );
  }, key: key);
}

@riverpod
CustomersRepository customersRepository(Ref ref) =>
    CustomersRepository(ref.watch(dioProvider));
