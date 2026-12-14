/// The shared new-password policy, mirrored from
/// `packages/contracts/src/password-policy.ts` (ACC-2).
///
/// Change the TypeScript policy first, then mirror it here;
/// `test/password_policy_test.dart` reads the TypeScript source and fails
/// when the two differ. The server still decides: it also checks breaches
/// and history, which the app cannot.
library;

const minPasswordLength = 12;
const maxPasswordLength = 128;

/// Stems of common passwords, compared after normalising (lower case, `@`→a,
/// `$`→s, letters and digits only, leading and trailing digits removed).
const commonPasswordStems = {
  'admin',
  'administrator',
  'changeme',
  'dragon',
  'football',
  'iloveyou',
  'letmein',
  'login',
  'master',
  'monkey',
  'passw0rd',
  'password',
  'passwordpassword',
  'princess',
  'qwerty',
  'qwertyuiop',
  'secret',
  'sunshine',
  'trustnoone',
  'welcome',
  'welcomehome',
};

bool isCommonPassword(String password) {
  final normalized = password
      .toLowerCase()
      .replaceAll('@', 'a')
      .replaceAll(r'$', 's')
      .replaceAll(RegExp('[^a-z0-9]'), '')
      .replaceAll(RegExp(r'^\d+|\d+$'), '');
  return commonPasswordStems.contains(normalized);
}

/// One rule of the policy and whether [PasswordCheck.met] by a password.
class PasswordCheck {
  const PasswordCheck(this.label, {required this.met});

  final String label;
  final bool met;
}

/// The policy's rules for [password], in the order the server lists them.
/// The labels are the server's own messages (`getPasswordPolicyErrors`).
List<PasswordCheck> passwordChecks(String password) => [
  PasswordCheck(
    'Password must be at least $minPasswordLength characters long',
    met: password.length >= minPasswordLength,
  ),
  PasswordCheck(
    'Password must be at most $maxPasswordLength characters long',
    met: password.length <= maxPasswordLength,
  ),
  PasswordCheck(
    'Password must contain an uppercase letter',
    met: RegExp('[A-Z]').hasMatch(password),
  ),
  PasswordCheck(
    'Password must contain a lowercase letter',
    met: RegExp('[a-z]').hasMatch(password),
  ),
  PasswordCheck(
    'Password must contain a number',
    met: RegExp('[0-9]').hasMatch(password),
  ),
  PasswordCheck(
    'Password must contain a special character',
    met: RegExp(r'[^\p{L}\p{N}\s]', unicode: true).hasMatch(password),
  ),
  PasswordCheck(
    'Choose a password that is not common or easily guessed',
    met: !isCommonPassword(password),
  ),
];

bool isPasswordValid(String password) =>
    passwordChecks(password).every((check) => check.met);
