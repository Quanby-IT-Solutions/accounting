// Release 2 QA (F3): a bad TIN suffix is shown on the suffix field.
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/setup/data/company_profile.dart';

void main() {
  const tinRefusal = CompanyProfileRefused(
    'TIN must be in the format 000-000-000-00000.',
    field: 'tin',
  );

  test('a short or long TIN suffix moves the error to the suffix field', () {
    for (final tin in [
      '123-456-789-123',
      '123-456-789-1234',
      '123-456-789-123456',
    ]) {
      final (field, message) = companyRefusalTarget(tinRefusal, tin: tin);
      expect(field, 'branchCode', reason: tin);
      expect(message, tinSuffixRefusal);
    }
  });

  test('a TIN that is wrong elsewhere stays on the TIN field', () {
    for (final tin in ['12-456-789-00000', '123-456-78-00000', 'abc', '']) {
      final (field, message) = companyRefusalTarget(tinRefusal, tin: tin);
      expect(field, 'tin', reason: tin);
      expect(message, tinRefusal.message);
    }
  });

  test('other refusals are left as the server sent them', () {
    const other = CompanyProfileRefused(
      'Branch Code must contain exactly five digits.',
      field: 'branchCode',
    );
    final (field, message) = companyRefusalTarget(
      other,
      tin: '123-456-789-123',
    );
    expect(field, 'branchCode');
    expect(message, other.message);
  });
}
