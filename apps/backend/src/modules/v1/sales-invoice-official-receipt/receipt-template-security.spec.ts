import {
	buildReceiptDocumentMarkup,
	DEFAULT_RECEIPT_TEMPLATE,
	sanitizeReceiptTemplate,
} from "@repo/contracts/receipt-template"

const receipt = {
	documentNo: "SI-1",
	companyId: "company-a",
	branchId: "",
	terminalId: "",
	customerName: "Buyer",
	transactionDate: "2026-01-01",
	salesType: "cash",
	description: "Service",
	quantity: 1,
	unitPrice: 1,
	grossAmount: 1,
	discountAmount: 0,
	vatableSales: 1,
	outputVat: 0,
	netAmount: 1,
} as const

describe("receipt HTML sinks", () => {
	it.each([
		"<img src=x onerror=window.pwned=1>",
		"<svg onload='window.pwned=1'></svg>",
		'<iframe srcdoc="<script>window.pwned=1</script>"></iframe>',
		'<a href="javascript:window.pwned=1">click</a>',
		"<scr<script>ipt>alert(1)</scr</script>ipt>",
	])("encodes historical and new footers as plain text: %s", payload => {
		for (const templateType of ["vat_invoice", "payment_receipt"] as const) {
			const markup = buildReceiptDocumentMarkup(receipt, {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				footerHtml: payload,
			})
			expect(markup).not.toContain(payload)
			expect(markup).toContain("&lt;")
			expect(markup).not.toMatch(
				/<\s*(?:img|svg|iframe|script|a)\b[^>]*(?:onerror|onload|srcdoc|javascript:)/i
			)
		}
	})
	it("preserves plain footer text and line breaks without double escaping", () => {
		const template = sanitizeReceiptTemplate({ footerHtml: "Thank you & welcome\nKeep this copy" })
		expect(template.footerHtml).toBe("Thank you & welcome\nKeep this copy")
		expect(buildReceiptDocumentMarkup(receipt, template)).toContain(
			"Thank you &amp; welcome<br />Keep this copy"
		)
	})
	it.each([
		"javascript:alert(1)",
		"data:image/svg+xml,<svg onload=alert(1)>",
		"//evil.test/x",
		"https://user:secret@evil.test/x",
	])("blocks unsafe image URLs: %s", logoUrl => {
		expect(sanitizeReceiptTemplate({ logoUrl }).logoUrl).toBe("")
	})
	it("retains trusted local and HTTPS image URLs", () => {
		expect(
			sanitizeReceiptTemplate({ logoUrl: "/upload/file?key=companies%2Fa%2Fimage.png" }).logoUrl
		).toContain("/upload/file?")
		expect(
			sanitizeReceiptTemplate({ logoUrl: "https://assets.example/logo.png" }).logoUrl
		).toContain("https://assets.example/")
	})
})
