/// The body and answer of `POST /account-deletion-requests` (ACC-5).
///
/// The endpoint is built by the backend part of the ticket. Its wire shape is
/// kept in this one file: if the server differs, change it here.
class AccountDeletionRequest {
  const AccountDeletionRequest({required this.email, required this.password});

  /// The signed-in user's own email, as they typed it.
  final String email;

  /// The current password. Never stored, logged or kept after the request.
  final String password;

  Map<String, Object?> toJson() => {'email': email, 'password': password};

  /// Whether [status] and [body] say the request was accepted. Anything else
  /// (a captive portal's 200 page, another shape) must not purge the phone.
  static bool accepted(int? status, Object? body) =>
      (status == 200 || status == 201) &&
      body is Map &&
      body['status'] == 'requested';
}
