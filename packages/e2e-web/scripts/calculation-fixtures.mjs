#!/usr/bin/env node
/**
 * FND-5. Server-produced calculation golden fixtures for both clients.
 *
 *   pnpm --filter @repo/backend fixtures:calculation   # writes packages/contracts/fixtures/calculation/
 *   pnpm --filter @repo/backend fixtures:documents     # writes packages/contracts/fixtures/documents/ (PDF samples)
 *
 * Starts the E2E-2 harness (a throwaway Postgres container, pushed and
 * demo-seeded; no database URL is read from .env or the shell, so a
 * configured database is unreachable), builds and starts the real backend on
 * it, and runs every guide §6 case (calculation-cases.mjs) through the real
 * API as the synthetic North (VAT) and South (Non-VAT) administrators. What
 * the server answers is the expected value. Dates, IDs, document numbers and
 * timestamps are left out, so two runs write identical files; CI regenerates
 * and fails on any difference (calculation-fixtures-approval.mjs).
 */
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { signIn, startBackend } from "./calculation-backend.mjs"
import { CASES, CATEGORIES } from "./calculation-cases.mjs"
import { REPO_ROOT, startStack } from "./stack.mjs"

export const CALCULATION_DIR = path.join(REPO_ROOT, "packages/contracts/fixtures/calculation")
export const DOCUMENTS_DIR = path.join(REPO_ROOT, "packages/contracts/fixtures/documents")
const SELLERS = {
	vat: {
		email: "admin@north.demo.quanby.example",
		companyId: "b6fe9000-253a-4a80-9fa6-000000000002",
	},
	non_vat: {
		email: "admin@south.demo.quanby.example",
		companyId: "b6fe9000-253a-4a80-9fa6-000000000003",
	},
}
const INVOICES = "/sales-invoice-official-receipt/invoices"
const log = message => console.log(`[fixtures] ${message}`)

// ---- display (the web's formatInvoiceReportMoney, en-PH peso) -------------

const MONEY = /^-?\d+\.\d{2}$/
/** Keys whose decimal strings are not money: quantities and rates. */
const NOT_MONEY = /(^quantity|Quantity$|Rate$|^rate$)/

/** The web's display of a money string: Intl en-PH PHP on the integer, the fraction kept as sent. */
export function displayMoney(value) {
	const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
	if (!match) throw new Error(`not a money string: ${value}`)
	const negativeZero = match[1] === "-" && BigInt(match[2]) === 0n
	const integer = negativeZero ? -1n : BigInt(`${match[1]}${match[2]}`)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	})
		.formatToParts(integer)
		.map(part =>
			part.type === "fraction"
				? (match[3] ?? "").padEnd(2, "0")
				: part.type === "integer" && negativeZero
					? "0"
					: part.value
		)
		.join("")
}

/** Every money string in `expected`, by its path ("invoice.netAmount", "lines[0].vatAmount"). */
export function moneyPaths(value, prefix = "") {
	const out = []
	if (Array.isArray(value))
		value.forEach((item, index) => out.push(...moneyPaths(item, `${prefix}[${index}]`)))
	else if (value && typeof value === "object")
		for (const [key, item] of Object.entries(value)) {
			const at = prefix ? `${prefix}.${key}` : key
			if (typeof item === "string" && MONEY.test(item) && !NOT_MONEY.test(key)) out.push([at, item])
			else out.push(...moneyPaths(item, at))
		}
	return out
}

// ---- what is kept from a server answer ------------------------------------

const pick = (source, keys) =>
	Object.fromEntries(keys.filter(key => source?.[key] !== undefined).map(key => [key, source[key]]))
const INVOICE_KEYS = [
	"status",
	"paymentStatus",
	"salesType",
	"sellerVatRegistrationType",
	"grossAmount",
	"discountAmount",
	"vatableAmount",
	"vatExemptAmount",
	"zeroRatedAmount",
	"outputVatAmount",
	"netAmount",
	"scPwdDiscount",
	"withholdingTax",
	"additionalVat",
	"totalAmountDue",
	"amountPaid",
	"balanceDue",
]
const LINE_KEYS = [
	"lineNo",
	"taxType",
	"vatInclusive",
	"quantity",
	"unitPrice",
	"discountAmount",
	"vatAmount",
	"netAmount",
	"grossAmount",
]
const BREAKDOWN_KEYS = [
	"lineNo",
	"policyCode",
	"policyVersion",
	"beneficiaryType",
	"discountSource",
	"discountBasis",
	"vatTreatment",
	"statutoryDiscountRate",
	"vatExemptionRate",
	"eligibleGrossAmount",
	"lessVat",
	"amountNetOfVat",
	"discountBase",
	"discountAmount",
	"vatExemptionAmount",
	"outputVat",
	"netAmount",
	"vatExemptSales",
]
const MEMO_KEYS = [
	"memoKind",
	"quantitySold",
	"quantityReturned",
	"returnAmount",
	"outputVatAmount",
	"originalNetAmount",
	"returnableAmount",
	"approvalStatus",
	"postingStatus",
]
const REFUND_KEYS = [
	"refundMethod",
	"refundAmount",
	"outputVatAmount",
	"tenderReversalAmount",
	"originalNetAmount",
	"refundableBalance",
	"approvalStatus",
	"postingStatus",
]

function invoiceFacts(invoice, preview) {
	const facts = {
		invoice: pick(invoice, INVOICE_KEYS),
		lines: invoice.lineItems.map(item => pick(item, LINE_KEYS)),
	}
	if (invoice.statutoryDiscountBreakdown?.length)
		facts.statutoryDiscountBreakdown = invoice.statutoryDiscountBreakdown.map(row =>
			pick(row, BREAKDOWN_KEYS)
		)
	// The document summary the PDF and the detail screens show (preview is a
	// read of the saved columns; it splits Non-VAT SSPT from exempt sales).
	if (preview?.summary) facts.summary = sortKeys(preview.summary)
	return facts
}

function sortKeys(value) {
	if (Array.isArray(value)) return value.map(sortKeys)
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.keys(value)
				.sort()
				.map(key => [key, sortKeys(value[key])])
		)
	return value
}

/** The server's refusal: status and message (an oRPC body or a Nest error body). */
function refusal(response) {
	const body = response.data ?? {}
	return { status: response.status, message: body.message ?? body.error?.message ?? null }
}

// ---- running the cases ----------------------------------------------------

function psql(stack, query) {
	return execFileSync(
		"docker",
		[
			"exec",
			stack.container,
			"psql",
			"-U",
			"postgres",
			"-d",
			"invoicing",
			"-At",
			"-F",
			"\t",
			"-c",
			query,
		],
		{
			encoding: "utf8",
		}
	)
		.trim()
		.split("\n")
		.filter(Boolean)
		.map(row => row.split("\t"))
}

async function prepareSeller(stack, backend, key) {
	const seller = SELLERS[key]
	const client = await signIn(backend, stack.credentialsFile, seller.email)
	if (client.companyId !== seller.companyId)
		throw new Error(`${seller.email} is not in its seeded company`)
	// Read-only lookups in the throwaway harness database: the seeded tax
	// treatments and sample customer (there is no tax-configuration endpoint).
	const taxes = Object.fromEntries(
		psql(
			stack,
			`SELECT code, id FROM tax_configurations WHERE company_id = '${seller.companyId}'`
		).map(([code, id]) => [code, Number(id)])
	)
	const [[customerId]] = psql(
		stack,
		`SELECT id FROM customers WHERE company_id = '${seller.companyId}' AND customer_no = 'DEMO-CUSTOMER'`
	)
	return { ...client, taxes, customerId: Number(customerId), products: {} }
}

/** A catalog item with a reviewed statutory classification, created through the product API. */
async function classifiedProduct(seller, categoryCode) {
	if (seller.products[categoryCode]) return seller.products[categoryCode]
	const created = await seller.call("POST", "/workspace-data/products-services", {
		name: `Synthetic ${categoryCode} item`,
		type: "service",
		status: "Active",
		unitPrice: "0.00",
		cost: "0",
		salesAccount: "4010",
		statutoryDiscountClassification: {
			categoryCodes: [categoryCode],
			evidence: "Synthetic fixture: reviewed coverage",
		},
	})
	if (created.status !== 200 || !created.data?.id)
		throw new Error(`product create failed: ${JSON.stringify(created.data)}`)
	seller.products[categoryCode] = created.data.id
	return created.data.id
}

async function invoiceRequest(seller, spec) {
	const header = Object.fromEntries(
		Object.entries(spec.header ?? {}).filter(([, value]) => value !== undefined)
	)
	const lineItems = []
	for (const item of spec.lines) {
		const { tax, product, ...rest } = item
		const lineItem = { ...rest }
		if (tax) {
			if (!seller.taxes[tax]) throw new Error(`unknown tax code ${tax}`)
			lineItem.taxConfigId = seller.taxes[tax]
		}
		if (product) lineItem.productServiceId = await classifiedProduct(seller, product)
		lineItems.push(lineItem)
	}
	return {
		companyId: seller.companyId,
		customerId: seller.customerId,
		// The server sets the Philippine issuance day; this is only the preview date.
		transactionDate: new Date().toISOString().slice(0, 10),
		...header,
		lineItems,
	}
}

async function createInvoice(seller, spec) {
	return seller.call("POST", INVOICES, await invoiceRequest(seller, spec))
}

async function readInvoice(seller, id) {
	const invoice = await seller.call("GET", `${INVOICES}/${id}`)
	const preview = await seller.call("GET", `${INVOICES}/${id}/preview`)
	if (invoice.status !== 200) throw new Error(`invoice ${id} unreadable: ${invoice.status}`)
	return invoiceFacts(invoice.data, preview.status === 200 ? preview.data : null)
}

async function postedCredit(seller, invoiceId, lineId, credit) {
	const requested = await seller.call("POST", "/invoice-credits", {
		requestId: randomUUID(),
		salesInvoiceId: invoiceId,
		salesInvoiceLineId: lineId,
		returnReason: "Synthetic fixture credit",
		itemCondition: "good",
		...credit,
	})
	if (requested.status >= 300) return { refused: requested }
	const approved = await seller.call("POST", `/invoice-credits/${requested.data.id}/approve`, {
		id: requested.data.id,
	})
	if (approved.status >= 300)
		throw new Error(`credit approve failed: ${JSON.stringify(approved.data)}`)
	const posted = await seller.call("POST", `/invoice-credits/${requested.data.id}/post`, {
		id: requested.data.id,
	})
	if (posted.status >= 300) throw new Error(`credit post failed: ${JSON.stringify(posted.data)}`)
	return { memo: posted.data }
}

async function runCase(sellers, spec) {
	const seller = sellers[spec.seller]
	const created = await createInvoice(seller, spec.invoice)
	const kind = spec.kind ?? "invoice"
	if (kind === "invoice") {
		if (spec.error) {
			if (created.status < 400)
				throw new Error(`${spec.id}: expected a refusal, got ${created.status}`)
			return { refused: refusal(created) }
		}
		if (created.status >= 300)
			throw new Error(`${spec.id}: ${created.status} ${JSON.stringify(created.data)}`)
		return readInvoice(seller, created.data.id)
	}
	if (created.status >= 300)
		throw new Error(`${spec.id}: invoice ${created.status} ${JSON.stringify(created.data)}`)
	const invoiceId = created.data.id
	const lineId = created.data.lineItems[0].id
	const { refused, memo } = await postedCredit(seller, invoiceId, lineId, spec.credit)
	if (kind === "credit") {
		if (spec.error) {
			if (!refused) throw new Error(`${spec.id}: expected the credit to be refused`)
			return { refused: refusal(refused) }
		}
		if (refused) throw new Error(`${spec.id}: credit refused ${JSON.stringify(refused.data)}`)
		return {
			creditMemo: pick(memo, MEMO_KEYS),
			invoiceAfter: (await readInvoice(seller, invoiceId)).invoice,
		}
	}
	if (refused) throw new Error(`${spec.id}: credit refused ${JSON.stringify(refused.data)}`)
	const requested = await seller.call("POST", "/invoice-credits/refunds", {
		requestId: randomUUID(),
		salesInvoiceId: invoiceId,
		refundReason: "Synthetic fixture refund",
		linkedReturnRef: memo.returnNo,
		...spec.refund,
	})
	if (spec.error) {
		if (requested.status < 400) throw new Error(`${spec.id}: expected the refund to be refused`)
		return { refused: refusal(requested) }
	}
	if (requested.status >= 300)
		throw new Error(`${spec.id}: refund ${requested.status} ${JSON.stringify(requested.data)}`)
	let refund = requested.data
	if (refund.approvalStatus === "pending") {
		const approved = await seller.call("POST", `/invoice-credits/refunds/${refund.id}/approve`, {
			id: refund.id,
		})
		if (approved.status >= 300)
			throw new Error(`refund approve failed: ${JSON.stringify(approved.data)}`)
	}
	const posted = await seller.call("POST", `/invoice-credits/refunds/${refund.id}/post`, {
		id: refund.id,
	})
	if (posted.status >= 300) throw new Error(`refund post failed: ${JSON.stringify(posted.data)}`)
	refund = posted.data
	return {
		creditMemo: pick(memo, MEMO_KEYS),
		refund: pick(refund, REFUND_KEYS),
		invoiceAfter: (await readInvoice(seller, invoiceId)).invoice,
	}
}

function writeJson(file, value) {
	fs.writeFileSync(file, `${JSON.stringify(value, null, "\t")}\n`)
}

async function generateCalculation(sellers) {
	const byCategory = new Map(CATEGORIES.map(category => [category.id, []]))
	for (const spec of CASES) {
		if (!byCategory.has(spec.category))
			throw new Error(`${spec.id}: unknown category ${spec.category}`)
		const expected = await runCase(sellers, spec)
		const display = expected.refused
			? undefined
			: Object.fromEntries(moneyPaths(expected).map(([at, value]) => [at, displayMoney(value)]))
		const { id, category, title, seller, kind = "invoice", error = false, ...input } = spec
		byCategory.get(category).push({
			id,
			title,
			seller,
			kind,
			error,
			input,
			...(error ? expected : { expected, display }),
		})
		log(`${id}: ${error ? `refused (${expected.refused.status})` : "ok"}`)
	}
	fs.rmSync(CALCULATION_DIR, { recursive: true, force: true })
	fs.mkdirSync(CALCULATION_DIR, { recursive: true })
	const manifest = {
		schemaVersion: 1,
		guideSection: "docs/mobile-app-implementation-handoff.md §6",
		generator: "pnpm --filter @repo/backend fixtures:calculation",
		categories: [],
	}
	for (const category of CATEGORIES) {
		const cases = byCategory.get(category.id)
		if (!cases.length) throw new Error(`category ${category.id} has no case`)
		const file = `${category.id.replaceAll("_", "-")}.json`
		writeJson(path.join(CALCULATION_DIR, file), {
			category: category.id,
			label: category.label,
			cases,
		})
		manifest.categories.push({
			id: category.id,
			label: category.label,
			file,
			cases: cases.length,
			errorCases: cases.filter(item => item.error).length,
			status: category.pending ? "pending" : "covered",
			...(category.pending ? { pending: category.pending } : {}),
		})
	}
	writeJson(path.join(CALCULATION_DIR, "manifest.json"), manifest)
	log(
		`wrote ${CASES.length} cases in ${CATEGORIES.length} categories to ${path.relative(REPO_ROOT, CALCULATION_DIR)}`
	)
}

// ---- PDF samples (guide §11), rendered by the backend ---------------------

async function pdf(seller, method, route, body) {
	const response = await seller.call(method, route, body, { accept: "application/pdf" })
	// The credit memo endpoint answers {fileName, mimeType, base64}.
	const bytes =
		response.data?.mimeType === "application/pdf" && typeof response.data.base64 === "string"
			? Buffer.from(response.data.base64, "base64")
			: response.data
	if (
		response.status >= 300 ||
		!Buffer.isBuffer(bytes) ||
		bytes.subarray(0, 5).toString("latin1") !== "%PDF-"
	)
		throw new Error(
			`${route}: no PDF (${response.status}) ${Buffer.isBuffer(bytes) ? bytes.toString().slice(0, 200) : JSON.stringify(bytes)}`
		)
	return bytes
}

async function generateDocuments(stack, sellers) {
	const north = sellers.vat
	const south = sellers.non_vat
	const many = count =>
		Array.from({ length: count }, (_, index) => ({
			description: `Synthetic line ${String(index + 1).padStart(2, "0")}`,
			quantity: "1",
			unitPrice: "112.00",
			tax: "VAT12",
		}))
	const samples = []
	const issued = async (seller, name, lines, layout) => {
		const created = await createInvoice(seller, { lines })
		if (created.status >= 300) throw new Error(`${name}: ${JSON.stringify(created.data)}`)
		samples.push({
			name,
			layout,
			bytes: await pdf(seller, "POST", "/accounting/invoice-pdf", { id: created.data.id }),
		})
		return created.data
	}
	await issued(
		north,
		"vat-invoice.pdf",
		[{ description: "Synthetic service", quantity: "1", unitPrice: "1120.00", tax: "VAT12" }],
		"vat_invoice"
	)
	await issued(
		south,
		"non-vat-invoice.pdf",
		[{ description: "Synthetic service", quantity: "1", unitPrice: "1000.00", tax: "NONVAT" }],
		"non_vat_invoice"
	)
	await issued(
		south,
		"non-vat-mixed-invoice.pdf",
		[
			{ description: "Synthetic service", quantity: "1", unitPrice: "1000.00", tax: "NONVAT" },
			{ description: "Synthetic exempt item", quantity: "1", unitPrice: "250.00", tax: "VATEX" },
		],
		"non_vat_mixed_invoice"
	)
	const long = await issued(north, "long-multi-page-invoice.pdf", many(60), "vat_invoice")
	// A draft: the long invoice's server-calculated rows copied as an unposted
	// draft in the throwaway database, then rendered by the same endpoint the
	// app's draft preview uses (watermarked DRAFT - NOT ISSUED).
	const [[draftId]] = psql(
		stack,
		`WITH d AS (
		   INSERT INTO sales_invoice (company_id, branch_id, customer_id, receipt_no, transaction_no, status, transaction_date,
		     gross_amount, discount_amount, vatable_amount, output_vat_amount, net_amount, balance_due)
		   SELECT company_id, branch_id, customer_id, 'FND5-DRAFT', 'TXN-FND5-DRAFT', 'draft', now(),
		     gross_amount, discount_amount, vatable_amount, output_vat_amount, net_amount, net_amount
		   FROM sales_invoice WHERE id = ${long.id} RETURNING id)
		 SELECT id FROM d`
	)
	psql(
		stack,
		`INSERT INTO sales_invoice_line (sales_invoice_id, line_no, description, quantity, unit_price, gross_amount, discount_amount,
		   tax_config_id, tax_type, vat_inclusive, output_vat_amount, net_amount, unit)
		 SELECT ${draftId}, line_no, description, quantity, unit_price, gross_amount, discount_amount,
		   tax_config_id, tax_type, vat_inclusive, output_vat_amount, net_amount, unit
		 FROM sales_invoice_line WHERE sales_invoice_id = ${long.id}`
	)
	samples.push({
		name: "draft-invoice.pdf",
		layout: "vat_invoice (draft)",
		bytes: await pdf(north, "POST", "/accounting/invoice-pdf", { id: Number(draftId) }),
	})
	const base = await createInvoice(north, {
		lines: [{ description: "Synthetic item", quantity: "2", unitPrice: "560.00", tax: "VAT12" }],
	})
	const { memo } = await postedCredit(north, base.data.id, base.data.lineItems[0].id, {
		memoKind: "quantity_return",
		quantityReturned: 1,
		returnAmount: 560,
		restock: false,
	})
	samples.push({
		name: "credit-memo.pdf",
		layout: "credit_memo",
		bytes: await pdf(north, "GET", `/invoice-credits/${memo.id}/pdf`),
	})

	fs.rmSync(DOCUMENTS_DIR, { recursive: true, force: true })
	fs.mkdirSync(DOCUMENTS_DIR, { recursive: true })
	for (const sample of samples)
		fs.writeFileSync(path.join(DOCUMENTS_DIR, sample.name), sample.bytes)
	writeJson(path.join(DOCUMENTS_DIR, "manifest.json"), {
		schemaVersion: 1,
		generator: "pnpm --filter @repo/backend fixtures:documents",
		note: "Rendered by the backend from synthetic data. PDF bytes carry render times, so these samples are not diff-checked; regenerate them when a layout changes.",
		samples: samples.map(({ name, layout }) => ({ file: name, layout })),
	})
	log(`wrote ${samples.length} PDF samples to ${path.relative(REPO_ROOT, DOCUMENTS_DIR)}`)
}

async function main() {
	const documents = process.argv.includes("--documents")
	let stack
	let backend
	let status = 1
	try {
		stack = await startStack({ servers: false })
		backend = await startBackend(stack)
		const sellers = {
			vat: await prepareSeller(stack, backend, "vat"),
			non_vat: await prepareSeller(stack, backend, "non_vat"),
		}
		if (documents) await generateDocuments(stack, sellers)
		else await generateCalculation(sellers)
		const noisy = backend.logs.filter(line => /\b(ERROR|WARN)\b/.test(line))
		if (noisy.length) throw new Error(`backend logged errors:\n${noisy.slice(0, 20).join("\n")}`)
		status = 0
	} catch (error) {
		console.error(`[fixtures] ${error.stack ?? error.message}`)
		if (backend) console.error(backend.logs.slice(-30).join("\n"))
	} finally {
		backend?.stop()
		stack?.stop()
	}
	process.exit(status)
}

if (import.meta.url === `file://${process.argv[1]}`) await main()
