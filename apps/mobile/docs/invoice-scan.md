# Scan a paper invoice (INV-12)

The new-invoice editor has a **Scan document** button under the header. It
opens a sheet where the user photographs or picks a source document, such
as a paper invoice, and sends it to the server's OCR. The sheet hands the
OCR result back to the editor. The sheet itself changes nothing in the
draft. Reviewing and applying the result is described in
[invoice-ocr-review.md](invoice-ocr-review.md) (INV-13).

The editor already requires `invoice.draft.write`, so the button is only
shown to users who can create invoice drafts.

## Sources

| Button | Source | Notes |
| --- | --- | --- |
| Take photo | `image_picker`, camera | Asks for camera access the first time. Scaled to 3000 px on the longest side, JPEG quality 90. |
| Choose photo | `image_picker`, photos | Same scaling. |
| Choose file | `file_picker`, `FileType.custom` | `jpg`, `jpeg`, `png`, `tif`, `tiff`, `pdf`, `heic`, `heif`. A file over 5 MB is refused before it is read, unless it is HEIC or HEIF. |

**Choose file** is always offered. A refused camera, a missing camera, an
unreadable photo or a failed upload never blocks it (AC4).

## Checks before upload (AC1)

`prepareOcrFile` in `lib/features/invoices/data/ocr_upload.dart`:

1. Detects HEIC or HEIF by the `ftyp` box brand and converts it to JPEG with
   `flutter_image_compress`. A photo that can't be converted is "unreadable".
2. Detects the type from the file signature, the same way the server's
   `validateOcrFile` does: JPEG `FF D8 FF`, PNG, TIFF `II*\0` or `MM\0*`, and
   PDF `%PDF-`. The name's extension is ignored, and the file name sent uses
   the real one.
3. Refuses anything over 5 MB (`5242880` bytes, `OCR_UPLOAD_MAX_FILE_BYTES`).
4. For a PDF, refuses one with more than one `/Type /Page`, or with
   `/Encrypt` or `/XFA`.

Each cause has its own message (`OcrFileProblem`, `OcrCaptureProblem`).

## Upload protocol (AC2)

`OcrUploadClient.scan` follows the protocol the web uses:

1. `POST /api/v1/ocr/uploads` with
   `{documentType: "invoices", filename, contentType, size, sha256}`. The
   answer is `{uploadId, chunkBytes, totalParts, expiresAt}`. A ticket whose
   `totalParts` doesn't match the size is not used.
2. `POST /api/v1/ocr/uploads/{id}/parts/{index}` with `{data: <base64>}` for
   each `chunkBytes` slice, 4 at a time. Progress is bytes sent / size.
3. `POST /api/v1/ocr/uploads/{id}/process` with `{}`, and a 120 s receive
   timeout. The server gives the OCR worker 90 s by default. The answer is
   the OCR result: fields with confidence, tables, `overallConfidence`,
   `hasHandwriting` and `warnings`.

OCR uploads are not registered writes. They have no `WriteOperation`, carry
no `Idempotency-Key`, and nothing is resent automatically. If a scan fails,
the user starts it again.

## Cancel and failure (AC3, AC4)

- **Cancel scan**, the back button or tapping outside the sheet during an
  upload cancels the requests in flight. The client then sends
  `DELETE /api/v1/ocr/uploads/{id}` on its own request, fire and forget.
- When a part fails, the other parts stop and the upload is released the
  same way. A failed process is released too.
- A failed release is ignored, because the server drops an upload after 5
  minutes. It allows 2 uploads per user and answers 429 when busy, which has
  its own message.

| Server answer | Message |
| --- | --- |
| 403 | The account can't scan invoices in this workspace. |
| 429 | Too many scans are running. |
| 413 | Larger than 5 MB. |
| 400, 409, 422 | The server's reason. |
| 404 | The upload expired. |
| Timeout, 504 | The scan took too long. |
| Offline | The server can't be reached. |
| Writes paused (WSP-4) | Changes are paused while access is checked. |
| Other | The scan could not be finished. |

## Workspace switch (RF-2)

- A switch while the sheet is open cancels the scan and closes the sheet.
- A result that arrives after a switch, or after the editor closed, is
  dropped.
- The editor drops a scan it kept once the workspace changes.

Known limit: the release after a switch carries the new workspace's
headers, so the server can't match it to the old upload owner. That upload
expires on its own after 5 minutes.

## Server side

An `invoices` scan needs an invoice entry page (`/accounting/sales-invoice`
or `/accounting/sales-invoice-official-receipt`) on `POST /ocr/uploads`,
`/parts/:index`, `/process` and `POST /ocr/source-document?type=invoices`. A
refusal is a 403 and is audited once (INV-12 AC5). Other document types are
unchanged.

## Permissions

- Android: `android.permission.CAMERA`,
  `uses-feature android.hardware.camera required="false"`, and an
  `IMAGE_CAPTURE` intent in `<queries>`.
- iOS: `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription`.
- `PrivacyInfo.xcprivacy` is unchanged. The scan is sent only to the
  company's own server, which keeps the bytes only while it processes them.

## Tests

- `test/ocr_upload_test.dart`: signatures, HEIC, the size limit, PDF pages,
  the protocol (hash, size, parts, concurrency, progress, process timeout),
  and cancel and failure releases.
- `test/invoice_scan_sheet_test.dart`: the sheet in the editor. Opening it
  sends nothing. It covers camera denied, unreadable photos, refused files,
  upload failure, Cancel, and the workspace switch. The draft is untouched
  in every case.
