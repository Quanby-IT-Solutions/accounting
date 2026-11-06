// Synthetic-only integration harness. ARCHIVE_TEST_SOCKET must be a fresh private PG Unix socket.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"

import { adaptInvoiceTableSql } from "../../../packages/db/dist/invoice-schema.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..")
const require = createRequire(path.join(root, "apps/backend/package.json"))
const { Client } = require("pg"),
	ts = require("typescript"),
	{ PgDialect } = require("drizzle-orm/pg-core")
const socket = process.env.ARCHIVE_TEST_SOCKET
assert(
	socket?.startsWith("/private/tmp/qcas-document-archive-"),
	"Only private synthetic socket directories are accepted"
)
const client = new Client({
	host: socket,
	port: Number(process.env.ARCHIVE_TEST_PORT || 55488),
	user: "postgres",
	database: "postgres",
})
await client.connect()
const dialect = new PgDialect()
const db = {
	execute: async query => {
		const q = dialect.sqlToQuery(query)
		return client.query(q.sql, q.params)
	},
}
const modules = new Map()
function load(filename) {
	if (modules.has(filename)) return modules.get(filename)
	const module = { exports: {} }
	modules.set(filename, module.exports)
	const localRequire = name => {
		if (name === "@repo/db/client") return { createDBClient: () => db }
		if (name === "@repo/db/invoice-schema") return { adaptInvoiceTableSql }
		if (name === "../s3/s3.service") return { S3Service: class {} }
		if (name.endsWith("/qlegal-invoice-pdf"))
			return { renderInvoicePdf: async () => Buffer.from("%PDF-1.7 synthetic") }
		if (name.startsWith(".")) {
			let target = path.resolve(path.dirname(filename), name)
			if (!existsSync(target)) target += ".ts"
			return load(target)
		}
		return require(name)
	}
	const code = ts.transpileModule(readFileSync(filename, "utf8"), {
		compilerOptions: {
			target: ts.ScriptTarget.ES2022,
			module: ts.ModuleKind.CommonJS,
			experimentalDecorators: true,
			emitDecoratorMetadata: true,
			esModuleInterop: true,
		},
	}).outputText
	const wrapped = vm.runInThisContext(
		`(function(require,module,exports,__filename,__dirname){${code}\n})`,
		{ filename }
	)
	wrapped(localRequire, module, module.exports, filename, path.dirname(filename))
	modules.set(filename, module.exports)
	return module.exports
}
try {
	await client.query(`
 CREATE TABLE companies(id text PRIMARY KEY,legal_name text,trade_name text,business_address text,business_tax_regime text,tin text,invoice_number_digits integer);
 CREATE TABLE sales_invoice(id integer PRIMARY KEY,company_id text,branch_id integer,terminal_id integer,customer_id integer,invoice_no text,receipt_no text,transaction_no text,document_type text,status text,transaction_date timestamptz,net_amount numeric(16,2),gross_amount numeric(16,2),amount_paid numeric(16,2),balance_due numeric(16,2),sales_type text);
 CREATE TABLE sales_invoice_line(id integer PRIMARY KEY,sales_invoice_id integer,line_no integer,description text,quantity numeric,unit_price numeric,net_amount numeric,tax_config_id integer);
 CREATE TABLE sales_payments(id integer PRIMARY KEY,sales_invoice_id integer,status text,amount numeric(16,2),payment_method text,received_at timestamptz,ewallet_provider text,reference_no text);
 CREATE TABLE branches(id integer,company_id text);CREATE TABLE pos_terminals(id integer,branch_id integer);CREATE TABLE customers(id integer,company_id text);
 CREATE TABLE receipt_templates(company_id text,template_type text);CREATE TABLE system_provider_profile(id text);
 CREATE TABLE sales_discounts(sales_invoice_id integer);CREATE TABLE tax_configurations(id integer,tax_type text,company_id text);
 CREATE TABLE document_series(company_id text,document_type text,is_primary boolean,created_at timestamptz,start_no bigint,end_no bigint);
 INSERT INTO companies VALUES('company-1','Real Seller Inc','Real Seller','10 Main St','non_vat','123',6);
 INSERT INTO sales_invoice VALUES(1,'company-1',NULL,NULL,NULL,'000001','000001','TXN-1','sales_invoice','posted',now(),1000,1000,300,700,'credit');
 INSERT INTO sales_invoice_line VALUES(1,1,1,'Service',1,1000,1000,NULL);
 INSERT INTO sales_payments VALUES(7,1,'posted',300,'cash',now(),'{"amountTendered":"500.00","tenderType":"cash"}','PAYREF');
 `)
	const migration = adaptInvoiceTableSql(
		readFileSync(
			path.join(root, "packages/db/src/migrations/20261103130000_transaction_document_archive.sql"),
			"utf8"
		)
	)
	await client.query(migration)
	await client.query(migration)
	const { inspectDocumentArchiveSchema } = load(
		path.join(root, "apps/backend/src/modules/document-archive/schema-command.ts")
	)
	assert.equal((await inspectDocumentArchiveSchema(client)).status, "compatible")
	await client.query(
		"ALTER TABLE transaction_documents DISABLE TRIGGER transaction_documents_immutable"
	)
	assert.equal((await inspectDocumentArchiveSchema(client)).status, "incompatible")
	await client.query(
		"ALTER TABLE transaction_documents ENABLE TRIGGER transaction_documents_immutable"
	)

	const { DocumentArchiveService } = load(
		path.join(root, "apps/backend/src/modules/document-archive/document-archive.service.ts")
	)
	const bytes = Buffer.from("%PDF-1.7 synthetic immutable payment receipt"),
		hash = createHash("sha256").update(bytes).digest("hex")
	const service = new DocumentArchiveService({
		getFile: async () => bytes,
		uploadBuffer: async () => {},
	})
	await client.query("BEGIN")
	await service.captureInvoice(db, 1, "draft_created")
	await service.capturePayment(db, 7, "payment_recorded")
	await client.query("ROLLBACK")
	assert.equal(
		(await client.query("SELECT count(*)::integer count FROM transaction_documents")).rows[0].count,
		0
	)
	await client.query("BEGIN")
	const invoiceId = await service.captureInvoice(db, 1, "invoice_posted")
	const paymentId = await service.capturePayment(db, 7, "payment_recorded")
	await client.query("COMMIT")
	assert.notEqual(invoiceId, paymentId)
	await assert.rejects(
		client.query("UPDATE transaction_documents SET pdf_bytes=$1 WHERE id=$2", [bytes, invoiceId])
	)
	assert.equal(await service.capturePayment(db, 7, "payment_recorded"), paymentId)
	const snapshot = (
		await client.query("SELECT snapshot FROM transaction_documents WHERE id=$1", [paymentId])
	).rows[0].snapshot
	assert.equal(snapshot.payment.balanceBefore, "1000.00")
	assert.equal(snapshot.payment.balanceAfter, "700.00")
	assert.equal(snapshot.receipt.netAmount, 300)
	assert.equal(snapshot.receipt.paymentDetails.change, 200)
	const repo = service.repository(),
		first = await repo.claim("company-1", paymentId)
	assert(first)
	assert.equal(await repo.claim("company-1", paymentId), null)
	await client.query(
		"UPDATE transaction_documents SET lease_until=now()-interval '1 second' WHERE id=$1",
		[paymentId]
	)
	const successor = await repo.claim("company-1", paymentId)
	assert(successor)
	assert.equal(await repo.checkpoint(first, bytes, hash), false)
	assert.equal(await repo.checkpoint(successor, bytes, hash), true)
	await repo.fail(successor)
	await client.query(
		"UPDATE transaction_documents SET next_attempt_at=now()-interval '1 second' WHERE id=$1",
		[paymentId]
	)
	const retry = await repo.claim("company-1", paymentId)
	assert.equal(retry.pdfBytes.toString(), bytes.toString())
	assert.equal(retry.pdfSha256, hash)
	assert.equal(await repo.complete(retry), true)
	assert.equal(
		(await client.query("SELECT pdf_bytes FROM transaction_documents WHERE id=$1", [paymentId]))
			.rows[0].pdf_bytes,
		null
	)
	for (const query of [
		"UPDATE transaction_documents SET snapshot='{}'::jsonb WHERE id=$1",
		"UPDATE transaction_documents SET status='pending' WHERE id=$1",
		"DELETE FROM transaction_documents WHERE id=$1",
	])
		await assert.rejects(client.query(query, [paymentId]))
	assert.equal(
		(await service.getContent("company-1", paymentId)).bytes.toString(),
		bytes.toString()
	)
	await assert.rejects(service.getContent("other-company", paymentId))
	const listed = await service.list("company-1", { paymentId: 7 })
	assert.equal(listed.length, 1)
	assert.equal(listed[0].status, "ready")
	assert(!("snapshot" in listed[0]))
	console.log(
		"PASS: actual capture/rollback, payment dedupe, partial balance, expired lease fencing, exact-PDF retry, ready immutability and company-scoped download."
	)
} finally {
	await client.end()
}
