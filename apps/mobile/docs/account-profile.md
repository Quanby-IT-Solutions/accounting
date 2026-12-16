# Account: profile, photo and signature (ACC-6)

Setup › Account (`/more/account`) edits the signed-in user's own record (M03).
There is no user picker: every call uses the session user's ID.

## Calls

| Action             | Call                                                                      |
| ------------------ | ------------------------------------------------------------------------- |
| Load               | `GET /users/{id}`, `GET /users/{id}/esign`                                 |
| Save profile       | `PATCH /users/{id}` with only the changed fields                          |
| Save photo         | `POST /upload/single?folder=profile`, then `PATCH /users/{id}` `{image}`  |
| Save signature     | `POST /upload/single?folder=signatures`, then `POST /users/{id}/esign`    |
| Remove             | `{image: null}` or `{esign: null}`, after a confirmation                  |
| Preview saved file | `GET /upload/content?key=` (authorised bytes; nothing is cached on disk)  |

- **Fields:** `name`, `firstname`, `lastname`, `fullname`, `phoneNumber`,
  `address`, `nationality`, `birthdate`, `gender`. These are the server's
  self-service fields, so a save does not end the session. Email, role and
  branch are administrators' changes and are not offered.
- **Upload:** the validated multipart endpoint the web uses (one `file` part,
  JPEG, PNG or WebP, 5 MB). The stored value is the answered
  `/upload/file?key=…` URL. Other URLs are never fetched (P14); a `data:` image
  from an older signature is shown as is.
- **Writes** are in the [write register](write-operations.md). None is resent
  automatically. A lost answer keeps the key, so the next Save sends the same
  change; a file already uploaded is not uploaded again.

## Images

- Camera, photos, or a file. The file chooser needs no permission and is the
  way in when camera or photo access is refused. HEIC photos become JPEG.
- A picked image is previewed and sent only on Save; a failed save keeps it.
- A signature is cleaned as on the web (near-white paper becomes transparent,
  strokes black). Unlike the web, an image that is not mostly near-white (a
  photo of greyish paper) is kept as picked.
- Drawing a signature on screen is not built; the web has it.

## States

| Case                                           | Shown                                                                    |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| Read-only workspace                            | Fields read-only, no write control, the read-only reason (G08)           |
| No `account.profile.manage` (`/account` grant) | Fields read-only, no write control. More hides Account; a link opens it |
| Access being rechecked (WSP-4)                 | Controls off with the reason                                             |
| No answer                                      | Entries kept, "No answer from the server…". Not a sign-out (P01)         |
| 5xx                                            | Entries kept, "The server had a temporary problem…"                      |
| 400, 409, 413                                  | "Not saved: <server message>"                                            |
| 401                                            | The session handling signs out (FND-3)                                   |

**Server enforcement is not the same as the screen.** The backend treats a
user's own `PATCH /users/{id}`, `POST …/esign` and signature upload as account
changes: it does not refuse them for a read-only workspace or a missing
`/account` grant, and does not audit them as denials. Those controls are on the
device only until the backend changes.

## Sibling sections

The screen renders the `account` destination's `actions` below the signature.
ACC-7 (Security) and ACC-5 ("Delete my account") add a `GatedActionSpec` with a
`route:`; the screen itself does not change.

## Tests

`test/account_test.dart`: the changed-fields-only save, upload then
`setEsign` for the signed-in user, temporary failure and key reuse, read-only
and missing grant, the denied camera, file checks, the signature clean-up and
layout at 320 px with 200% text. Not run on a device or against a backend.

## Drawn signature (RON-318)

"Draw signature" opens a drawing pad (`widgets/signature_pad.dart`). The
drawing is a 900 px wide PNG of black strokes on a transparent ground, as the
web's canvas saves it, and is then saved like a chosen image.
