import { calculateInvoiceAmounts } from "@repo/contracts/invoice-calculation"
import { PRODUCT_IDENTITY, PRODUCT_VERSION_LABEL } from "@repo/contracts/product-identity"
import { buildReceiptDocumentMarkup } from "@repo/contracts/receipt-template"
import type { StatutoryLineBenefit } from "@repo/contracts/statutory-benefits"

import {
	addMoney,
	buildArchivedInvoiceEisSource,
	buildDocumentSnapshot,
	captureArchiveSourceIdentity,
	type SnapshotSource,
} from "./archive-snapshot"
import { buildInvoiceSalesData } from "./invoice-sales-data"

function source(): SnapshotSource {
	return {
		invoice: {
			id: 1,
			company_id: "company-1",
			invoice_no: "000001",
			receipt_no: "000001",
			document_type: "sales_invoice",
			status: "posted",
			transaction_date: "2026-11-03T01:00:00Z",
			net_amount: "1000.00",
			gross_amount: "1000.00",
			amount_paid: "300.00",
			balance_due: "700.00",
			sales_type: "credit",
		},
		company: {
			legal_name: "Actual Trading Inc",
			trade_name: "Actual Trading",
			business_address: "10 Main Street",
			business_tax_regime: "non_vat",
			tin: "123456789",
			invoice_number_digits: 6,
		},
		lines: [
			{ description: "Service", quantity: "1", unit_price: "1000.00", net_amount: "1000.00" },
		],
		template: {
			brand_name: "Changed later",
			seller_address: "Template address",
			footer_html: "Saved footer",
		},
		payment: {
			id: 7,
			status: "posted",
			amount: "300.00",
			payment_method: "cash",
			received_at: "2026-11-03T02:00:00Z",
			ewallet_provider: JSON.stringify({ amountTendered: "500.00", tenderType: "cash" }),
			reference_no: "BANKREF",
		},
	}
}

describe("new archive source identity provenance", () => {
	function complete() {
		const row = source()
		row.company.id = "company-1"
		row.invoice.branch_id = 2
		row.branch = { id: 2, company_id: "company-1" }
		row.payment!.sales_invoice_id = 1
		return row
	}
	it("freezes the posted withholding allocation independently from the draft facts", () => {
		const row = complete()
		row.invoice.record_origin = "system_issued"
		row.branch!.is_head_office = true
		const snapshot = buildDocumentSnapshot(row, "invoice")
		snapshot.sourceIdentity = captureArchiveSourceIdentity(row, "invoice")
		const withholdingTaxAllocation = { vatable: "10.00", vat_exempt: "3.00" }
		const source = buildArchivedInvoiceEisSource(row, snapshot, {
			netAmount: "1000.00",
			outputVatAmount: "12.00",
			vatableAmount: "100.00",
			vatExemptAmount: "888.00",
			zeroRatedAmount: "0.00",
			withholdingTax: "13.00",
			withholdingTaxAllocation,
			lines: [],
		})
		withholdingTaxAllocation.vat_exempt = "20.00"
		expect(source?.invoice).toMatchObject({
			withholdingTax: "13.00",
			withholdingTaxAllocation: { vatable: "10.00", vat_exempt: "3.00" },
		})
	})
	it("captures internal source IDs from transaction facts rather than branch display/TIN codes", () => {
		const row = complete()
		row.branch!.code = "99999"
		row.branch!.tin_branch_suffix = "00019"
		const before = structuredClone(row)
		expect(captureArchiveSourceIdentity(row, "invoice")).toEqual({
			companyId: "company-1",
			invoiceId: 1,
			branchId: 2,
			paymentId: null,
		})
		expect(captureArchiveSourceIdentity(row, "payment-receipt")).toEqual({
			companyId: "company-1",
			invoiceId: 1,
			branchId: 2,
			paymentId: 7,
		})
		expect(row).toEqual(before)
	})
	it("preserves null branch provenance without inferring the current actor's branch", () => {
		const row = complete()
		row.invoice.branch_id = null
		row.branch = null
		expect(captureArchiveSourceIdentity(row, "invoice").branchId).toBeNull()
	})
	it.each(["company", "invoice", "branch", "branch-company", "payment", "payment-invoice"])(
		"rejects mismatched %s identity",
		field => {
			const row = complete()
			if (field === "company") row.company.id = "foreign"
			if (field === "invoice") row.invoice.id = 0
			if (field === "branch") row.branch!.id = 3
			if (field === "branch-company") row.branch!.company_id = "foreign"
			if (field === "payment") row.payment!.id = 0
			if (field === "payment-invoice") row.payment!.sales_invoice_id = 99
			expect(() =>
				captureArchiveSourceIdentity(
					row,
					field.startsWith("payment") ? "payment-receipt" : "invoice"
				)
			).toThrow(/DOCUMENT_SOURCE/)
		}
	)
	it("does not inject source provenance into legacy snapshot rendering", () => {
		const snapshot = buildDocumentSnapshot(source(), "invoice")
		const before = JSON.stringify(snapshot)
		buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)
		expect(snapshot).not.toHaveProperty("sourceIdentity")
		expect(JSON.stringify(snapshot)).toBe(before)
	})
})

describe("issuing branch identity on new invoice snapshots", () => {
	function branchSource() {
		const row = source()
		row.invoice.branch_id = 2
		row.invoice.series_branch_code = "002"
		row.branch = {
			id: 2,
			name: "Registered Cebu Branch",
			address: "20 Registered Cebu Road",
			series_code: "002",
			tin_branch_suffix: "00019",
			code: "002",
			is_head_office: false,
		}
		return row
	}

	it("captures the selected branch address, name and registered suffix with company legal identity", () => {
		const row = branchSource()
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.template).toMatchObject({
			sellerAddress: "20 Registered Cebu Road",
			sellerRegisteredName: "Actual Trading Inc",
			sellerTin: "123-456-789-00019",
		})
		expect(snapshot.receipt).toMatchObject({
			branchId: "2",
			branchName: "Registered Cebu Branch",
			branchAddress: "20 Registered Cebu Road",
			sellerAddress: "20 Registered Cebu Road",
			sellerBranchCode: "00019",
			sellerRegisteredName: "Actual Trading Inc",
			sellerTin: "123-456-789-00019",
		})
		const html = buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)
		expect(html).toContain("20 Registered Cebu Road")
		expect(html).not.toContain("10 Main Street")
	})

	it.each([
		{ companyTin: "123456789-00000", expected: "123-456-789-00019" },
		{ companyTin: "123400019", expected: "123-400-019-00019" },
	])(
		"qualifies the company TIN $companyTin with the selected registered branch exactly once",
		({ companyTin, expected }) => {
			const row = branchSource()
			row.company.tin = companyTin
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.template.sellerTin).toBe(expected)
			expect(snapshot.receipt.sellerTin).toBe(expected)
			const html = buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)
			expect(html).toContain(expected)
			expect(html).not.toContain(`${expected}-00019`)
			expect(row.company.tin).toBe(companyTin)
			expect(buildDocumentSnapshot(row, "payment-receipt").template.sellerTin).toBe(companyTin)
		}
	)

	it.each(["019", "0019", "00019"])(
		"normalizes explicitly registered suffix %s without using internal series 002",
		tin_branch_suffix => {
			const row = branchSource()
			row.branch!.tin_branch_suffix = tin_branch_suffix
			expect(buildDocumentSnapshot(row, "invoice").receipt.sellerBranchCode).toBe("00019")
		}
	)

	it("prefers the selected head-office branch address and recognizes its flag independently of its suffix", () => {
		const row = branchSource()
		row.branch!.is_head_office = true
		row.branch!.series_code = "000"
		row.branch!.address = "30 Registered Head Office Road"
		row.branch!.tin_branch_suffix = "00099"
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.template.sellerAddress).toBe("30 Registered Head Office Road")
		expect(snapshot.receipt.sellerBranchCode).toBe("00099")
	})

	it.each(["flag", "series"])(
		"allows company address fallback only for explicitly recognized head office by %s",
		identity => {
			const row = branchSource()
			row.branch!.address = ""
			row.branch!.is_head_office = identity === "flag"
			row.branch!.series_code = identity === "series" ? "000" : "002"
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.sellerAddress).toBe("10 Main Street")
			expect(snapshot.receipt.sellerBranchCode).toBe("00019")
		}
	)

	it.each(["", "   ", null])(
		"blocks a selected non-head branch with missing registered address %j",
		address => {
			const row = branchSource()
			row.branch!.address = address
			expect(() => buildDocumentSnapshot(row, "invoice")).toThrow("registered address in Settings")
		}
	)

	it("blocks a missing selected branch source rather than inventing head-office identity", () => {
		const row = branchSource()
		row.branch = null
		expect(() => buildDocumentSnapshot(row, "invoice")).toThrow("registered address in Settings")
	})

	it.each([null, "", "002X", "123456"])(
		"does not infer a missing registered suffix %j from internal series/code",
		suffix => {
			const row = branchSource()
			row.branch!.tin_branch_suffix = suffix
			row.branch!.code = "00002"
			expect(() => buildDocumentSnapshot(row, "invoice")).toThrow(
				"registered five-digit TIN branch suffix"
			)
		}
	)

	it("recognizes a legacy five-digit TIN branch field only when new branch identity columns are absent", () => {
		const row = branchSource()
		row.branch = {
			id: 2,
			name: "Legacy Registered Branch",
			address: "20 Registered Cebu Road",
			code: "00019",
			is_head_office: false,
		}
		expect(buildDocumentSnapshot(row, "invoice").receipt.sellerBranchCode).toBe("00019")
	})

	it("retains compatibility for an original historical invoice without current branch setup", () => {
		const row = source()
		row.invoice.record_origin = "historical"
		row.invoice.branch_id = 2
		row.invoice.series_branch_code = "002"
		expect(() => buildDocumentSnapshot(row, "invoice")).not.toThrow()
	})

	it("keeps payment receipt address behavior unchanged", () => {
		const row = branchSource()
		row.branch!.address = ""
		row.branch!.tin_branch_suffix = null
		expect(buildDocumentSnapshot(row, "payment-receipt").template.sellerAddress).toBe(
			"10 Main Street"
		)
	})

	it("leaves an existing serialized snapshot untouched while new captures use updated branch facts", () => {
		const row = source()
		const oldSnapshot = JSON.parse(JSON.stringify(buildDocumentSnapshot(row, "invoice")))
		const original = JSON.stringify(oldSnapshot)
		const next = branchSource()
		next.company.business_address = "Changed Company Address"
		const newSnapshot = buildDocumentSnapshot(next, "invoice")
		expect(newSnapshot.receipt.sellerAddress).toBe("20 Registered Cebu Road")
		expect(JSON.stringify(oldSnapshot)).toBe(original)
		expect(oldSnapshot.receipt.sellerAddress).toBe("10 Main Street")
		const oldHtml = buildReceiptDocumentMarkup(oldSnapshot.receipt, oldSnapshot.template)
		expect(oldHtml).toContain("10 Main Street")
		expect(oldHtml).not.toContain("20 Registered Cebu Road")
		expect(oldHtml).not.toContain("Changed Company Address")
	})
})

describe("original posting cost capture", () => {
	function costSource() {
		const row = source()
		row.invoice.canonical_journal_entry_id = 99
		Object.assign(row.lines[0]!, { id: 11, line_no: 1, quantity: "1.0000" })
		row.postingCostLines = [
			{
				lineNo: 1,
				quantity: "1.0000",
				costAmount: "12.50",
				inventoryAccountId: 13,
				cogsAccountId: 50,
				inventoryAccountCode: "1300",
				cogsAccountCode: "5000",
			},
		]
		return row
	}
	it("captures supplied posting values against persisted line identities without catalog reconstruction", () => {
		const row = costSource(),
			before = JSON.stringify(row)
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.postingCosts).toEqual({
			protocol: "invoice-posting-cost-v1",
			companyId: "company-1",
			invoiceId: 1,
			journalEntryId: 99,
			lines: [{ ...row.postingCostLines![0], invoiceLineId: 11 }],
		})
		row.postingCostLines![0]!.costAmount = "999.00"
		expect(snapshot.postingCosts!.lines[0]!.costAmount).toBe("12.50")
		expect(
			JSON.stringify({
				...row,
				postingCostLines: [{ ...row.postingCostLines![0], costAmount: "12.50" }],
			})
		).toBe(before)
	})
	it.each(["missing journal", "missing line", "different quantity", "missing account"])(
		"rejects incomplete %s cost evidence",
		failure => {
			const row = costSource()
			if (failure === "missing journal") row.invoice.canonical_journal_entry_id = null
			if (failure === "missing line") row.lines[0]!.id = null
			if (failure === "different quantity") row.postingCostLines![0]!.quantity = "2.0000"
			if (failure === "missing account") row.postingCostLines![0]!.cogsAccountId = null
			expect(() => buildDocumentSnapshot(row, "invoice")).toThrow("DOCUMENT_POSTING_COST")
		}
	)
	it("does not backfill cost evidence when rebuilding legacy presentation or payment documents", () => {
		expect(buildDocumentSnapshot(source(), "invoice").postingCosts).toBeUndefined()
		expect(buildDocumentSnapshot(costSource(), "payment-receipt").postingCosts).toBeUndefined()
	})
})

describe("captured software identity on new documents", () => {
	it.each(["draft", "posted"])(
		"captures Version 1 on a new %s electronic invoice without changing stored provider metadata",
		status => {
			const row = source()
			row.invoice.status = status
			row.provider = { software_version: "old-provider-3.0" }
			row.company.software_version = "old-company-0.9"
			const before = JSON.stringify(row)
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt).toMatchObject({
				softwareIdentity: PRODUCT_IDENTITY,
				sellerSoftwareVersion: PRODUCT_VERSION_LABEL,
			})
			expect(buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)).toContain(
				`Generated by ${PRODUCT_IDENTITY}`
			)
			expect(JSON.stringify(row)).toBe(before)
		}
	)

	it.each([{ manual_serial: "ORIGINAL-PAPER-19" }, { record_origin: "historical" }])(
		"retains source invoice version metadata without a generated-by claim: %j",
		fields => {
			const row = source()
			Object.assign(row.invoice, fields)
			row.provider = { software_version: "original-provider-version" }
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.softwareIdentity).toBeUndefined()
			expect(snapshot.receipt.sellerSoftwareVersion).toBe("original-provider-version")
			expect(buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)).not.toContain(
				"Generated by"
			)
		}
	)

	it.each(["payment-receipt", "refund-receipt"] as const)(
		"captures current software identity on a newly generated %s",
		kind => {
			const row = source()
			row.provider = { software_version: "old-provider-3.0" }
			if (kind === "refund-receipt")
				row.payment = { ...row.payment, status: "refund", amount: "-300.00" }
			expect(buildDocumentSnapshot(row, kind).receipt).toMatchObject({
				softwareIdentity: PRODUCT_IDENTITY,
				sellerSoftwareVersion: PRODUCT_VERSION_LABEL,
			})
		}
	)

	it("retains serialized old snapshot bytes and rendering after new Version 1 captures", () => {
		const oldSnapshot = JSON.parse(JSON.stringify(buildDocumentSnapshot(source(), "invoice")))
		delete oldSnapshot.receipt.softwareIdentity
		oldSnapshot.receipt.sellerSoftwareVersion = "captured-old-version"
		Object.freeze(oldSnapshot.receipt)
		Object.freeze(oldSnapshot.template)
		const original = JSON.stringify(oldSnapshot)
		const html = buildReceiptDocumentMarkup(oldSnapshot.receipt, oldSnapshot.template)
		const current = buildDocumentSnapshot(source(), "invoice")
		expect(current.receipt.softwareIdentity).toBe(PRODUCT_IDENTITY)
		expect(JSON.stringify(oldSnapshot)).toBe(original)
		expect(buildReceiptDocumentMarkup(oldSnapshot.receipt, oldSnapshot.template)).toBe(html)
		expect(html).not.toContain("Generated by")
	})
})

describe("electronic invoice authority marker on new captures", () => {
	it.each(["draft", "posted"])(
		"marks a new %s system invoice electronic while preserving stored paper authority facts",
		status => {
			const row = source()
			row.invoice.status = status
			row.invoice.record_origin = "system_issued"
			row.series = { atp_no: "PAPER-ATP-RETAINED", atp_issued_at: "2025-01-01" }
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.isElectronicInvoice).toBe(true)
			expect(snapshot.receipt.atpNo).toBe("PAPER-ATP-RETAINED")
			expect(snapshot.receipt.atpIssuedAt).toBe("2025-01-01")
			expect(row.series.atp_no).toBe("PAPER-ATP-RETAINED")
		}
	)

	it("keeps manual downtime paper invoices outside the electronic marker", () => {
		const row = source()
		row.invoice.manual_serial = "PAPER-00019"
		row.series = { atp_no: "MANUAL-PAPER-ATP" }
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt.isElectronicInvoice).toBe(false)
		expect(snapshot.receipt.atpNo).toBe("MANUAL-PAPER-ATP")
	})

	it("keeps historical original invoices outside the electronic marker", () => {
		const row = source()
		row.invoice.record_origin = "historical"
		expect(buildDocumentSnapshot(row, "invoice").receipt.isElectronicInvoice).toBe(false)
	})

	it.each(["payment-receipt", "refund-receipt"] as const)(
		"keeps %s outside the electronic invoice marker",
		kind => {
			const row = source()
			if (kind === "refund-receipt")
				row.payment = { ...row.payment, status: "refund", amount: "-300.00" }
			expect(buildDocumentSnapshot(row, kind).receipt.isElectronicInvoice).toBe(false)
		}
	)

	it("does not add the new marker to an existing stored snapshot", () => {
		const oldSnapshot = JSON.parse(JSON.stringify(buildDocumentSnapshot(source(), "invoice")))
		delete oldSnapshot.receipt.isElectronicInvoice
		const original = JSON.stringify(oldSnapshot)
		buildDocumentSnapshot(source(), "invoice")
		expect(JSON.stringify(oldSnapshot)).toBe(original)
		expect(oldSnapshot.receipt.isElectronicInvoice).toBeUndefined()
	})
})

it("keeps the provisional reference and device capture time alongside the server invoice number in archived snapshots", () => {
	const row = source()
	row.invoice.offline_reference = "OFF-20261128-153045123-B8D1B910CCF741CD926F52A376388E11"
	row.invoice.offline_created_at = "2026-11-28T15:30:45.123+08:00"
	const snapshot = buildDocumentSnapshot(row, "invoice")
	expect(JSON.parse(JSON.stringify(snapshot)).receipt).toMatchObject({
		documentNo: "000001",
		offlineReference: row.invoice.offline_reference,
		offlineCreatedAt: "2026-11-28T07:30:45.123Z",
	})
	delete row.invoice.offline_reference
	delete row.invoice.offline_created_at
	expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
		offlineReference: null,
		offlineCreatedAt: null,
	})
})

describe("saved discount line presentation facts", () => {
	it.each(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"])(
		"does not infer an unknown zero-value invoice header from today's %s directory",
		currentType => {
			const row = source()
			Object.assign(row.invoice, {
				seller_vat_registration_type: "vat",
				vatable_amount: "0.00",
				vat_exempt_amount: "0.00",
				zero_rated_amount: "0.00",
				output_vat_amount: "0.00",
				gross_amount: "0.00",
				net_amount: "0.00",
			})
			row.taxTypes = [currentType]
			row.lines = [
				{
					tax_type: null,
					description: "Unknown legacy zero line",
					quantity: "1",
					unit_price: "0.00",
					net_amount: "0.00",
					output_vat_amount: "0.00",
				},
			]
			const receipt = buildDocumentSnapshot(row, "invoice").receipt
			expect(receipt.taxTreatment).toBeUndefined()
			expect(receipt.lineItems?.[0]?.taxType).toBeNull()
		}
	)
	it("retains an all-zero mixed header only from explicit saved line treatments", () => {
		const row = source()
		Object.assign(row.invoice, {
			seller_vat_registration_type: "vat",
			vatable_amount: "0.00",
			vat_exempt_amount: "0.00",
			zero_rated_amount: "0.00",
			output_vat_amount: "0.00",
			gross_amount: "0.00",
			net_amount: "0.00",
		})
		row.taxTypes = ["out_of_scope"]
		row.lines = ["vatable", "vat_exempt"].map(tax_type => ({
			tax_type,
			quantity: "1",
			unit_price: "0.00",
			net_amount: "0.00",
			output_vat_amount: "0.00",
		}))
		expect(buildDocumentSnapshot(row, "invoice").receipt.taxTreatment).toBe("mixed")
	})
	it.each(["vatable", "zero_rated"] as const)(
		"keeps positive %s totals mixed with a zero-value saved exempt companion",
		tax_type => {
			const row = source()
			const total = tax_type === "vatable" ? "1120.00" : "200.00"
			Object.assign(row.invoice, {
				seller_vat_registration_type: "vat",
				gross_amount: total,
				net_amount: total,
				vatable_amount: tax_type === "vatable" ? "1000.00" : "0.00",
				output_vat_amount: tax_type === "vatable" ? "120.00" : "0.00",
				zero_rated_amount: tax_type === "zero_rated" ? "200.00" : "0.00",
				vat_exempt_amount: "0.00",
			})
			row.taxTypes = ["non_vat"]
			row.lines = [
				{ tax_type, quantity: "1", unit_price: total, net_amount: total },
				{ tax_type: "vat_exempt", quantity: "1", unit_price: "0.00", net_amount: "0.00" },
			]
			const receipt = buildDocumentSnapshot(row, "invoice").receipt
			expect(receipt.taxTreatment).toBe("mixed")
			expect(receipt).toMatchObject({
				vatableSales: Number(row.invoice.vatable_amount),
				outputVat: Number(row.invoice.output_vat_amount),
				vatZeroRatedSales: Number(row.invoice.zero_rated_amount),
				vatExemptSales: 0,
				netAmount: Number(total),
			})
			expect(receipt.lineItems?.map(line => line.taxType)).toEqual([tax_type, "vat_exempt"])
		}
	)
	it("retains saved mixed line tax treatments even when current company and tax-directory facts differ", () => {
		const row = source()
		Object.assign(row.invoice, {
			seller_vat_registration_type: "vat",
			gross_amount: "1820.00",
			discount_amount: "0.00",
			net_amount: "1820.00",
			vatable_amount: "1000.00",
			vat_exempt_amount: "500.00",
			zero_rated_amount: "200.00",
			output_vat_amount: "120.00",
		})
		row.company.business_tax_regime = "non_vat"
		row.taxTypes = ["out_of_scope"]
		const types = ["vatable", "vat_exempt", "zero_rated", "vatable", null, undefined]
		const amounts = ["1120.00", "500.00", "200.00", "0.00", "0.00", "0.00"]
		row.lines = types.map((tax_type, index) => ({
			tax_type,
			description: `Saved line ${index + 1}`,
			quantity: "1",
			unit_price: amounts[index],
			net_amount: amounts[index],
			discount_amount: "0.00",
			output_vat_amount: index === 0 ? "120.00" : "0.00",
			vat_inclusive: true,
		}))
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt.lineItems?.map(line => line.taxType)).toEqual([
			"vatable",
			"vat_exempt",
			"zero_rated",
			"vatable",
			null,
			null,
		])
		expect(snapshot.receipt).toMatchObject({
			vatableSales: 1000,
			vatExemptSales: 500,
			vatZeroRatedSales: 200,
			outputVat: 120,
			netAmount: 1820,
		})
		const saved = JSON.stringify(snapshot)
		row.lines[0]!.tax_type = "out_of_scope"
		row.taxTypes = ["non_vat"]
		expect(JSON.stringify(snapshot)).toBe(saved)
		expect(
			JSON.parse(saved).receipt.lineItems.map((line: { taxType: unknown }) => line.taxType)
		).toEqual(["vatable", "vat_exempt", "zero_rated", "vatable", null, null])
	})
	it.each([undefined, null, "mixed", "unknown_legacy"])(
		"preserves unknown saved type %s as null without inferring from VAT or a current directory",
		tax_type => {
			const row = source()
			row.taxTypes = ["vatable"]
			row.lines[0] = { ...row.lines[0], tax_type, output_vat_amount: "120.00" }
			expect(buildDocumentSnapshot(row, "invoice").receipt.lineItems?.[0]?.taxType).toBeNull()
		}
	)
	it.each(["vatable", "vat_exempt", "zero_rated", "non_vat", "out_of_scope"])(
		"keeps explicitly saved zero-value %s line identification",
		tax_type => {
			const row = source()
			row.lines = [
				{
					tax_type,
					description: "Explicit zero line",
					quantity: "1",
					unit_price: "0.00",
					net_amount: "0.00",
					output_vat_amount: "0.00",
				},
			]
			expect(buildDocumentSnapshot(row, "invoice").receipt.lineItems?.[0]).toMatchObject({
				taxType: tax_type,
				amount: 0,
			})
		}
	)
	it("retains explicit zeros and VAT-exclusive status without fabricating missing legacy facts", () => {
		const row = source()
		row.lines.push({
			description: "Saved explicit zero discount",
			quantity: "1",
			unit_price: "100.00",
			net_amount: "100.00",
			discount_amount: "0.00",
			output_vat_amount: "0.00",
			vat_inclusive: false,
		})
		const receipt = buildDocumentSnapshot(row, "invoice").receipt
		expect(receipt.lineItems?.[0]).toMatchObject({
			discountAmount: undefined,
			vatAmount: undefined,
			vatInclusive: undefined,
		})
		expect(receipt.lineItems?.[1]).toMatchObject({
			discountAmount: 0,
			vatAmount: 0,
			vatInclusive: false,
		})
		const saved = JSON.stringify(receipt)
		row.lines[1]!.discount_amount = "99.00"
		expect(JSON.stringify(receipt)).toBe(saved)
	})
	it.each([true, false])(
		"prints separate ordinary and statutory discounts from an archived VAT-inclusive=%s companion line",
		vatInclusive => {
			const benefit = {
				rate: "0.20",
				vatTreatment: "preserve_original_vat",
				discountBasis: "net_of_vat",
				eligibleGrossAmount: "1120.00",
			} as const
			const row = policySource(benefit, "naac_20", "national_athlete_coach")
			const result = calculateInvoiceAmounts({
				lines: [
					{
						quantity: "1",
						unitPrice: "1120.00",
						discountAmount: "0.00",
						taxType: "vatable",
						taxRate: "0.12",
						vatInclusive: true,
						statutoryBenefit: benefit,
					},
					{
						quantity: "1",
						unitPrice: vatInclusive ? "1120.00" : "1000.00",
						discountAmount: vatInclusive ? "112.00" : "100.00",
						taxType: "vatable",
						taxRate: "0.12",
						vatInclusive,
					},
				],
			})
			Object.assign(row.invoice, {
				gross_amount: result.grossAmount,
				discount_amount: result.lineDiscount,
				sc_pwd_discount: result.scPwdDiscount,
				net_amount: result.netAmount,
				vatable_amount: result.vatableSales,
				output_vat_amount: result.vatAmount,
			})
			row.lines = result.lines.map((line, index) => ({
				description: `Saved line ${index + 1}`,
				quantity: line.quantity,
				unit_price: line.unitPrice,
				discount_amount: line.discountAmount,
				net_amount: line.netAmount,
				output_vat_amount: line.vatAmount,
				tax_type: line.taxType,
				vat_inclusive: line.vatInclusive,
			}))
			const snapshot = JSON.parse(JSON.stringify(buildDocumentSnapshot(row, "invoice")))
			row.company.business_tax_regime = "non_vat"
			const html = buildReceiptDocumentMarkup(snapshot.receipt, snapshot.template)
			expect(html).toContain(
				`Regular discount (10%, ${vatInclusive ? "VAT-inclusive" : "VAT-exclusive"})</th><td>${vatInclusive ? "112.00" : "100.00"}</td>`
			)
			expect(html).toContain(
				"Less: Regular discount (10%)<br /><small>(net of VAT)</small></th><td>100.00</td>"
			)
			expect(html).toContain(
				"Less: Statutory discount<br /><small>(net of VAT)</small></th><td>200.00</td>"
			)
			expect(html).toContain("TOTAL AMOUNT DUE</th><td>1,928.00</td>")
			expect(snapshot.receipt.netAmount).toBe(1928)
		}
	)
})

function fullyExemptSource(taxTypes: Array<string | null> = ["vat_exempt"]): SnapshotSource {
	const row = source()
	row.invoice.seller_vat_registration_type = "non_vat"
	Object.assign(row.invoice, {
		vatable_amount: "0.00",
		output_vat_amount: "0.00",
		zero_rated_amount: "0.00",
	})
	row.lines = taxTypes.map((taxType, index) => ({
		description: `Saved exempt line ${index + 1}`,
		quantity: "1",
		unit_price: "1000.00",
		net_amount: "1000.00",
		output_vat_amount: "0.00",
		tax_type: taxType,
	}))
	return row
}

function nonVatBreakdownSource(): SnapshotSource {
	const row = source()
	Object.assign(row.invoice, {
		seller_vat_registration_type: "non_vat",
		gross_amount: "1120.00",
		net_amount: "1120.00",
		balance_due: "820.00",
		vatable_amount: "0.00",
		output_vat_amount: "0.00",
		zero_rated_amount: "0.00",
		vat_exempt_amount: "1120.00",
	})
	row.lines = [
		{
			description: "Saved SSPT sale",
			quantity: "1",
			unit_price: "1000.00",
			net_amount: "1000.00",
			tax_type: "non_vat",
			output_vat_amount: "0.00",
		},
		{
			description: "Saved exempt sale",
			quantity: "1",
			unit_price: "120.00",
			net_amount: "120.00",
			tax_type: "vat_exempt",
			output_vat_amount: "0.00",
		},
	]
	return row
}

function statutoryDiscountSource(): SnapshotSource {
	const row = source()
	Object.assign(row.invoice, {
		seller_vat_registration_type: "vat",
		gross_amount: "1120.00",
		discount_amount: "320.00",
		sc_pwd_discount: "200.00",
		net_amount: "800.00",
		balance_due: "500.00",
		vatable_amount: "0.00",
		output_vat_amount: "0.00",
		vat_exempt_amount: "800.00",
		zero_rated_amount: "0.00",
		osca_pwd_id_no: "VERIFIED-SAVED-PWD-00001",
		statutory_discount_breakdown: [
			{
				lineNo: 1,
				description: "Saved eligible item",
				discountRate: "0.20",
				discountBase: "1000.00",
				discountAmount: "200.00",
				vatExemptionRate: "0.12",
				vatExemptionAmount: "120.00",
			},
		],
	})
	row.lines = [
		{
			description: "Saved eligible item",
			quantity: "1",
			unit_price: "1120.00",
			discount_amount: "320.00",
			net_amount: "800.00",
			output_vat_amount: "0.00",
			tax_type: "vat_exempt",
			vat_inclusive: true,
		},
	]
	return row
}

const policyCases = [
	[
		"naac_20",
		"national_athlete_coach",
		"0.20",
		"preserve_original_vat",
		"net_of_vat",
		920,
		120,
		1000,
		200,
	],
	[
		"bnpc_general_5",
		"senior_citizen",
		"0.05",
		"discounted_vat",
		"retail_price",
		1064,
		114,
		950,
		56,
	],
	["sc_pwd_20", "pwd", "0.20", "exempt", "net_of_vat", 800, 0, 0, 200],
	["solo_parent_child_goods_10", "solo_parent", "0.10", "exempt", "net_of_vat", 900, 0, 0, 100],
	["mov_20", "medal_of_valor_awardee", "0.20", "discounted_vat", "retail_price", 896, 96, 800, 224],
] as const

function policySource(
	benefit: StatutoryLineBenefit,
	policyCode: string,
	beneficiaryType: string,
	mixed = false
): SnapshotSource {
	const original = {
		quantity: "1",
		unitPrice: "1120.00",
		discountAmount: "0.00",
		taxType: "vatable" as const,
		taxRate: "0.12",
		vatInclusive: true,
	}
	const result = calculateInvoiceAmounts({
		lines: [
			{ ...original, statutoryBenefit: benefit },
			...(mixed
				? [
						original,
						{ ...original, unitPrice: "200.00", taxType: "zero_rated" as const, taxRate: "0.00" },
					]
				: []),
		],
	})
	if (!result.isComplete || !result.lines[0]?.benefit)
		throw new Error("Invalid synthetic policy fixture")
	const row = source()
	Object.assign(row.invoice, {
		seller_vat_registration_type: "vat",
		beneficiary_id_type: beneficiaryType,
		beneficiary_id_no: "SAVED-POLICY-ID-00001",
		osca_pwd_id_no: "",
		gross_amount: result.grossAmount,
		discount_amount: result.lineDiscount,
		sc_pwd_discount: result.scPwdDiscount,
		net_amount: result.netAmount,
		balance_due: result.netAmount,
		vatable_amount: result.vatableSales,
		output_vat_amount: result.vatAmount,
		vat_exempt_amount: result.vatExemptSales,
		zero_rated_amount: result.vatZeroRatedSales,
		statutory_discount_breakdown: [
			{
				lineNo: 1,
				description: "Saved classified item",
				...result.lines[0].benefit,
				policyCode,
				policyVersion: "2026-11-28",
				beneficiaryType,
				categoryCodes: [policyCode],
				...(policyCode.startsWith("bnpc_")
					? { capEligibleAmount: benefit.eligibleGrossAmount }
					: {}),
			},
		],
	})
	row.lines = result.lines.map((line, index) => ({
		description: index === 0 ? "Saved classified item" : "Ordinary companion item",
		quantity: line.quantity,
		unit_price: line.unitPrice,
		discount_amount: line.discountAmount,
		net_amount: line.netAmount,
		output_vat_amount: line.vatAmount,
		tax_type: line.taxType,
		vat_inclusive: line.vatInclusive,
	}))
	return row
}

describe("recorded item-level policy proof replay", () => {
	it.each(policyCases)(
		"replays saved %s amounts without current catalogue or beneficiary re-evaluation",
		(code, type, rate, vatTreatment, discountBasis, total, vat, vatable, discount) => {
			const row = policySource(
				{ rate, vatTreatment, discountBasis, eligibleGrossAmount: "1120.00" },
				code,
				type
			)
			row.company.business_tax_regime = "non_vat"
			row.taxTypes = ["out_of_scope"]
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt).toMatchObject({
				calculationComplete: true,
				totalSalesVatInclusive: 1120,
				lessVat: 120,
				amountNetOfVat: 1000,
				statutoryDiscountAmount: discount,
				netAmount: total,
				totalAmountDue: total,
				outputVat: vat,
				vatableSales: vatable,
			})
			expect(snapshot.receipt.statutoryDiscountBreakdown?.[0]).toMatchObject({
				policyCode: code,
				discountRate: String(Number(rate)),
				vatTreatment,
				discountBasis,
			})
			expect(snapshot.receipt.oscaPwdIdNo).toBe("")
		}
	)
	it("combines saved exempt benefit and ordinary taxable/zero-rated companion lines without changing buckets", () => {
		const row = policySource(
			{
				rate: "0.20",
				vatTreatment: "exempt",
				discountBasis: "net_of_vat",
				eligibleGrossAmount: "1120.00",
			},
			"sc_pwd_20",
			"pwd",
			true
		)
		expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 2440,
			lessVat: 240,
			amountNetOfVat: 2200,
			statutoryDiscountAmount: 200,
			netAmount: 2120,
			outputVat: 120,
			vatableSales: 1000,
			vatExemptSales: 800,
			vatZeroRatedSales: 200,
			taxTreatment: "mixed",
		})
		const snapshot = buildDocumentSnapshot(row, "invoice")
		const exported = JSON.parse(
			buildInvoiceSalesData(snapshot, {
				companyId: snapshot.receipt.companyId,
				documentNumber: snapshot.receipt.documentNo,
				documentId: "fa621c2b-4383-4d52-9898-5eb5d55a9e32",
			}).toString("utf8")
		)
		expect(exported).toMatchObject({
			invoice: { taxTreatment: "mixed" },
			totals: {
				netAmount: "2120.00",
				outputVat: "120.00",
				vatableSales: "1000.00",
				vatExemptSales: "800.00",
				zeroRatedSales: "200.00",
				statutoryDiscountAmount: "200.00",
			},
		})
	})
	it("rejects replay of contradictory saved policy facts while preserving recorded financial totals", () => {
		const row = policySource(
			{
				rate: "0.20",
				vatTreatment: "preserve_original_vat",
				discountBasis: "net_of_vat",
				eligibleGrossAmount: "1120.00",
			},
			"naac_20",
			"national_athlete_coach"
		)
		row.invoice.statutory_discount_breakdown[0].outputVat = "96.00"
		const receipt = buildDocumentSnapshot(row, "invoice").receipt
		expect(receipt.calculationComplete).toBeUndefined()
		expect(receipt.lessVat).toBeUndefined()
		expect(receipt).toMatchObject({ netAmount: 920, outputVat: 120, totalAmountDue: 920 })
	})
})

describe("saved statutory discount and original VAT evidence", () => {
	it("copies the saved rate/amount facts and derives the original base without repricing", () => {
		const row = statutoryDiscountSource()
		row.company.business_tax_regime = "non_vat"
		row.taxTypes = ["vatable"]
		const receipt = buildDocumentSnapshot(row, "invoice").receipt
		expect(receipt).toMatchObject({
			calculationComplete: true,
			totalSalesVatInclusive: 1120,
			lessVat: 120,
			amountNetOfVat: 1000,
			discountBase: 200,
			statutoryDiscountAmount: 200,
			discountAmount: 320,
			netAmount: 800,
			totalAmountDue: 800,
			outputVat: 0,
			sellerVatRegistrationType: "vat",
			taxTreatment: "vat_exempt",
		})
		expect(receipt.statutoryDiscountBreakdown).toEqual(row.invoice.statutory_discount_breakdown)
		row.invoice.statutory_discount_breakdown[0].vatExemptionRate = "0.99"
		expect(receipt.statutoryDiscountBreakdown?.[0]?.vatExemptionRate).toBe("0.12")
	})

	it("derives a verified legacy amount breakdown without inventing its VAT rate", () => {
		const row = statutoryDiscountSource()
		delete row.invoice.statutory_discount_breakdown
		const receipt = buildDocumentSnapshot(row, "invoice").receipt
		expect(receipt).toMatchObject({
			calculationComplete: true,
			amountNetOfVat: 1000,
			lessVat: 120,
			statutoryDiscountAmount: 200,
			netAmount: 800,
		})
		expect(receipt.statutoryDiscountBreakdown).toBeNull()
	})

	it.each(["missing saved beneficiary evidence", "amount mismatch"])(
		"omits an unverified legacy summary: %s",
		reason => {
			const row = statutoryDiscountSource()
			delete row.invoice.statutory_discount_breakdown
			if (reason === "amount mismatch") row.invoice.net_amount = "799.99"
			else row.invoice.osca_pwd_id_no = ""
			const receipt = buildDocumentSnapshot(row, "invoice").receipt
			expect(receipt.calculationComplete).toBeUndefined()
			expect(receipt.lessVat).toBeUndefined()
			expect(receipt.statutoryDiscountAmount).toBeUndefined()
			expect(receipt.statutoryDiscountBreakdown).toBeNull()
		}
	)

	it.each(["payment-receipt", "refund-receipt"] as const)(
		"retains source evidence on %s without reducing the payment again",
		kind => {
			const row = statutoryDiscountSource()
			if (kind === "refund-receipt") {
				row.payment!.status = "refund"
				row.payment!.amount = "-300.00"
			}
			const receipt = buildDocumentSnapshot(row, kind).receipt
			expect(receipt.statutoryDiscountBreakdown).toEqual(row.invoice.statutory_discount_breakdown)
			expect(receipt).toMatchObject({
				netAmount: 300,
				totalAmountDue: 300,
				discountAmount: 0,
				scPwdDiscount: 0,
				outputVat: 0,
			})
		}
	)
})

describe("saved Non-VAT SSPT and exempt sales buckets", () => {
	it("uses saved line treatment and net amounts after tax-directory changes", () => {
		const row = nonVatBreakdownSource()
		row.company.business_tax_regime = "vat"
		row.taxTypes = ["vatable"]
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt).toMatchObject({
			sellerVatRegistrationType: "non_vat",
			nonVatSales: 1000,
			exemptSales: 120,
			netAmount: 1120,
			outputVat: 0,
		})
		const saved = JSON.stringify(snapshot)
		row.lines[0]!.net_amount = "9000.00"
		row.lines[1]!.tax_type = "non_vat"
		expect(JSON.stringify(snapshot)).toBe(saved)
	})

	it("uses discounted line net amounts without subtracting discounts twice", () => {
		const row = nonVatBreakdownSource()
		Object.assign(row.invoice, { gross_amount: "1200.00", discount_amount: "80.00" })
		Object.assign(row.lines[0]!, { unit_price: "1050.00", discount_amount: "50.00" })
		Object.assign(row.lines[1]!, { unit_price: "150.00", discount_amount: "30.00" })
		expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
			nonVatSales: 1000,
			exemptSales: 120,
			discountAmount: 80,
			netAmount: 1120,
			totalAmountDue: 1120,
			outputVat: 0,
		})
	})

	it.each([
		["non_vat", 1120, 0],
		["vat_exempt", 0, 1120],
		["out_of_scope", 0, 1120],
	] as const)(
		"keeps the absent bucket explicitly zero for a saved %s invoice",
		(taxType, nonVatSales, exemptSales) => {
			const row = nonVatBreakdownSource()
			row.lines = [
				{ ...row.lines[0], tax_type: taxType, net_amount: "1120.00", unit_price: "1120.00" },
			]
			expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
				nonVatSales,
				exemptSales,
			})
		}
	)

	it("sums saved cents without floating-point drift", () => {
		const row = nonVatBreakdownSource()
		Object.assign(row.invoice, {
			gross_amount: "0.60",
			net_amount: "0.60",
			vat_exempt_amount: "0.60",
		})
		row.lines = [
			{ ...row.lines[0], net_amount: "0.10" },
			{ ...row.lines[0], net_amount: "0.20" },
			{ ...row.lines[1], net_amount: "0.30" },
		]
		expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
			nonVatSales: 0.3,
			exemptSales: 0.3,
		})
	})

	it("keeps source buckets on a payment without replacing the payment total", () => {
		const snapshot = buildDocumentSnapshot(nonVatBreakdownSource(), "payment-receipt")
		expect(snapshot.receipt).toMatchObject({
			nonVatSales: 1000,
			exemptSales: 120,
			netAmount: 300,
			totalAmountDue: 300,
		})
	})

	it.each([null, "vatable", "zero_rated"])(
		"does not invent a split when a saved line classification is %s",
		taxType => {
			const row = nonVatBreakdownSource()
			row.lines[1]!.tax_type = taxType
			row.taxTypes = ["non_vat", "vat_exempt"]
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.nonVatSales).toBeUndefined()
			expect(snapshot.receipt.exemptSales).toBeUndefined()
		}
	)

	it.each([null, undefined, "bad", "-1.00", "0.001"])(
		"does not invent a split for invalid saved net amount %s",
		netAmount => {
			const row = nonVatBreakdownSource()
			row.lines[1]!.net_amount = netAmount
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.nonVatSales).toBeUndefined()
			expect(snapshot.receipt.exemptSales).toBeUndefined()
		}
	)

	it.each(["vatable_amount", "output_vat_amount", "zero_rated_amount"])(
		"rejects a contradictory positive saved %s",
		field => {
			const row = nonVatBreakdownSource()
			row.invoice[field] = "1.00"
			const snapshot = buildDocumentSnapshot(row, "invoice")
			expect(snapshot.receipt.nonVatSales).toBeUndefined()
			expect(snapshot.receipt.exemptSales).toBeUndefined()
		}
	)

	it("does not derive legacy buckets from only the company's current Non-VAT registration", () => {
		const row = nonVatBreakdownSource()
		delete row.invoice.seller_vat_registration_type
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt.nonVatSales).toBeUndefined()
		expect(snapshot.receipt.exemptSales).toBeUndefined()
	})

	it("does not split line totals that disagree with the saved invoice net amount", () => {
		const row = nonVatBreakdownSource()
		row.invoice.net_amount = "999.99"
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt.nonVatSales).toBeUndefined()
		expect(snapshot.receipt.exemptSales).toBeUndefined()
		expect(snapshot.receipt.netAmount).toBe(999.99)
	})

	it("rejects positive VAT saved on a supposedly Non-VAT line", () => {
		const row = nonVatBreakdownSource()
		row.lines[0]!.output_vat_amount = "1.00"
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt.nonVatSales).toBeUndefined()
		expect(snapshot.receipt.exemptSales).toBeUndefined()
	})
})

describe("saved creditable withholding tax amounts", () => {
	it.each(["vat", "non_vat"])(
		"deducts saved CWT once from the %s invoice net amount",
		registration => {
			const row = nonVatBreakdownSource()
			row.invoice.seller_vat_registration_type = registration
			row.invoice.withholding_tax = "20.00"
			if (registration === "vat") {
				Object.assign(row.invoice, {
					vatable_amount: "1000.00",
					output_vat_amount: "120.00",
					vat_exempt_amount: "0.00",
				})
				row.lines = [
					{
						description: "VAT-inclusive sale",
						quantity: "1",
						unit_price: "1120.00",
						net_amount: "1120.00",
						output_vat_amount: "120.00",
						tax_type: "vatable",
						vat_inclusive: true,
					},
				]
			}
			expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
				netAmount: 1120,
				withholdingTax: 20,
				totalAmountDue: 1100,
			})
		}
	)

	it("does not apply stored statutory discount and VAT metadata to net a second time", () => {
		const row = nonVatBreakdownSource()
		Object.assign(row.invoice, {
			seller_vat_registration_type: "vat",
			withholding_tax: "20.00",
			sc_pwd_discount: "50.00",
			additional_vat: "120.00",
			output_vat_amount: "120.00",
			gross_amount: "1170.00",
			discount_amount: "50.00",
			vatable_amount: "1000.00",
			vat_exempt_amount: "0.00",
		})
		row.lines = [
			{
				description: "VAT-inclusive sale",
				quantity: "1",
				unit_price: "1120.00",
				net_amount: "1120.00",
				output_vat_amount: "120.00",
				tax_type: "vatable",
				vat_inclusive: true,
			},
			{
				description: "Fully discounted exempt sale",
				quantity: "1",
				unit_price: "50.00",
				discount_amount: "50.00",
				net_amount: "0.00",
				output_vat_amount: "0.00",
				tax_type: "vat_exempt",
			},
		]
		expect(buildDocumentSnapshot(row, "invoice").receipt).toMatchObject({
			netAmount: 1120,
			scPwdDiscount: 50,
			withholdingTax: 20,
			totalAmountDue: 1100,
		})
	})

	it("subtracts CWT using integer cents", () => {
		const row = source()
		Object.assign(row.invoice, {
			gross_amount: "0.30",
			net_amount: "0.30",
			withholding_tax: "0.10",
			amount_paid: "0.00",
			balance_due: "0.20",
		})
		Object.assign(row.lines[0]!, { unit_price: "0.30", net_amount: "0.30" })
		expect(buildDocumentSnapshot(row, "invoice").receipt.totalAmountDue).toBe(0.2)
	})

	it.each(["payment-receipt", "refund-receipt"] as const)(
		"does not deduct invoice CWT again from the %s amount",
		kind => {
			const row = nonVatBreakdownSource()
			row.invoice.withholding_tax = "20.00"
			if (kind === "refund-receipt")
				row.payment = { ...row.payment, status: "refund", amount: "-300.00" }
			expect(buildDocumentSnapshot(row, kind).receipt).toMatchObject({
				netAmount: 300,
				totalAmountDue: 300,
				withholdingTax: 0,
			})
		}
	)
})

describe("saved VAT and percentage-tax exemption", () => {
	it.each([
		{ taxTypes: ["vat_exempt"] },
		{ taxTypes: ["out_of_scope"] },
		{ taxTypes: ["vat_exempt", "out_of_scope"] },
	])(
		"retains the complete $taxTypes exemption on invoice, payment and refund snapshots",
		({ taxTypes }) => {
			for (const kind of ["invoice", "payment-receipt", "refund-receipt"] as const) {
				const row = fullyExemptSource(taxTypes)
				// A later directory configuration cannot replace saved registration or line treatment.
				row.company.business_tax_regime = "vat"
				row.taxTypes = ["vatable"]
				if (kind === "refund-receipt")
					row.payment = { ...row.payment, amount: "-300.00", status: "refund" }
				const snapshot = buildDocumentSnapshot(row, kind)
				expect(snapshot.receipt.sellerVatRegistrationType).toBe("non_vat")
				expect(snapshot.receipt.vatAndPercentageTaxExempt).toBe(true)
				expect(snapshot.receipt.netAmount).toBe(kind === "invoice" ? 1000 : 300)
				expect(snapshot.receipt.outputVat).toBe(0)
				expect(snapshot.receipt.vatableSales).toBe(0)
			}
		}
	)

	it.each([
		["ordinary percentage-tax sale", ["non_vat"]],
		["percentage-tax sale mixed with exemption", ["non_vat", "vat_exempt"]],
		["unclassified line", [null]],
		["partly unclassified invoice", ["vat_exempt", null]],
		["VAT line", ["vatable"]],
		["zero-rated VAT line", ["zero_rated"]],
	] as const)("does not mark %s as exempt from both taxes", (_label, taxTypes) => {
		const row = fullyExemptSource([...taxTypes])
		row.taxTypes = ["vat_exempt"]
		expect(buildDocumentSnapshot(row, "invoice").receipt.vatAndPercentageTaxExempt).not.toBe(true)
	})

	it.each(["vatable_amount", "output_vat_amount", "zero_rated_amount"])(
		"rejects a contradictory positive saved %s",
		field => {
			const row = fullyExemptSource()
			row.invoice[field] = "1.00"
			expect(buildDocumentSnapshot(row, "invoice").receipt.vatAndPercentageTaxExempt).not.toBe(true)
		}
	)

	it("rejects a positive per-line VAT amount", () => {
		const row = fullyExemptSource()
		row.lines[0]!.output_vat_amount = "1.00"
		expect(buildDocumentSnapshot(row, "invoice").receipt.vatAndPercentageTaxExempt).not.toBe(true)
	})

	it.each([null, "vat", "unconfigured"])(
		"does not infer both-tax exemption from the company's current Non-VAT status when saved registration is %s",
		registration => {
			const row = fullyExemptSource()
			row.invoice.seller_vat_registration_type = registration
			expect(buildDocumentSnapshot(row, "invoice").receipt.vatAndPercentageTaxExempt).not.toBe(true)
		}
	)

	it("requires an actual classified invoice line", () => {
		const row = fullyExemptSource()
		row.lines = []
		expect(buildDocumentSnapshot(row, "invoice").receipt.vatAndPercentageTaxExempt).not.toBe(true)
	})
})

describe("saved beneficiary identity metadata", () => {
	it.each([
		"senior_citizen",
		"pwd",
		"national_athlete_coach",
		"solo_parent",
		"medal_of_valor_awardee",
		"medal_of_valor_dependent",
	])("preserves the saved %s ID without inferring a discount", beneficiaryIdType => {
		const row = source()
		row.invoice.beneficiary_id_type = beneficiaryIdType
		row.invoice.beneficiary_id_no = "00004567-TEST"
		const snapshot = buildDocumentSnapshot(row, "invoice")
		expect(snapshot.receipt).toMatchObject({
			beneficiaryIdType,
			beneficiaryIdNo: "00004567-TEST",
			oscaPwdIdNo: "",
			netAmount: 1000,
			discountAmount: 0,
			scPwdDiscount: 0,
			outputVat: 0,
		})
		expect(snapshot.receipt.discountDetails).toEqual([])
		const saved = JSON.stringify(snapshot)
		row.invoice.beneficiary_id_no = "CHANGED-LATER"
		row.invoice.beneficiary_id_type = "pwd"
		expect(JSON.stringify(snapshot)).toBe(saved)
	})

	it.each(["payment-receipt", "refund-receipt"] as const)(
		"retains saved identity fields on later %s snapshots",
		kind => {
			const row = source()
			row.invoice.beneficiary_id_type = "medal_of_valor_dependent"
			row.invoice.beneficiary_id_no = "SAVED-DEPENDENT-0001"
			if (kind === "refund-receipt")
				row.payment = { ...row.payment, status: "refund", amount: "-300.00" }
			expect(buildDocumentSnapshot(row, kind).receipt).toMatchObject({
				beneficiaryIdType: "medal_of_valor_dependent",
				beneficiaryIdNo: "SAVED-DEPENDENT-0001",
				netAmount: 300,
			})
		}
	)

	it("keeps an unknown historical ID type for generic presentation without guessing from its number", () => {
		const row = source()
		row.invoice.record_origin = "historical"
		row.invoice.beneficiary_id_type = "legacy_other"
		row.invoice.beneficiary_id_no = "PWD-LOOKING-BUT-UNTYPED"
		expect(buildDocumentSnapshot(row, "payment-receipt").receipt).toMatchObject({
			beneficiaryIdType: "legacy_other",
			beneficiaryIdNo: "PWD-LOOKING-BUT-UNTYPED",
			oscaPwdIdNo: "",
		})
	})

	it("preserves the legacy OSCA/SC/PWD field without assigning a new category", () => {
		const row = source()
		row.invoice.osca_pwd_id_no = "LEGACY-SAVED-0001"
		const receipt = buildDocumentSnapshot(row, "invoice").receipt
		expect(receipt.oscaPwdIdNo).toBe("LEGACY-SAVED-0001")
		expect(receipt.beneficiaryIdType).toBeNull()
		expect(receipt.beneficiaryIdNo).toBe("")
	})

	it.each(["senior_citizen", "pwd", "national_athlete_coach", "solo_parent"])(
		"retains a saved %s discount ID independently of the primary ID metadata",
		discountType => {
			const row = source()
			Object.assign(row.invoice, { gross_amount: "1005.00", discount_amount: "5.00" })
			Object.assign(row.lines[0]!, { unit_price: "1005.00", discount_amount: "5.00" })
			row.discounts = [
				{
					discount_type: discountType,
					beneficiary_name: "Saved Beneficiary",
					beneficiary_id_no: "SAVED-DISCOUNT-ID",
					rate: "0.005",
					amount: "5.00",
					vat_impact_amount: "0.00",
				},
			]
			const receipt = buildDocumentSnapshot(row, "invoice").receipt
			expect(receipt.discountDetails?.[0]).toMatchObject({
				discountType,
				beneficiaryIdNo: "SAVED-DISCOUNT-ID",
				beneficiaryName: "Saved Beneficiary",
			})
			expect(receipt.beneficiaryIdType).toBeNull()
			expect(receipt.beneficiaryIdNo).toBe("")
			expect(receipt.netAmount).toBe(1000)
		}
	)
})

describe("immutable transaction document snapshots", () => {
	it("keeps invoice identity and total after payment", () => {
		const snapshot = buildDocumentSnapshot(source(), "invoice")
		expect(snapshot.receipt.documentNo).toBe("000001")
		expect(snapshot.receipt.documentLabel).toBe("Sales Invoice")
		expect(snapshot.receipt.netAmount).toBe(1000)
		expect(snapshot.receipt.amountPaid).toBe(300)
		expect(snapshot.template.sellerRegisteredName).toBe("Actual Trading Inc")
	})
	it("keeps a saved acknowledgement receipt title on the payment snapshot", () => {
		const row = source()
		row.template = { ...row.template, document_title: "Acknowledgement Receipt" }
		const snapshot = buildDocumentSnapshot(row, "payment-receipt")
		expect(snapshot.template.documentTitle).toBe("Acknowledgement Receipt")
		expect(snapshot.receipt.documentLabel).toBe("Acknowledgement Receipt")
		expect(snapshot.template.templateType).toBe("payment_receipt")
	})
	it("uses Official Receipt when a saved payment template still has the old Payment Receipt title", () => {
		const row = source()
		row.template = { ...row.template, document_title: "Payment Receipt" }
		const snapshot = buildDocumentSnapshot(row, "payment-receipt")
		expect(snapshot.template.documentTitle).toBe("Official Receipt")
		expect(snapshot.receipt.documentLabel).toBe("Official Receipt")
	})
	it("captures only this partial payment with its own number and historical balance", () => {
		const snapshot = buildDocumentSnapshot(source(), "payment-receipt")
		expect(snapshot.template.templateType).toBe("payment_receipt")
		expect(snapshot.receipt.documentNo).toBe("PAY-2026-000007")
		expect(snapshot.receipt.documentNo).not.toBe("000001")
		expect(snapshot.receipt.netAmount).toBe(300)
		expect(snapshot.receipt.totalAmountDue).toBe(300)
		expect(snapshot.payment).toMatchObject({
			amount: "300.00",
			balanceBefore: "1000.00",
			balanceAfter: "700.00",
			amountTendered: "500.00",
		})
		expect(snapshot.template.footerHtml).toContain("Invoice remains partially unpaid")
		const original = JSON.stringify(snapshot)
		const changed = source()
		changed.invoice.balance_due = "0.00"
		changed.company.legal_name = "Renamed"
		expect(JSON.stringify(snapshot)).toBe(original)
	})
	it("creates a separate refund document without changing the original receipt", () => {
		const original = source()
		original.payment = { ...original.payment, amount: "-300.00", status: "refund", id: 8 }
		original.invoice.balance_due = "1000.00"
		const snapshot = buildDocumentSnapshot(original, "refund-receipt")
		expect(snapshot.receipt.documentLabel).toBe("Refund Receipt")
		expect(snapshot.payment).toMatchObject({
			amount: "-300.00",
			balanceBefore: "700.00",
			balanceAfter: "1000.00",
		})
		expect(snapshot.receipt.netAmount).toBe(300)
		expect(snapshot.template.footerHtml).toContain("original payment receipt is retained")
		expect(() => buildDocumentSnapshot(original, "payment-receipt")).toThrow(
			"DOCUMENT_PAYMENT_KIND_INVALID"
		)
	})
	it("adds decimal money without losing cents beyond JS Number precision", () => {
		expect(addMoney("900719925474099.91", "0.09")).toBe("900719925474100.00")
		expect(addMoney("10.00", "-2.05")).toBe("7.95")
		expect(() => addMoney("NaN", "0")).toThrow("DOCUMENT_MONEY_INVALID")
	})
})

it("retains a VAT-exclusive 100 plus 12 invoice and its captured discounts/permit facts", () => {
	const row = source()
	row.invoice = {
		...row.invoice,
		net_amount: "112.00",
		gross_amount: "100.00",
		output_vat_amount: "12.00",
		sc_pwd_discount: "5.00",
		withholding_tax: "2.00",
		additional_vat: "1.00",
	}
	row.company.business_tax_regime = "vat"
	row.lines = [
		{
			description: "Tax-exclusive service",
			quantity: "1",
			unit_price: "100.00",
			net_amount: "112.00",
			output_vat_amount: "12.00",
			vat_inclusive: false,
		},
	]
	row.taxTypes = ["vatable"]
	row.discounts = [
		{
			discount_type: "manual",
			amount: "5.00",
			rate: "5",
			vat_impact_amount: "0.00",
			beneficiary_name: "Named customer",
		},
	]
	row.series = { ptu_no: "PTU-SNAPSHOT", start_no: 1, end_no: 1000 }
	const snapshot = buildDocumentSnapshot(row, "invoice")
	expect(snapshot.receipt.grossAmount).toBe(112)
	expect(snapshot.receipt.outputVat).toBe(12)
	expect(snapshot.receipt.netAmount).toBe(112)
	expect(snapshot.receipt.totalAmountDue).toBe(110)
	expect(snapshot.receipt.taxTreatment).toBe("vatable")
	expect(snapshot.receipt.discountDetails?.[0]).toMatchObject({
		amount: 5,
		beneficiaryName: "Named customer",
	})
	expect(snapshot.receipt.ptuNo).toBe("PTU-SNAPSHOT")
})

it("keeps the historical source customer and registration on a later receipt without directory placeholders", () => {
	const original = source()
	Object.assign(original.invoice, {
		record_origin: "historical",
		source_customer_name: "Verified Historical Client",
		source_customer_tin: null,
		source_customer_address: null,
		seller_vat_registration_type: "vat",
	})
	original.customer = {
		name: "Changed directory name",
		tin: "Invented later",
		address: "Invented later",
	}
	const snapshot = buildDocumentSnapshot(original, "payment-receipt")
	expect(snapshot.receipt).toMatchObject({
		customerName: "Verified Historical Client",
		customerTin: "",
		customerAddress: "",
		sellerVatRegistrationType: "vat",
	})
})
