import {
	buildReceiptDocumentMarkup,
	buildReceiptExportHtml,
	DEFAULT_RECEIPT_TEMPLATE,
	RECEIPT_DOCUMENT_CSS,
	RECEIPT_TEMPLATE_ACCENT_COLOR,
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
		"vat_invoice",
		"non_vat_invoice",
		"vat_exempt_invoice",
		"vat_zero_rated_invoice",
		"non_vat_mixed_invoice",
		"payment_receipt",
	] as const)(
		"renders existing colored %s templates in black without mutating them",
		templateType => {
			const historical = {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				accentColor: "#ca0083",
				brandName: "Customer Company",
				footerHtml: "Preserved footer",
			}
			const snapshot = { ...historical }
			expect(DEFAULT_RECEIPT_TEMPLATE.accentColor).toBe("#000000")
			expect(sanitizeReceiptTemplate(historical)).toMatchObject({
				accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
				brandName: historical.brandName,
				footerHtml: historical.footerHtml,
			})
			for (const markup of [
				buildReceiptDocumentMarkup(receipt, historical),
				buildReceiptExportHtml(receipt, historical),
			]) {
				expect(markup).toContain("--qb-receipt-accent:#000000")
				expect(markup).not.toContain(historical.accentColor)
				expect(markup).toContain(historical.brandName)
				expect(markup).toContain(historical.footerHtml)
			}
			expect(historical).toEqual(snapshot)
		}
	)
	it("keeps rendered heading, subtitle and document-number accent fallbacks monochrome", () => {
		expect(RECEIPT_DOCUMENT_CSS).not.toMatch(/var\(--qb-receipt-accent, (?!#000000)[^)]+\)/)
		for (const selector of ["qb-receipt-brand-subtitle", "qb-receipt-title", "qb-receipt-number"]) {
			const declarations = RECEIPT_DOCUMENT_CSS.match(
				new RegExp(`\\.${selector}\\s*\\{([^}]*)\\}`)
			)?.[1]
			expect(declarations).toBeDefined()
			expect(declarations).toMatch(/color:\s*var\(--qb-receipt-accent, #000000\);/)
		}
		expect(RECEIPT_DOCUMENT_CSS).toMatch(/\.qb-payment-number\s*\{\s*color: #000000;/)
	})
	it.each([
		["<img src=x onerror=window.pwned=1>", undefined],
		["<svg onload='window.pwned=1'></svg>", undefined],
		['<iframe srcdoc="<script>window.pwned=1</script>"></iframe>', "window.pwned=1&quot;&gt;"],
		['<a href="javascript:window.pwned=1">click</a>', "click"],
		["<scr<script>ipt>alert(1)</scr</script>ipt>", "ipt&gt;alert(1)ipt&gt;"],
	])("encodes historical and new footers as plain text: %s", (payload, printed) => {
		for (const templateType of ["vat_invoice", "payment_receipt"] as const) {
			const markup = buildReceiptDocumentMarkup(receipt, {
				...DEFAULT_RECEIPT_TEMPLATE,
				templateType,
				footerHtml: payload,
			})
			expect(markup).not.toContain(payload)
			expect(markup.match(/<div class="qb-receipt-footer-note">([\s\S]*?)<\/div>/)?.[1]).toBe(
				printed
			)
			expect(markup).not.toMatch(
				/<\s*(?:img|svg|iframe|script|a)\b[^>]*(?:onerror|onload|srcdoc|javascript:)/i
			)
		}
	})
	it("keeps a footer tag that was saved already encoded as harmless text", () => {
		const markup = buildReceiptDocumentMarkup(receipt, {
			...DEFAULT_RECEIPT_TEMPLATE,
			footerHtml: "&lt;img src=x onerror=window.pwned=1&gt;",
		})
		expect(markup).toContain("&lt;img src=x onerror=window.pwned=1&gt;")
		expect(markup).not.toMatch(/<\s*img\b[^>]*onerror/i)
	})
	it("preserves plain footer text and line breaks without double escaping", () => {
		const template = sanitizeReceiptTemplate({ footerHtml: "Thank you & welcome\nKeep this copy" })
		expect(template.footerHtml).toBe("Thank you & welcome\nKeep this copy")
		expect(buildReceiptDocumentMarkup(receipt, template)).toContain(
			"Thank you &amp; welcome<br />Keep this copy"
		)
	})
	it.each([
		// eslint-disable-next-line no-script-url -- Intentional unsafe URL for the sanitizer regression.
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
