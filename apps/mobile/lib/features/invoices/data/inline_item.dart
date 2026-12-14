import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:mobile/features/setup/data/products_services.dart';
import 'package:mobile/services/api/idempotency_interceptor.dart';

/// INV-11 (M07, M08, M22): free-text lines and the inline item.
///
/// A free-text line is typed on the invoice and never creates a catalog
/// record: it is sent with no `productServiceId` (`sales_invoice_line`
/// keeps `product_service_id` null; there is no separate free-text column).
///
/// The inline item is saved through `POST /workspace-data/products-services`
/// in quick-create mode, as the registered write [WriteOperation.catalogSave]
/// (never resent automatically). Only what the user filled is sent, so the
/// classification facts they left out stay unset on the server (M22). The ID
/// the server answers is used once, for one line; refreshing the catalog
/// afterwards never saves again.

/// What a free-text line needs before it is added: a description.
Map<String, String> validateFreeTextLine({required String description}) => {
  if (description.trim().isEmpty) 'description': 'Enter what this line is for.',
};

/// The fields the inline item sheet offers. Everything else on a catalog
/// item (discountable and food flags, statutory classification and its
/// evidence, account mappings, cost, notes, status) is left to the full
/// Products and Services screen.
const inlineItemFields = ['name', 'unitPrice', 'unit', 'sku'];

/// The body the inline item sends: `quickCreate`, the type and the name, and
/// only the other fields the user filled (AC4). `mode: create` is added by
/// [CatalogRepository.save].
Map<String, Object?> quickCreateBody({
  required String type,
  required String name,
  String unitPrice = '',
  String unit = '',
  String sku = '',
  String? taxConfigId,
}) => {
  'quickCreate': true,
  'type': type,
  'name': name.trim(),
  if (taxConfigId != null && taxConfigId.isNotEmpty)
    'taxConfigId': int.tryParse(taxConfigId) ?? taxConfigId,
  if (unitPrice.trim().isNotEmpty) 'unitPrice': unitPrice.trim(),
  if (unit.trim().isNotEmpty) 'unit': unit.trim(),
  if (sku.trim().isNotEmpty) 'sku': sku.trim(),
};

/// The checks the sheet makes before sending; the server checks again.
Map<String, String> validateInlineItem({required String name}) => {
  if (name.trim().isEmpty) 'name': 'Item name is required.',
};

/// The item a line uses after a quick-create: the saved [id] with the facts
/// that were sent. Used when the catalog could not be refreshed, so the line
/// still carries the one saved ID.
CatalogItem quickCreatedItem(String id, Map<String, Object?> body) {
  String text(String key) {
    final value = body[key];
    return value is String ? value : '';
  }

  final price = text('unitPrice');
  return CatalogItem({
    'id': id,
    'name': text('name'),
    'type': text('type'),
    'sku': text('sku'),
    'unit': text('unit'),
    'unitPrice': price.isEmpty ? '0' : price,
    'status': 'Active',
    if (body['taxConfigId'] != null) 'taxConfigId': '${body['taxConfigId']}',
  });
}

/// Where the inline item sheet is.
enum InlineItemPhase {
  /// Nothing sent yet, or the entries changed after a refusal.
  editing,

  /// The save is on its way.
  saving,

  /// Saved; the catalog is being refreshed.
  refreshing,

  /// Saved and ready to add to the invoice.
  ready,

  /// Saved, but the catalog could not be refreshed. The saved ID is still
  /// used; only the refresh is retried.
  refreshFailed,

  /// The server refused it with a reason; nothing was saved.
  refused,

  /// The server refused it for lack of the catalog page (403).
  denied,

  /// The answer was lost: it may have been saved. Saving again sends the
  /// same key and body, and the server answers with the same item.
  lost,

  /// Not saved (offline before sending, paused writes, a server error).
  failed,
}

/// The inline item sheet's state. [save] sends the quick-create once per
/// intent; after the server answers with an ID, nothing is sent again:
/// [retryRefresh] only reads the catalog.
class InlineItemController extends ChangeNotifier {
  InlineItemController({
    required Future<String?> Function(Map<String, Object?> body, String key)
    save,
    required Future<Catalog> Function() refresh,
    String Function()? newKey,
  }) : _save = save,
       _refresh = refresh,
       _newKey = newKey ?? newIdempotencyKey;

  final Future<String?> Function(Map<String, Object?> body, String key) _save;
  final Future<Catalog> Function() _refresh;
  final String Function() _newKey;

  InlineItemPhase _phase = InlineItemPhase.editing;
  String? _key;
  Map<String, Object?>? _sent;
  String? _savedId;
  CatalogItem? _item;
  bool _used = false;
  String? _message;
  Map<String, String> _fieldErrors = const {};
  bool _disposed = false;

  InlineItemPhase get phase => _phase;

  /// The ID the server answered, once saved.
  String? get savedId => _savedId;

  /// The idempotency key of the intent on its way, or kept after a loss.
  String? get key => _key;

  /// The reason shown above the form, or `null`.
  String? get message => _message;

  /// The server's or the sheet's reason for one field.
  String? fieldError(String field) => _fieldErrors[field];

  bool get busy =>
      _phase == InlineItemPhase.saving || _phase == InlineItemPhase.refreshing;

  /// Whether the entries are locked: sending, or saved.
  bool get saved => _savedId != null;

  /// Whether the saved item can be added to the invoice.
  bool get canUse =>
      _item != null &&
      !_used &&
      (_phase == InlineItemPhase.ready ||
          _phase == InlineItemPhase.refreshFailed);

  /// Sends [body] (from [quickCreateBody]). The same body after a lost answer
  /// is the same intent and keeps its key; a changed body is a new intent
  /// (P09). Once saved, it sends nothing.
  Future<void> save(Map<String, Object?> body) async {
    if (busy || saved) return;
    final errors = validateInlineItem(name: '${body['name'] ?? ''}');
    if (errors.isNotEmpty) {
      _fieldErrors = errors;
      _message = 'Not saved. Check the highlighted field.';
      _phase = InlineItemPhase.refused;
      _notify();
      return;
    }
    if (_key == null || !mapEquals(_sent, body)) _key = _newKey();
    _sent = Map.unmodifiable(body);
    _phase = InlineItemPhase.saving;
    _message = null;
    _fieldErrors = const {};
    _notify();
    try {
      final id = await _save(body, _key!);
      if (_disposed) return;
      if (id == null || id.isEmpty) {
        // Saved, but the answer carried no ID: never guess one, never save
        // again with a new key.
        _phase = InlineItemPhase.lost;
        _message = savedWithoutIdText;
        _notify();
        return;
      }
      _savedId = id;
      _key = null;
      await _load();
    } on DioException catch (error) {
      if (_disposed) return;
      _failed(error);
    }
  }

  /// Reads the catalog again after a failed refresh. Never saves again: the
  /// line keeps the ID the server already answered (AC2).
  Future<void> retryRefresh() async {
    if (_savedId == null || busy) return;
    await _load();
  }

  /// The saved item, for one line. A second call answers `null`: the ID is
  /// used once (AC2).
  CatalogItem? take() {
    if (!canUse) return null;
    _used = true;
    _notify();
    return _item;
  }

  Future<void> _load() async {
    _phase = InlineItemPhase.refreshing;
    _notify();
    final fallback = quickCreatedItem(_savedId!, _sent ?? const {});
    try {
      final catalog = await _refresh();
      if (_disposed) return;
      final found = catalog.items.firstWhere(
        (item) => item.id == _savedId,
        orElse: () => fallback,
      );
      // The line starts with the treatment that was picked in the form.
      final tax = fallback.record['taxConfigId'];
      _item = tax == null
          ? found
          : CatalogItem({...found.record, 'taxConfigId': tax});
      _phase = InlineItemPhase.ready;
      _message = null;
    } on Object {
      if (_disposed) return;
      _item = fallback;
      _phase = InlineItemPhase.refreshFailed;
      _message = refreshFailedText;
    }
    _notify();
  }

  void _failed(DioException error) {
    final refusal = catalogRefusalOf(error);
    if (refusal != null) {
      _key = null;
      _phase = InlineItemPhase.refused;
      if (refusal.field != null) {
        _fieldErrors = {refusal.field!: refusal.message};
        _message = 'Not saved. Check the highlighted field.';
      } else {
        _message = 'Not saved: ${refusal.message}';
      }
    } else if (error.response?.statusCode == 403) {
      _key = null;
      _phase = InlineItemPhase.denied;
      _message = inlineItemDeniedText;
    } else if (responseLost(error)) {
      // The key stays: saving again sends the same intent (P08).
      _phase = InlineItemPhase.lost;
      _message = inlineItemLostText;
    } else {
      _key = null;
      _phase = InlineItemPhase.failed;
      _message = 'Not saved. Your entries are kept. Try again.';
    }
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}

const inlineItemDeniedText =
    'Not saved. Your account can\u2019t add catalog items in this workspace.';
const inlineItemLostText =
    'The answer was lost. Your entries are kept; save again to send the same '
    'item. It won\u2019t be added twice.';
const savedWithoutIdText =
    'The server didn\u2019t return the new item. Check the catalog before '
    'trying again.';
const refreshFailedText =
    'Saved to the catalog, but the catalog couldn\u2019t be refreshed. You can '
    'still add the saved item; refreshing again won\u2019t save it twice.';
