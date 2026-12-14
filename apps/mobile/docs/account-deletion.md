# Request account deletion (ACC-5)

"Delete my account" asks the server to close the login. Nothing is erased on
the server: BIR rules require the issuer to keep its invoice records (PRD D2).

The endpoint is built (ACC-5B): the server suspends the login, ends every
session, clears the optional profile data (phone, address, nationality,
birthdate, gender, photo, signature) and keeps the name, email and every
invoice record. An older server without it answers 404, and the app says the
feature is not available and removes nothing.

A company administrator can close their account only when another active
administrator remains, or when they are the company's only active user (409
otherwise, "Make another user an administrator before closing your
account."). The company's other administrators get an email.

## Where

Account destination → **Delete my account** (`account.profile.manage`, grant
`/account`) → `/more/account/delete`
(`lib/features/account_deletion/`). The screen gates itself.

## Flow

1. The screen explains what happens, what is kept and why.
2. The user types their own email (exactly) and their current password.
3. A last dialog confirms. It first counts this user's unconfirmed work on the
   phone (`operation_record` rows `pending` or `unknown`) and warns with the
   count (PRD D3). Offline drafts (OFF-2) don't exist yet.
4. One `POST /account-deletion-requests` with `{email, password}`. No
   `Idempotency-Key`, never resent.
5. Accepted (200 or 201 with `{"status": "requested"}`): the phone is emptied
   like a sign-out (cached data and drafts, cookie jar, secure storage), with
   no server sign-out call, and the sign-in screen says the request was
   received.

## Failures

Nothing on the phone is removed for any of these.

| Answer | The app says |
| --- | --- |
| 400, 403, 409 and other 4xx (wrong password, no permission, last administrator) | the server's message; the user stays signed in |
| 401 | the session ended (the app goes to sign-in) |
| 404 | not available on this server |
| 429 | wait, then try again |
| Not sent (connection timeout, writes paused) | not sent |
| 5xx, lost answer, or an unexpected 2xx body | not confirmed; check before trying again |
