// SET-9: a refused save shows the app's words, never the server's.
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/staff_users.dart';

String? _shown(int status, Object? body) {
  final options = RequestOptions(path: '/users');
  return staffUserRefusalOf(
    DioException(
      requestOptions: options,
      response: Response(
        requestOptions: options,
        statusCode: status,
        data: body,
      ),
    ),
  )?.message;
}

void main() {
  test('an unknown message is not shown', () {
    for (final status in [400, 409]) {
      for (final body in [
        {'message': 'secret echo of Ada at https://internal.example'},
        {
          'error': {'message': 'relation "users" violates constraint'},
        },
        'raw text',
      ]) {
        final shown = _shown(status, body)!;
        expect(shown, isNot(contains('secret')));
        expect(shown, isNot(contains('constraint')));
        expect(shown, endsWith('try again.'));
      }
    }
  });

  test('known refusals map to fixed words', () {
    expect(
      _shown(409, {'message': 'User with this email already exists'}),
      'User with this email already exists',
    );
    expect(
      _shown(400, {'message': 'Password cannot match any of your last 5'}),
      startsWith('The temporary password was not accepted.'),
    );
    expect(
      _shown(400, {'message': 'Select an active branch in this company.'}),
      'Choose an active branch of this company.',
    );
  });

  test('other statuses are not refusals', () {
    expect(_shown(403, {'message': 'x'}), isNull);
    expect(_shown(500, {'message': 'x'}), isNull);
  });
}
