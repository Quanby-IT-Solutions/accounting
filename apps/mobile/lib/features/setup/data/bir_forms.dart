/// RON-318: the BIR forms a registered tax can name, ported from the web's
/// `bir-form-catalog.ts` and the contract's `birDeadlineRule`.
/// `test/ron318_setup_polish_test.dart` checks them against those files.
library;

class BirForm {
  const BirForm(this.formNo, this.shortTitle, this.frequency, this.dueDate);

  final String formNo;
  final String shortTitle;
  final String frequency;

  /// The base filing deadline rule, filled into "Filing due date".
  final String dueDate;
}

const _quarterEnd = '25 days after the taxable quarter ends.';
const _april =
    'April 15 following the calendar year; verify the applicable form version '
    'and extensions.';
const _fourthMonth =
    '15th day of the fourth month after the taxable year ends.';
const _monthly0619 =
    'First two months of each calendar quarter only. Non-eFPS: 10th day of '
    'the following month. eFPS requires its applicable filing schedule.';
const _quarterlyWithholding =
    'Last day of the month following the calendar quarter.';
const _january = 'January 31 following the calendar year.';

/// The catalog under the web's category titles, in the web's order.
const birFormGroups = <(String, List<BirForm>)>[
  (
    'Withholding Tax on Compensation',
    [
      BirForm(
        '1601-C',
        'Monthly Remittance Return',
        'Monthly',
        'Non-eFPS: 10th day of the following month; December: January 15. '
            'eFPS requires its applicable filing schedule.',
      ),
      BirForm('1604-C', 'Annual Information Return', 'Annual', _january),
    ],
  ),
  (
    'Expanded Withholding Tax (EWT)',
    [
      BirForm('0619-E', 'Monthly Remittance Form', 'Monthly', _monthly0619),
      BirForm(
        '1601-EQ',
        'Quarterly Remittance Return',
        'Quarterly',
        _quarterlyWithholding,
      ),
      BirForm(
        '1604-E',
        'Annual Information Return',
        'Annual',
        'March 1 following the calendar year.',
      ),
    ],
  ),
  (
    'Final Withholding Tax (FWT)',
    [
      BirForm('0619-F', 'Monthly Remittance Form', 'Monthly', _monthly0619),
      BirForm(
        '1601-FQ',
        'Quarterly Remittance Return',
        'Quarterly',
        _quarterlyWithholding,
      ),
      BirForm('1604-F', 'Annual Information Return', 'Annual', _january),
    ],
  ),
  (
    'Value-Added Tax (VAT)',
    [
      BirForm(
        '2550Q',
        'Quarterly Value-Added Tax Return',
        'Quarterly',
        _quarterEnd,
      ),
    ],
  ),
  (
    'Percentage Tax (Non-VAT)',
    [
      BirForm(
        '2551Q',
        'Quarterly Percentage Tax Return',
        'Quarterly',
        _quarterEnd,
      ),
    ],
  ),
  (
    'Income Tax Returns',
    [
      BirForm('1700', 'Annual Income Tax Return', 'Annual', _april),
      BirForm('1701', 'Annual Income Tax Return', 'Annual', _april),
      BirForm('1701-MS', 'Annual Income Tax Return', 'Annual', _april),
      BirForm('1701A', 'Annual Income Tax Return', 'Annual', _april),
      BirForm(
        '1701Q',
        'Quarterly Income Tax Return',
        'Quarterly',
        'First three calendar quarters: May 15, August 15, and November 15.',
      ),
      BirForm(
        '1702Q',
        'Quarterly Income Tax Return',
        'Quarterly',
        '60 days after each of the first three taxable quarters ends.',
      ),
      BirForm('1702-EX', 'Annual Income Tax Return', 'Annual', _fourthMonth),
      BirForm('1702-RT', 'Annual Income Tax Return', 'Annual', _fourthMonth),
      BirForm(
        '1702-MX',
        'Annual Mixed Income Tax Return',
        'Annual',
        _fourthMonth,
      ),
    ],
  ),
  (
    'Documentary Stamp Tax',
    [
      BirForm(
        '2000-DST',
        'Monthly Documentary Stamp Tax Return',
        'Monthly',
        'Monthly declaration: within five days after month-end. '
            'Transaction-specific DST events require review.',
      ),
    ],
  ),
  (
    'Payment Forms',
    [
      BirForm(
        '0605',
        'Payment Form',
        'As needed',
        'No fixed recurring deadline. Use the verified payment obligation or '
            'assessment.',
      ),
    ],
  ),
];

/// A complete known form code only (`findBirForm`); spaces, dashes and case
/// are ignored.
BirForm? findBirForm(String value) {
  String key(String v) => v.toUpperCase().replaceAll(RegExp(r'[\s-]'), '');
  final wanted = key(value);
  for (final (_, forms) in birFormGroups) {
    for (final form in forms) {
      if (key(form.formNo) == wanted) return form;
    }
  }
  return null;
}
