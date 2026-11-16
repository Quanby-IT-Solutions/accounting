import {
	planOverrideDeletion,
	type OverrideData,
	type OverrideDeleteInput,
} from "./override-delete-graph"

const company = "synthetic-company"
function fixture(): OverrideData {
	return {
		sales_invoice: [
			{
				id: 1,
				company_id: company,
				invoice_no: "INV-001",
				net_amount: "100.00",
				amount_paid: "40.00",
				balance_due: "60.00",
				status: "partially_paid",
				canonical_journal_entry_id: 10,
			},
		],
		sales_invoice_line: [{ id: 100, sales_invoice_id: 1, description: "Synthetic service" }],
		sales_payments: [
			{
				id: 2,
				sales_invoice_id: 1,
				receipt_no: "RC-002",
				amount: "40.00",
				status: "posted",
				canonical_journal_entry_id: 11,
			},
		],
		gl_journal_entries: [
			{
				id: 10,
				company_id: company,
				source_module: "sales-invoice",
				source_document_type: "sales_invoice",
				source_document_id: 1,
			},
			{
				id: 11,
				company_id: company,
				source_module: "payments",
				source_document_type: "sales_payment",
				source_document_id: 2,
			},
		],
		gl_journal_entry_lines: [
			{ id: 20, entry_id: 10, debit: "100.00" },
			{ id: 21, entry_id: 11, credit: "40.00" },
		],
		looseleaf_source_documents: [
			{
				id: 30,
				company_id: company,
				source_module: "sales-invoice",
				source_record_id: "1",
				journal_kind: "sales_book",
				canonical_journal_entry_id: 10,
			},
			{
				id: 31,
				company_id: company,
				source_module: "payments",
				source_record_id: "2",
				journal_kind: "cash_receipts",
				canonical_journal_entry_id: 11,
			},
		],
		journal_batches: [
			{
				id: 40,
				company_id: company,
				source_module: "sales-invoice",
				source_document_type: "sales_invoice",
				source_record_id: "1",
				journal_entry_id: 10,
			},
		],
		journal_batch_lines: [{ id: 41, batch_id: 40 }],
		journal_batch_audit_events: [
			{ id: 42, batch_id: 40, details: { before: "retained audit evidence" } },
		],
		transaction_documents: [
			{
				id: 50,
				company_id: company,
				invoice_id: 1,
				payment_id: null,
				kind: "sales-invoice",
				snapshot: { reference: "INV-001" },
				storage_key: "retained/invoice.pdf",
			},
		],
	}
}
const plan = (
	data: OverrideData = fixture(),
	input: OverrideDeleteInput = { kind: "sales-invoice", id: 1 }
) => planOverrideDeletion(input, data, company, "Synthetic Company")
describe("override delete downstream graph", () => {
	it("includes invoice receipts, both postings, books and complete batch audit before-images", () => {
		const result = plan()
		expect(result.rows.sales_invoice).toHaveLength(1)
		expect(result.rows.sales_payments).toHaveLength(1)
		expect(result.rows.gl_journal_entries?.map(row => row.id)).toEqual([10, 11])
		expect(result.rows.journal_batch_audit_events?.[0]?.details).toEqual({
			before: "retained audit evidence",
		})
		expect(result.retainedDocuments).toHaveLength(1)
		expect(result.rows.transaction_documents).toBeUndefined()
		expect(result.updates).toEqual([])
	})
	it("includes queued exception batches even without a canonical GL pointer", () => {
		const data = fixture()
		data.journal_batches!.push({
			id: 45,
			source_module: "sales-invoice",
			source_document_type: "sales_invoice",
			source_record_id: "1",
			journal_entry_id: null,
			status: "exception",
		})
		data.journal_batch_audit_events!.push({
			id: 46,
			batch_id: 45,
			detail: "retained exception evidence",
		})
		expect(plan(data).rows.journal_batches?.map(row => row.id)).toEqual([40, 45])
		expect(plan(data).rows.journal_batch_audit_events?.map(row => row.id)).toEqual([42, 46])
	})
	it("resolves generated books to source while echoing the requested identity", () => {
		const result = plan(fixture(), { kind: "book-entry", id: 30 })
		expect(result.input).toEqual({ kind: "book-entry", id: 30 })
		expect(result.origin).toEqual({ kind: "sales-invoice", id: 1 })
		expect(result.reference).toBe("INV-001")
		expect(result.warnings[0]).toContain("source")
	})
	it("does not let execute transport fields alter the preview fingerprint", () => {
		expect(
			plan(fixture(), {
				kind: "sales-invoice",
				id: 1,
				reason: "example reason",
				token: "a",
			} as OverrideDeleteInput).token
		).toBe(plan().token)
	})
	it("changes the fingerprint when a selected row or surviving balance changes", () => {
		const data = fixture()
		data.sales_invoice_line![0]!.description = "Changed"
		expect(plan(data).token).not.toBe(plan().token)
		const before = plan(fixture(), { kind: "receipt", id: 2 }).token
		data.sales_invoice![0]!.note = "changed parent"
		expect(plan(data, { kind: "receipt", id: 2 }).token).not.toBe(before)
	})
	it("uses the visible canonical payment code for receipt confirmation", () => {
		const data = fixture()
		data.sales_payments![0]!.received_at = "2026-11-16T08:00:00Z"
		expect(plan(data, { kind: "receipt", id: 2 }).reference).toBe("PAY-2026-000002")
	})
	it("receipt removal preserves source invoice and recalculates its exact live balance", () => {
		const result = plan(fixture(), { kind: "receipt", id: 2 })
		expect(result.rows.sales_invoice).toEqual([])
		expect(result.rows.gl_journal_entries?.map(row => row.id)).toEqual([11])
		expect(result.rows.looseleaf_source_documents?.map(row => row.id)).toEqual([31])
		expect(result.updates[0]?.values).toEqual({
			amount_paid: "0.00",
			balance_due: "100.00",
			status: "posted",
		})
	})
	it("retains unrelated receipts and cents while updating only the parent", () => {
		const data = fixture()
		data.sales_payments!.push({
			id: 3,
			sales_invoice_id: 1,
			receipt_no: "RC-003",
			amount: "0.01",
			status: "posted",
		})
		data.sales_invoice![0]!.amount_paid = "40.01"
		const result = plan(data, { kind: "receipt", id: 2 })
		expect(result.rows.sales_payments?.map(row => row.id)).toEqual([2])
		expect(result.updates[0]?.values).toEqual({
			amount_paid: "0.01",
			balance_due: "99.99",
			status: "partially_paid",
		})
	})
	it("refund removal preserves original receipt and clears only its removed reversal pointer", () => {
		const data = fixture()
		data.sales_payments![0]!.reversal_journal_entry_id = 12
		data.sales_payments!.push({
			id: 3,
			sales_invoice_id: 1,
			reference_no: "RF-2",
			amount: "-40.00",
			status: "refund",
			canonical_journal_entry_id: 12,
			reversal_journal_entry_id: 11,
		})
		data.sales_invoice![0]!.amount_paid = "0"
		data.gl_journal_entries!.push({
			id: 12,
			source_module: "payments",
			source_document_type: "sales_payment_refund",
			source_document_id: 3,
			reversed_entry_id: 11,
		})
		const result = plan(data, { kind: "receipt", id: 3 })
		expect(result.rows.sales_payments?.map(row => row.id)).toEqual([3])
		expect(result.rows.gl_journal_entries?.map(row => row.id)).toEqual([12])
		expect(result.updates).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					table: "sales_payments",
					id: 2,
					values: { reversal_journal_entry_id: null },
				}),
			])
		)
	})
	it("original receipt removal includes its own refund without removing invoice journal", () => {
		const data = fixture()
		data.sales_payments![0]!.reversal_journal_entry_id = 12
		data.sales_payments!.push({
			id: 3,
			sales_invoice_id: 1,
			reference_no: "RF-2",
			amount: "-40.00",
			status: "refund",
			canonical_journal_entry_id: 12,
			reversal_journal_entry_id: 11,
		})
		data.sales_invoice![0]!.amount_paid = "0"
		data.gl_journal_entries!.push({
			id: 12,
			source_module: "payments",
			source_document_type: "sales_payment_refund",
			source_document_id: 3,
			reversed_entry_id: 11,
		})
		const result = plan(data, { kind: "receipt", id: 2 })
		expect(result.rows.sales_payments?.map(row => row.id)).toEqual([2, 3])
		expect(result.rows.gl_journal_entries?.map(row => row.id)).toEqual([11, 12])
	})
	it.each(["qlegal_request_hash", "z_reading_id", "locked_at"])(
		"blocks external or closed source %s",
		column => {
			const data = fixture()
			data.sales_invoice![0]![column] = "protected"
			expect(() => plan(data)).toThrow(/integration|closed POS/)
		}
	)
	it("blocks immutable adjustment evidence", () => {
		const data = fixture()
		data.adjustment_documents = [{ id: 60, original_sales_invoice_id: 1 }]
		expect(() => plan(data)).toThrow(/immutable adjustment/)
	})
	it("blocks active certificate JSON claims but preserves voided history", () => {
		const data = fixture()
		data.bir_form_records = [
			{
				id: 60,
				form_type: "2307",
				status: "draft",
				form_data: { direction: "sales", sourceIds: [1] },
			},
		]
		expect(() => plan(data)).toThrow(/2307/)
		data.bir_form_records[0]!.status = "voided"
		expect(plan(data).rows.sales_invoice).toHaveLength(1)
	})
	it.each(["final_withholding_events", "final_withholding_remittances"])(
		"blocks %s evidence",
		table => {
			const data = fixture()
			data[table] = [{ id: 60, journal_line_id: 20 }]
			expect(() => plan(data)).toThrow(/withholding/)
		}
	)
	it.each(["tax_computation_records", "treasury_bank_transactions"])(
		"blocks independent %s",
		table => {
			const data = fixture()
			data[table] = [{ id: 60, journal_entry_id: 10 }]
			expect(() => plan(data)).toThrow(/tax or treasury/)
		}
	)
	it("blocks a saved BIR report reference", () => {
		const data = fixture()
		data.bir_report_lines = [{ id: 60, source_book_record_id: 30 }]
		expect(() => plan(data)).toThrow(/BIR report/)
	})
	it("blocks malformed book source and batch provenance", () => {
		const data = fixture()
		data.looseleaf_source_documents![0]!.source_record_id = "999"
		expect(() => plan(data)).toThrow(/disagree/)
		const second = fixture()
		second.journal_batches![0]!.source_record_id = "999"
		expect(() => plan(second)).toThrow(/disagree/)
	})
	it("blocks unrelated sources sharing canonical accounting", () => {
		const data = fixture()
		data.sales_invoice!.push({ id: 9, canonical_journal_entry_id: 10 })
		expect(() => plan(data)).toThrow(/another source/)
		const second = fixture()
		second.sales_returns = [{ id: 9, sales_invoice_id: 9, reversal_journal_entry_id: 10 }]
		expect(() => plan(second)).toThrow(/another source/)
	})
	it("blocks legacy mismatch rather than guessing parent collection amounts", () => {
		const data = fixture()
		data.sales_invoice![0]!.amount_paid = "41"
		expect(() => plan(data, { kind: "receipt", id: 2 })).toThrow(/do not reconcile/)
	})
	it("payment removal preserves invoice and PO, reopens only its exact source balance", () => {
		const data: OverrideData = {
			purchase_invoice: [
				{
					id: 1,
					invoice_no: "PI-001",
					purchase_order_id: 9,
					total_amount: "100",
					amount_paid: "60",
					balance_due: "40",
				},
			],
			ap_purchase_orders: [{ id: 9, po_no: "PO-009", total_amount: "100", amount_paid: "0" }],
			ap_vouchers: [
				{
					id: 2,
					voucher_no: "PV-002",
					supplier_invoice_id: 1,
					purchase_order_id: null,
					amount: "40",
					status: "paid",
				},
				{ id: 3, supplier_invoice_id: 1, amount: "20", status: "paid" },
			],
		}
		const result = plan(data, { kind: "payment", id: 2 })
		expect(result.rows.purchase_invoice).toEqual([])
		expect(result.rows.ap_purchase_orders).toEqual([])
		expect(result.rows.ap_vouchers?.map(row => row.id)).toEqual([2])
		expect(result.updates[0]?.values).toEqual({
			amount_paid: "20.00",
			balance_due: "80.00",
			payment_status: "for_payment",
		})
	})
	it("purchase invoice includes own vouchers but never its upstream purchase order", () => {
		const data: OverrideData = {
			purchase_invoice: [{ id: 1, invoice_no: "PI-001", purchase_order_id: 9 }],
			ap_purchase_orders: [{ id: 9 }],
			ap_vouchers: [{ id: 2, supplier_invoice_id: 1, amount: "10", status: "paid" }],
		}
		const result = plan(data, { kind: "purchase-invoice", id: 1 })
		expect(result.rows.ap_vouchers).toHaveLength(1)
		expect(result.rows.ap_purchase_orders).toEqual([])
		expect(() => plan(data, { kind: "purchase-order", id: 9 })).toThrow(/linked supplier invoice/)
	})
	it("blocks ambiguous voucher allocation", () => {
		const data: OverrideData = {
			ap_vouchers: [{ id: 1, supplier_invoice_id: 2, purchase_order_id: 3 }],
		}
		expect(() => plan(data, { kind: "payment", id: 1 })).toThrow(/ambiguous/)
	})
	it("allows a standalone manual journal and rejects unsupported generated provenance", () => {
		const data: OverrideData = {
			gl_journal_entries: [
				{
					id: 1,
					reference_no: "MANUAL-001",
					is_manual: true,
					source_module: "manual",
					source_document_type: "manual-journal",
				},
			],
		}
		expect(plan(data, { kind: "journal-entry", id: 1 }).rows.gl_journal_entries).toHaveLength(1)
		data.gl_journal_entries![0]!.source_module = "unknown"
		expect(() => plan(data, { kind: "journal-entry", id: 1 })).toThrow(/unsupported source/)
	})
	it("resolves a verified manual reversal to its original but rejects ambiguous legacy reversal identity", () => {
		const data: OverrideData = {
			gl_journal_entries: [
				{ id: 1, source_module: "manual", source_document_type: "manual-journal", is_manual: true },
				{
					id: 2,
					source_module: "general-ledger",
					source_document_type: "manual-journal-reversal",
					source_document_id: 1,
					reversed_entry_id: 1,
					is_manual: true,
				},
			],
		}
		expect(
			plan(data, { kind: "journal-entry", id: 2 }).rows.gl_journal_entries?.map(row => row.id)
		).toEqual([1, 2])
		data.gl_journal_entries![1] = {
			id: 2,
			source_module: null,
			source_document_type: null,
			source_document_id: null,
			reversed_entry_id: 1,
			is_manual: true,
		}
		expect(() => plan(data, { kind: "journal-entry", id: 2 })).toThrow(/ambiguous original-source/)
	})
	it("blocks a source-owned journal reversing an unrelated original", () => {
		const data = fixture()
		data.gl_journal_entries![1]!.reversed_entry_id = 10
		expect(() => plan(data, { kind: "receipt", id: 2 })).toThrow(/independent original journal/)
	})
	it("rejects incomplete generated provenance while allowing explicit or entirely unmarked legacy manual journals", () => {
		const data: OverrideData = {
			gl_journal_entries: [
				{
					id: 1,
					source_module: null,
					source_document_type: "sales_invoice",
					source_document_id: 99,
					is_manual: false,
				},
			],
		}
		expect(() => plan(data, { kind: "journal-entry", id: 1 })).toThrow(/unsupported source/)
		data.gl_journal_entries![0] = {
			id: 1,
			source_module: null,
			source_document_type: null,
			source_document_id: null,
			is_manual: false,
		}
		expect(plan(data, { kind: "journal-entry", id: 1 }).rows.gl_journal_entries).toHaveLength(1)
		data.gl_journal_entries![0] = {
			id: 1,
			source_module: "general-journal",
			source_document_type: "manual-journal",
			source_document_id: 1,
			is_manual: true,
		}
		expect(plan(data, { kind: "journal-entry", id: 1 }).rows.gl_journal_entries).toHaveLength(1)
	})
	it("rejects forged manual flags carrying generated source types and mismatched reversal origins", () => {
		const data: OverrideData = {
			gl_journal_entries: [
				{
					id: 1,
					is_manual: true,
					source_module: "general-journal",
					source_document_type: "sales_invoice",
					source_document_id: 123,
				},
			],
		}
		expect(() => plan(data, { kind: "journal-entry", id: 1 })).toThrow(/unsupported source/)
		data.gl_journal_entries = [
			{
				id: 1,
				is_manual: true,
				source_module: "general-journal",
				source_document_type: "manual-journal",
			},
			{
				id: 2,
				is_manual: true,
				source_module: "general-journal",
				source_document_type: "manual-journal",
			},
			{
				id: 3,
				is_manual: true,
				source_module: "general-ledger",
				source_document_type: "manual-journal-reversal",
				source_document_id: 1,
				reversed_entry_id: 2,
			},
		]
		expect(() => plan(data, { kind: "journal-entry", id: 3 })).toThrow(/ambiguous original-source/)
	})

	it("fails closed for unknown requested identities and excessive snapshot size", () => {
		expect(() => plan(fixture(), { kind: "receipt", id: 999 })).toThrow(/not found/)
		const data = fixture()
		data.sales_invoice![0]!.description = "a".repeat(4 * 1024 * 1024)
		expect(() => plan(data)).toThrow(/safe preview size/)
	})
})
