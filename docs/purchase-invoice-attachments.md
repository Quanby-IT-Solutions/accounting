# Purchase invoice originals

Creating a purchase invoice from the page uploads the selected supplier document
before saving its accounting record. The record stores the protected file key,
URL, original name, actual size and MIME type. Before linking an uploaded original,
the backend verifies its company/purpose, reads the saved bytes and checks their
size and content type. Existing API/import paths without an uploaded file remain
supported; attachment metadata cannot be submitted without a file key.

Original uploads accept PDF, JPEG, PNG, WebP or classic TIFF up to 5 MiB. TIFF
scans keep their original bytes and can be downloaded for viewing; they are not
converted or embedded as an unsupported browser image. Branding and signature
uploads continue to accept only their supported image types.

An acknowledged upload is reused if the accounting record save must be retried.
The page keeps its form and explains that the file is retained when the record
outcome is not confirmed. Check the invoice list before retrying an uncertain
save; the server also rejects duplicate supplier/invoice references. The page
never deletes an original after a failed or uncertain save.

Supplier originals cannot be deleted through the application's general file
endpoint, including before their record is linked. This avoids deletion racing
with a record save. Unlinked uploads are retained; no automatic garbage collection
is introduced. Backups and any approved storage retention/purge process remain
separate operations.

Cloud/local/mirror placement follows the configured storage facade. A successful
hybrid upload acknowledges at least one stored copy and retries its other copy.
Database authorization and record saves still require the configured database
writer; file mirroring does not independently provide offline database writes.
