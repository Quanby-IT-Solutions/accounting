import {
	INVOICE_NUMBER_CHANGE_AUDIT_ENTITY,
	INVOICE_NUMBER_CHANGE_AUDIT_MODULE,
	INVOICE_NUMBER_CHANGE_REASONS,
	invoiceNumberChangeActivity,
	recordInvoiceNumberChangeAudit,
	type InvoiceNumberChange,
} from "./invoice-number-change-audit"

/** RON-356: one masked audit row per invoice number change. */
function writer() {
	const rows: Array<Record<string, any>> = []
	return {
		rows,
		tx: {
			insert: () => ({
				values: (values: Record<string, unknown>) => {
					rows.push(values)
					return Promise.resolve()
				},
			}),
		} as never,
	}
}

const base = {
	companyId: "company-a",
	branchId: 3,
	userId: "staff-1",
	oldNumber: "0000010",
	newNumber: "0000011",
	winnerCreatedAt: "2026-12-15T01:30:00.000Z",
	loserCreatedAt: "2026-12-15T01:31:00.000Z",
	deviceId: "phone-7",
}

function expectRow(
	row: Record<string, any>,
	change: InvoiceNumberChange,
	expectedActivity: string
) {
	expect(row).toMatchObject({
		companyId: "company-a",
		branchId: 3,
		userId: "staff-1",
		action: "update",
		module: "sales-invoice",
		entityName: "Invoice number change",
		entityId: String(change.renumberedInvoiceId),
		activity: expectedActivity,
	})
	expect(row.newValues).toMatchObject({
		oldNumber: change.oldNumber,
		newNumber: change.newNumber,
		reason: change.reason,
		winnerInvoiceId: change.winnerInvoiceId,
		loserInvoiceId: change.loserInvoiceId,
		winnerCreatedAt: change.winnerCreatedAt,
		loserCreatedAt: change.loserCreatedAt,
		deviceId: "phone-7",
		referenceNo: change.newNumber,
	})
	// No buyer, TIN or amount in the evidence.
	expect(JSON.stringify(row)).not.toMatch(/amount|tin|customer|buyer|net|vat/i)
}

it("exports the module, entity name and reasons the audit-trail reader uses", () => {
	expect(INVOICE_NUMBER_CHANGE_AUDIT_MODULE).toBe("sales-invoice")
	expect(INVOICE_NUMBER_CHANGE_AUDIT_ENTITY).toBe("Invoice number change")
	expect(INVOICE_NUMBER_CHANGE_REASONS).toEqual([
		"created_later",
		"posted_kept",
		"clock_skew_ignored",
	])
})

it("created_later: the later draft's row names the new number, keeping leading zeros", async () => {
	const { rows, tx } = writer()
	const change: InvoiceNumberChange = {
		...base,
		reason: "created_later",
		winnerInvoiceId: 71,
		loserInvoiceId: 70,
		renumberedInvoiceId: 70,
	}
	await recordInvoiceNumberChangeAudit(tx, change)
	expect(rows).toHaveLength(1)
	expectRow(
		rows[0]!,
		change,
		"Invoice number changed from 0000010 to 0000011 (another invoice was created earlier)"
	)
	expect(rows[0]!.oldValues).toEqual({ invoiceNo: "0000010" })
	expect(rows[0]!.newValues).not.toHaveProperty("claimedCreatedAt")
})

it("posted_kept: the offline draft's row, the posted invoice as the winner", async () => {
	const { rows, tx } = writer()
	const change: InvoiceNumberChange = {
		...base,
		reason: "posted_kept",
		winnerInvoiceId: 70,
		loserInvoiceId: 71,
		renumberedInvoiceId: 71,
	}
	await recordInvoiceNumberChangeAudit(tx, change)
	expect(rows).toHaveLength(1)
	expectRow(
		rows[0]!,
		change,
		"Invoice number changed from 0000010 to 0000011 (the invoice created later was already posted)"
	)
})

it("clock_skew_ignored: the row keeps the phone's claimed time beside the counted one", async () => {
	const { rows, tx } = writer()
	const change: InvoiceNumberChange = {
		...base,
		reason: "clock_skew_ignored",
		winnerInvoiceId: 70,
		loserInvoiceId: 71,
		renumberedInvoiceId: 71,
		claimedCreatedAt: "2026-12-12T01:00:00.000Z",
	}
	await recordInvoiceNumberChangeAudit(tx, change)
	expect(rows).toHaveLength(1)
	expectRow(
		rows[0]!,
		change,
		"Invoice number changed from 0000010 to 0000011 (the device clock was ignored)"
	)
	expect(rows[0]!.newValues.claimedCreatedAt).toBe("2026-12-12T01:00:00.000Z")
})

it("keeps a prefixed number whole in the activity", () => {
	expect(invoiceNumberChangeActivity("B000010", "B000011", "created_later")).toBe(
		"Invoice number changed from B000010 to B000011 (another invoice was created earlier)"
	)
})
