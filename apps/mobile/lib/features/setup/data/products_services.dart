import 'package:dio/dio.dart';
import 'package:mobile/core/constants/api_constants.dart';
import 'package:mobile/services/api/api_client.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';

part 'products_services.g.dart';

/// The server answered something that is not a catalog.
class MalformedCatalog implements Exception {
  const MalformedCatalog();
}

const itemTypes = ['Product', 'Service', 'Fee'];

/// Fee is a legacy type: shown and kept on saved records, never chosen for a
/// new one (SET-8 AC1).
const newItemTypes = ['Product', 'Service'];
const itemStatuses = ['Active', 'Draft', 'For Review'];

/// Keys a save never copies from the loaded record. The account mappings are
/// kept as saved when omitted, as on the web; so is the statutory
/// classification, which is sent only when its review changed (RON-317).
const _keptAsSaved = {
  'salesAccount',
  'inventoryAccount',
  'cogsAccount',
  'statutoryDiscountClassification',
};

/// One catalog item as `GET /workspace-data/products-services` returns it
/// (SET-8). Every value is the server's string; money stays a decimal string
/// (P05).
class CatalogItem {
  const CatalogItem(this.record);

  /// The saved record, by the server's key.
  final Map<String, Object?> record;

  String text(String key) {
    final value = record[key];
    return value is String ? value : (value == null ? '' : '$value');
  }

  String get id => text('id');
  String get sku => text('sku');
  String get barcode => text('barcode');
  String get name => text('name');
  String get type => text('type');
  String get unit => text('unit');
  String get unitPrice => text('unitPrice');
  String get cost => text('cost');
  String get status => text('status');
  bool get active => status == 'Active';

  /// The code of the item's tax ("VAT12" of the server's "VAT12 - Output
  /// VAT"), empty when the item names none.
  String get taxLabel => text('taxCode').split(' - ').first.trim();

  /// The reviewed statutory classification, as a label: "Unclassified",
  /// "Not eligible", or the reviewed categories.
  String get statutoryLabel {
    final value = record['statutoryDiscountClassification'];
    if (value is! Map) return 'Unclassified';
    final codes = value['categoryCodes'];
    if (codes is! List || codes.isEmpty) return 'Not eligible';
    return 'Reviewed eligible: ${codes.join(', ')}';
  }

  /// The body a save sends: the saved record with [edits] on top, without
  /// the keys the server keeps as saved when they are left out.
  Map<String, Object?> draft(Map<String, String> edits) => {
    for (final entry in record.entries)
      if (!_keptAsSaved.contains(entry.key)) entry.key: entry.value,
    ...edits,
  };
}

/// The catalog and the item types the company's issuing scope allows.
class Catalog {
  const Catalog(this.items, this.allowedItemTypes, {this.issuingScope = ''});

  final List<CatalogItem> items;
  final List<String> allowedItemTypes;

  /// INV-17: the company's issuing scope (`goods_and_services`,
  /// `goods_only` or `services_only`), empty when the server did not say.
  final String issuingScope;

  /// Types a new item may have: allowed by the scope, never Fee.
  List<String> get newTypes => [
    for (final t in newItemTypes)
      if (allowedItemTypes.contains(t)) t,
  ];
}

Catalog parseCatalog(Object? json) {
  if (json is! Map || json['records'] is! List) throw const MalformedCatalog();
  final allowed = json['allowedItemTypes'];
  return Catalog(
    [
      for (final row in json['records'] as List)
        if (row is Map && row['id'] != null)
          CatalogItem(Map<String, Object?>.from(row))
        else
          throw const MalformedCatalog(),
    ],
    allowed is List
        ? [
            for (final t in allowed)
              if (t is String && itemTypes.contains(t)) t,
          ]
        : itemTypes,
    issuingScope: json['issuingScope'] is String
        ? json['issuingScope'] as String
        : '',
  );
}

/// The items an invoice line may use (INV-4's picker): active, and of a type
/// the issuing scope allows. Archived, draft and for-review items never
/// appear (SET-8 AC4); the server refuses them on a line too.
List<CatalogItem> sellableItems(Catalog catalog) => [
  for (final item in catalog.items)
    if (item.active && catalog.allowedItemTypes.contains(item.type)) item,
];

/// A save the server refused with a reason (400 or 409): the field it names,
/// if any, and its message.
class CatalogRefused implements Exception {
  const CatalogRefused(this.message, {this.field});

  final String message;
  final String? field;
}

CatalogRefused? catalogRefusalOf(DioException error) {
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
  return CatalogRefused(
    text.length > 300 ? text.substring(0, 300) : text,
    field: field is String ? field : null,
  );
}

/// The item ID in a save's answer (`{ok: true, id}`), or `null`.
String? savedItemIdOf(Object? json) {
  final id = json is Map ? json['id'] : null;
  if (id is int && id > 0) return '$id';
  if (id is String && int.tryParse(id) != null) return id;
  return null;
}

class CatalogRepository {
  CatalogRepository(this._dio);

  final Dio _dio;

  Future<Catalog> load() async {
    final response = await _dio.get<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/products-services',
      options: Options(headers: {'Cache-Control': 'no-store'}),
    );
    return parseCatalog(response.data);
  }

  /// `POST /workspace-data/products-services` (`{mode, id, ...draft}`): a
  /// registered write that is never resent automatically. [key] is the
  /// intent's key, kept by the screen until the server answers. Answers the
  /// saved item's ID (`{ok, id}`), or `null` when the answer has none
  /// (INV-11 adds the new item to an invoice line by this ID).
  Future<String?> save(
    Map<String, Object?> draft, {
    required bool create,
    required String key,
  }) => sendWrite(WriteOperation.catalogSave, (options) async {
    final response = await _dio.post<Object?>(
      '${ApiConstants.versionedUrl}/workspace-data/products-services',
      data: {...draft, 'mode': create ? 'create' : 'edit'},
      options: options,
    );
    return savedItemIdOf(response.data);
  }, key: key);
}

@riverpod
CatalogRepository catalogRepository(Ref ref) =>
    CatalogRepository(ref.watch(dioProvider));
