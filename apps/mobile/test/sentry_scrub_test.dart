import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/services/observability/sentry_scrub.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

/// A Sentry event leaves the device without tokens, cookies, emails, TINs or
/// a user (MOB-4, P14).
void main() {
  test('the event loses its user, cookies, body, query and secret headers', () {
    final event = SentryEvent(
      user: SentryUser(id: 'u1', email: 'juan@example.ph'),
      request: SentryRequest(
        url: 'https://api.test/api/v1/einvoice/buyer/tok123?token=x',
        method: 'GET',
        cookies: 'quanby-accounting.session_token=abc',
        queryString: 'token=x',
        data: {'password': 'p'},
        headers: {
          'Authorization': 'Bearer t',
          'Cookie': 'c',
          'Content-Type': 'application/json',
          'x-workspace-company-id': 'c1',
        },
      ),
    );
    final scrubbed = scrubSentryEvent(event)!;
    expect(scrubbed.user, isNull);
    final request = scrubbed.request!;
    expect(
      request.url,
      'https://api.test/api/v1/einvoice/buyer/[redacted]?[redacted]',
    );
    expect(request.cookies, isNull);
    expect(request.queryString, isNull);
    expect(request.data, isNull);
    expect(request.headers, {'Content-Type': 'application/json'});
  });

  test('messages, exceptions and the transaction lose personal data', () {
    final event = SentryEvent(
      message: SentryMessage(
        'Buyer juan@example.ph TIN 123-456-789',
        template: 'Buyer %s TIN %s',
        params: ['juan@example.ph', '123-456-789'],
      ),
      transaction: '/buyer-invoice/tok?x=1',
      exceptions: [
        SentryException(
          type: 'DioException',
          value: 'GET https://h/reset-password/zzz?token=a failed',
        ),
      ],
      tags: {'token': 't', 'screen': '/workspace'},
    );
    final scrubbed = scrubSentryEvent(event)!;
    expect(scrubbed.message!.formatted, 'Buyer [redacted] TIN [redacted]');
    expect(scrubbed.message!.params, isNull);
    expect(scrubbed.transaction, '/buyer-invoice/[redacted]?[redacted]');
    expect(
      scrubbed.exceptions!.single.value,
      'GET https://h/reset-password/[redacted]?[redacted] failed',
    );
    expect(scrubbed.tags, {'token': '[redacted]', 'screen': '/workspace'});
  });

  test('breadcrumbs: console dropped, URLs and data scrubbed', () {
    final event = SentryEvent(
      breadcrumbs: [
        Breadcrumb(category: 'console', message: 'token=abc'),
        Breadcrumb(
          category: 'navigation',
          data: {
            'from': '/buyer-invoice/tok1',
            'to': '/workspace?email=a@b.co',
          },
        ),
        Breadcrumb(
          message: 'Signed in as juan@example.ph',
          data: {'url': 'https://h/x?token=1', 'cookie': 'c', 'tin': '1'},
        ),
      ],
    );
    final crumbs = scrubSentryEvent(event)!.breadcrumbs!;
    expect(crumbs, hasLength(2));
    expect(crumbs[0].data!['from'], '/buyer-invoice/[redacted]');
    expect(crumbs[0].data!['to'], '/workspace?[redacted]');
    expect(crumbs[1].message, 'Signed in as [redacted]');
    expect(crumbs[1].data, {
      'url': 'https://h/x?[redacted]',
      'cookie': '[redacted]',
      'tin': '[redacted]',
    });
  });

  test('beforeBreadcrumb drops console breadcrumbs as they are recorded', () {
    expect(scrubBreadcrumb(Breadcrumb(category: 'console')), isNull);
    expect(scrubBreadcrumb(null), isNull);
  });
}
