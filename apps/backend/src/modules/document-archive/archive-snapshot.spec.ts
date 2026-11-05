import { addMoney, buildDocumentSnapshot, type SnapshotSource } from "./archive-snapshot"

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
describe("immutable transaction document snapshots", () => {
	it("keeps invoice identity and total after payment", () => {
		const snapshot = buildDocumentSnapshot(source(), "invoice")
		expect(snapshot.receipt.documentNo).toBe("000001")
		expect(snapshot.receipt.documentLabel).toBe("Sales Invoice")
		expect(snapshot.receipt.netAmount).toBe(1000)
		expect(snapshot.receipt.amountPaid).toBe(300)
		expect(snapshot.template.sellerRegisteredName).toBe("Actual Trading Inc")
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
	expect(snapshot.receipt.totalAmountDue).toBe(106)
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
