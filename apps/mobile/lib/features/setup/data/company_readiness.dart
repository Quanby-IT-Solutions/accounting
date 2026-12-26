/// RON-318: the web's Company Profile "details need attention" list
/// (`getCompanyProfileReadinessIssues` and the contract's
/// `getCompanyReadinessIssues`). Operational completeness only; it blocks
/// nothing and certifies nothing.
library;

import 'package:mobile/core/format/business_date.dart';
import 'package:mobile/features/setup/data/registered_tax.dart';

final _placeholder = RegExp(
  r'\b(sample|placeholder)\b|do[- ]not[- ]file|not[- ]valid|^tmp-',
  caseSensitive: false,
);

bool isCompanyProfilePlaceholder(String value) =>
    _placeholder.hasMatch(value.trim());
final _tin = RegExp(r'^\d{3}-\d{3}-\d{3}-\d{5}$');
final _fiveDigits = RegExp(r'^\d{5}$');
final _email = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

const _required = [
  ('tin', 'TIN'),
  ('businessAddress', 'registered business address'),
  ('zipCode', 'ZIP code'),
  ('rdoCode', 'RDO code'),
  ('registeredEmail', 'registered email address'),
  ('registeredPhone', 'registered phone number'),
];

/// Each field's issue, keyed by the server's field key, in the web's order.
/// [fields] are the form's values (the VAT status and issuing scope as their
/// choice values), [tin] the full TIN a save would send, and [status] the
/// saved company status (empty for a company not saved yet).
Map<String, String> companyReadinessIssues({
  required Map<String, String> fields,
  required String tin,
  required String status,
  required List<RegisteredTax> taxes,
}) {
  String v(String key) => (fields[key] ?? '').trim();
  final issues = <String, String>{};
  final state = status.trim().toLowerCase().replaceAll(RegExp(r'\s+'), '_');
  if (state.isNotEmpty && state != 'active') {
    issues['status'] = state == 'draft'
        ? 'Save the completed company profile to activate it before live '
              'invoicing.'
        : 'This company profile is not Active. Ask your administrator to '
              'review its status before live invoicing.';
  }
  final regime = v('businessTaxRegime');
  if (regime != 'vat' && regime != 'non_vat') {
    issues['businessTaxRegime'] =
        'Select VAT registered or Non-VAT for Business Tax Registration.';
  }
  for (final (key, label) in _required) {
    final value = key == 'tin' ? tin.trim() : v(key);
    if (value.isEmpty) {
      issues[key] = 'Enter your company’s $label.';
    } else if (isCompanyProfilePlaceholder(value)) {
      issues[key] =
          'Replace the placeholder $label with your company’s actual '
          'details.';
    } else if (key == 'zipCode' && RegExp(r'^0+$').hasMatch(value)) {
      issues[key] =
          'Enter your company’s actual ZIP code; it cannot be all zeros.';
    }
  }
  for (final (key, label) in const [
    ('birCertificateOfRegistrationNo', 'COR reference'),
    ('ptuAccreditationNo', 'PTU number'),
  ]) {
    if (isCompanyProfilePlaceholder(v(key))) {
      issues[key] =
          'Clear the placeholder $label, or replace it with the actual '
          'reference if available.';
    }
  }
  if (tin.trim().isNotEmpty && !_tin.hasMatch(tin.trim())) {
    issues['tin'] =
        'Enter a TIN in the format 000-000-000-00000, including the '
        'five-digit branch suffix.';
  }
  if (v('branchCode').isNotEmpty && !_fiveDigits.hasMatch(v('branchCode'))) {
    issues['branchCode'] = 'Branch Code must contain exactly five digits.';
  }
  bool badDate(String value) =>
      value.isNotEmpty && BusinessDate.tryParse(value) == null;
  if (badDate(v('tinIssuanceDate'))) {
    issues['tinIssuanceDate'] = 'Enter a valid TIN Issuance Date.';
  }
  if (badDate(v('businessRegistrationDate'))) {
    issues['businessRegistrationDate'] =
        'Enter a valid Business Registration Date, or leave this optional '
        'reference empty.';
  }
  if (v('registeredEmail').isNotEmpty &&
      !_email.hasMatch(v('registeredEmail'))) {
    issues['registeredEmail'] = 'Enter a valid Registered Email address.';
  }
  if (v('taxRelief') == 'yes' && v('taxReliefDetails').isEmpty) {
    issues['taxReliefDetails'] =
        'Enter the details or legal basis for the tax relief you selected.';
  }
  if (v('issuingScope').isEmpty) {
    issues['issuingScope'] =
        'Choose Goods, Service, or Goods and Services for Issuing Scope.';
  }
  for (final (index, row) in taxes.indexed) {
    if (badDate(row['filingStartDate'].trim())) {
      issues['registeredTaxTypes'] =
          'Enter a valid Filing Start Date for registered tax entry '
          '${index + 1}.';
      break;
    }
  }
  return issues;
}
