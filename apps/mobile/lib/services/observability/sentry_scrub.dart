import 'package:mobile/core/constants/redacted_fields.dart';
import 'package:mobile/services/observability/redaction.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

/// Request headers a report keeps; every other header is dropped.
const _keptHeaders = {'accept', 'content-type', 'user-agent', 'x-request-id'};

/// A breadcrumb that may leave the device, or `null` to drop it (MOB-4).
/// Mirrors `scrubErrorReportBreadcrumb`: console breadcrumbs are dropped,
/// messages lose URLs with tokens, TINs and emails, and data is redacted
/// with `url`, `from` and `to` stripped of tokens and queries.
Breadcrumb? scrubBreadcrumb(Breadcrumb? breadcrumb, [Hint? hint]) {
  if (breadcrumb == null || breadcrumb.category == 'console') return null;
  final message = breadcrumb.message;
  if (message != null) breadcrumb.message = sanitizeExportText(message);
  final data = breadcrumb.data;
  if (data != null) {
    final redacted = redactMap(data);
    for (final key in const ['url', 'from', 'to']) {
      final value = redacted[key];
      if (value is String && value != kRedactedValue) {
        redacted[key] = sanitizeExportUrl(value);
      }
    }
    breadcrumb.data = redacted;
  }
  return breadcrumb;
}

/// An event that may leave the device (MOB-4). Mirrors `scrubErrorReport`
/// in `packages/observability`: no user, no cookies, body, query string or
/// non-allowlisted headers; URLs without tokens or queries; messages without
/// TINs, emails or SQL bind values; extra data and tags redacted.
SentryEvent? scrubSentryEvent(SentryEvent event, [Hint? hint]) {
  event.user = null;

  final request = event.request;
  if (request != null) {
    final url = request.url;
    event.request = SentryRequest(
      url: url == null ? null : sanitizeExportUrl(url),
      method: request.method,
      headers: {
        for (final entry in request.headers.entries)
          if (_keptHeaders.contains(entry.key.toLowerCase()) &&
              !isRedactedKey(entry.key))
            entry.key: entry.value,
      },
    );
  }

  // `extra` is deprecated, but an SDK or plugin can still fill it.
  // ignore: deprecated_member_use
  final extra = event.extra;
  // ignore: deprecated_member_use
  if (extra != null) event.extra = redactMap(extra);
  final tags = event.tags;
  if (tags != null) {
    event.tags = redactMap(tags).map((key, value) => MapEntry(key, '$value'));
  }

  final message = event.message;
  if (message != null) {
    event.message = SentryMessage(sanitizeExportText(message.formatted));
  }
  final transaction = event.transaction;
  if (transaction != null) event.transaction = sanitizeExportUrl(transaction);

  for (final exception in event.exceptions ?? const <SentryException>[]) {
    final value = exception.value;
    if (value != null) exception.value = sanitizeExportText(value);
  }

  final breadcrumbs = event.breadcrumbs;
  if (breadcrumbs != null) {
    event.breadcrumbs = [
      for (final breadcrumb in breadcrumbs)
        if (scrubBreadcrumb(breadcrumb) case final kept?) kept,
    ];
  }
  return event;
}
