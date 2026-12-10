// INV-2 device test seed. Run ONLY against a running sandbox (FND-2): its
// harness database (container qe-e2e-<8 hex>) and its local file storage
// (qe-sandbox-storage-*), never a configured database.
//
//   node apps/mobile/integration_test/support/documents_seed.mjs
//
// Applies register_seed.sql (INV-1), gives the INV1DEV draft 60 lines (a long
// draft preview), and saves invoice document versions the way the archive
// does: the PDF in the backend's own local storage envelope, the metadata in
// transaction_documents.
//   - invoice 0000770001 (electronic): two ready versions (issued, then the
//     QR copy), multi-page PDFs with known SHA-256
//   - invoice 0000770004 (paper): a pending version, next try tomorrow
//   - invoice 0000770003 (historical): a version whose preparation failed
//     (still pending in the archive, with retries and an error code)
//   - invoice 0000770005 (another branch): a ready version staff may not read
// Idempotent: fixed IDs and bytes; rows already there are left alone.
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, realpathSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "../../../..")
const require = createRequire(join(root, "apps/backend/package.json"))
const { LocalStorage } = require(join(root, "apps/backend/dist/modules/s3/local-storage.js"))

const container = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" })
	.split("\n")
	.find(name => /^qe-e2e-[0-9a-f]{8}$/.test(name))
if (!container) throw new Error("No running sandbox database container (qe-e2e-*)")
// The real path: local storage refuses symlinks (macOS /var -> /private/var).
const temp = realpathSync(tmpdir())
const storageRoot = readdirSync(temp)
	.filter(name => name.startsWith("qe-sandbox-storage-"))
	.map(name => join(temp, name))
	.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0]
if (!storageRoot) throw new Error("No sandbox storage directory (qe-sandbox-storage-*)")

const psql = (sql, input) =>
	execFileSync(
		"docker",
		[
			"exec",
			"-i",
			container,
			"psql",
			"-U",
			"postgres",
			"-d",
			"invoicing",
			"-v",
			"ON_ERROR_STOP=1",
			"-At",
			...(sql ? ["-c", sql] : []),
		],
		{ encoding: "utf8", input }
	).trim()

/** A small valid PDF with one text line per page. */
function pdf(title, pages) {
	const objects = []
	const add = body => objects.push(body) && objects.length
	const pageIds = []
	const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
	const parent = objects.length + pages * 2 + 1
	for (let page = 1; page <= pages; page++) {
		const text = `BT /F1 18 Tf 72 760 Td (${title} - page ${page} of ${pages}) Tj ET`
		const content = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
		pageIds.push(
			add(
				`<< /Type /Page /Parent ${parent} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`
			)
		)
	}
	add(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pages} >>`)
	const catalog = add(`<< /Type /Catalog /Pages ${parent} 0 R >>`)
	let out = "%PDF-1.4\n"
	const offsets = []
	objects.forEach((body, index) => {
		offsets.push(Buffer.byteLength(out))
		out += `${index + 1} 0 obj\n${body}\nendobj\n`
	})
	const xref = Buffer.byteLength(out)
	out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
	for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`
	out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
	return Buffer.from(out, "latin1")
}

psql(
	null,
	(await import("node:fs")).readFileSync(join(import.meta.dirname, "register_seed.sql"), "utf8")
)
const ids = Object.fromEntries(
	psql(
		"SELECT transaction_no || ':' || id || ':' || company_id FROM sales_invoice WHERE transaction_no LIKE 'T-INV1DEV-%'"
	)
		.split("\n")
		.map(line => {
			const [no, id, company] = line.split(":")
			return [no.replace("T-INV1DEV-", ""), { id: Number(id), company }]
		})
)

// A long draft: 60 lines, so its preview runs over several pages.
psql(`
	INSERT INTO sales_invoice_line (sales_invoice_id, line_no, description, quantity, unit_price, gross_amount, net_amount)
	SELECT ${ids.D.id}, n, 'INV2DEV line ' || lpad(n::text, 2, '0'), 1, 10.00, 10.00, 10.00
	FROM generate_series(1, 60) n
	WHERE NOT EXISTS (SELECT 1 FROM sales_invoice_line WHERE sales_invoice_id = ${ids.D.id})`)

const storage = new LocalStorage(storageRoot)
const versions = [
	{
		id: "6f1b6a8e-1d2c-4a5b-9c3d-000000000001",
		key: "E",
		event: "invoice_posted",
		status: "ready",
		pages: 3,
		at: "2026-11-15 10:05:00+08",
	},
	{
		id: "6f1b6a8e-1d2c-4a5b-9c3d-000000000002",
		key: "E",
		event: "invoice_qr_updated",
		status: "ready",
		pages: 3,
		at: "2026-11-16 09:00:00+08",
	},
	{
		id: "6f1b6a8e-1d2c-4a5b-9c3d-000000000003",
		key: "M",
		event: "invoice_posted",
		status: "pending",
		at: "2026-11-18 08:05:00+08",
	},
	{
		id: "6f1b6a8e-1d2c-4a5b-9c3d-000000000004",
		key: "H",
		event: "invoice_posted",
		status: "failed",
		at: "2025-01-10 08:00:00+08",
	},
	// Another branch's invoice: branch staff must be refused (AC4).
	{
		id: "6f1b6a8e-1d2c-4a5b-9c3d-000000000005",
		key: "O",
		event: "invoice_posted",
		status: "ready",
		pages: 1,
		at: "2026-11-16 12:05:00+08",
	},
]
const report = []
for (const version of versions) {
	const invoice = ids[version.key]
	const storageKey = `documents/${invoice.company}/${invoice.id}/invoice/${version.id}.pdf`
	let hash = null
	let size = null
	if (version.status === "ready") {
		const bytes = pdf(`INV2DEV ${version.event} ${version.id.slice(-4)}`, version.pages)
		hash = createHash("sha256").update(bytes).digest("hex")
		size = bytes.length
		await storage.put(bytes, storageKey, "application/pdf")
		report.push(`${version.id} ready sha256=${hash}`)
	} else report.push(`${version.id} ${version.status}`)
	const failed = version.status === "failed"
	psql(`
		INSERT INTO transaction_documents (id, company_id, invoice_id, kind, event, document_number, storage_key, snapshot,
		  status, attempts, last_error_code, pdf_sha256, byte_size, created_at, ready_at)
		VALUES ('${version.id}', '${invoice.company}', ${invoice.id}, 'invoice', '${version.event}',
		  (SELECT coalesce(invoice_no, receipt_no) FROM sales_invoice WHERE id = ${invoice.id}),
		  '${storageKey}', '{}'::jsonb, '${version.status === "ready" ? "ready" : "pending"}', ${failed ? 3 : 0},
		  ${failed ? "'RENDER_FAILED'" : "NULL"}, ${hash ? `'${hash}'` : "NULL"}, ${size ?? "NULL"},
		  '${version.at}', ${version.status === "ready" ? `'${version.at}'` : "NULL"})
		ON CONFLICT (id) DO NOTHING`)
}
// The sandbox's archive worker tries pending versions; these have no
// snapshot, so each try fails. Keep the "being prepared" one waiting its turn
// (next try tomorrow, no error yet), as a just-saved version is.
psql(`
	UPDATE transaction_documents SET attempts = 0, last_error_code = NULL, next_attempt_at = now() + interval '1 day'
	WHERE id = '6f1b6a8e-1d2c-4a5b-9c3d-000000000003'`)
console.log(`seeded ${container} (storage ${storageRoot.split("/").pop()})`)
for (const line of report) console.log(line)
