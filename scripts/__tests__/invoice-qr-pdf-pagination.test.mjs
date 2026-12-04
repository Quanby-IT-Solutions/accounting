import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { dirname, isAbsolute, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { loadContractModule } from "../lib/load-contract-module.mjs"

const root = resolve(import.meta.dirname, "../..")
const nodeRequire = createRequire(resolve(root, "apps/backend/package.json"))
const ts = createRequire(import.meta.url)("typescript")
const { buildReceiptExportHtml, DEFAULT_RECEIPT_TEMPLATE } =
	loadContractModule("receipt-template.ts")
// Explicit opt-in: no browser download, application boot, database or remote endpoint.
const executablePath = process.env.EINVOICE_QR_PDF_TEST_BROWSER

test(
	"actual backend QR PDF layout fills short pages with a small uncaptioned QR and keeps long invoices intact",
	{
		skip:
			!executablePath &&
			"Set EINVOICE_QR_PDF_TEST_BROWSER to a reviewed local Chromium executable; pdftotext is also required.",
	},
	async () => {
		assert.ok(isAbsolute(executablePath))
		const filename = resolve(
			root,
			"apps/backend/src/modules/v1/sales-invoice-official-receipt/qlegal-invoice-pdf.ts"
		)
		const source = ts.createSourceFile(
			filename,
			readFileSync(filename, "utf8"),
			ts.ScriptTarget.Latest,
			true,
			ts.ScriptKind.TS
		)
		const builder = source.statements.find(
			node => ts.isFunctionDeclaration(node) && node.name?.text === "buildInvoicePdfHtml"
		)
		assert.ok(builder)
		const module = { exports: {} }
		vm.runInNewContext(
			ts.transpileModule(builder.getText(source), {
				compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
			}).outputText,
			{
				module,
				exports: module.exports,
				readFile,
				resolve,
				__dirname: dirname(filename),
				buildReceiptExportHtml,
				URL,
				assertCompanyStorageKey() {
					throw new Error("Storage access is forbidden in this fixture")
				},
				S3Service: class {
					constructor() {
						throw new Error("Storage access is forbidden in this fixture")
					}
				},
				ConfigService: class {},
			}
		)
		const { chromium } = nodeRequire("playwright")
		const browser = await chromium.launch({ executablePath, headless: true })
		try {
			for (const templateType of [
				"vat_invoice",
				"non_vat_invoice",
				"vat_exempt_invoice",
				"vat_zero_rated_invoice",
				"non_vat_mixed_invoice",
			]) {
				for (const count of [1, 3, 36]) {
					const nonvat = templateType.startsWith("non_vat")
					const taxType =
						templateType === "vat_exempt_invoice"
							? "vat_exempt"
							: templateType === "vat_zero_rated_invoice"
								? "zero_rated"
								: nonvat
									? "non_vat"
									: "vatable"
					const receipt = {
						invoiceQrUrl: "https://example.invalid/accounting/sales-invoice/scan/42",
						documentNo: "SYNTHETIC-000042",
						companyId: "synthetic-company",
						branchId: "21",
						terminalId: "1",
						sellerRegisteredName: "Synthetic Registered Seller",
						sellerTin: "123-456-789-00001",
						sellerAddress: "Synthetic registered branch address",
						sellerVatRegistrationType: nonvat ? "non_vat" : "vat",
						customerName: "Synthetic Buyer",
						customerTin: "987-654-321-00000",
						customerAddress: "Synthetic buyer address",
						transactionDate: "2026-12-03",
						salesType: "cash",
						description: "Synthetic QR output fixture",
						quantity: count,
						unitPrice: 112,
						grossAmount: count * 112,
						discountAmount: 20,
						vatableSales: taxType === "vatable" ? count * 100 : 0,
						vatExemptSales: taxType === "vat_exempt" ? count * 112 : 0,
						vatZeroRatedSales: taxType === "zero_rated" ? count * 112 : 0,
						nonVatSales: nonvat ? count * 112 : 0,
						outputVat: taxType === "vatable" ? count * 12 : 0,
						netAmount: count * 112 - 20,
						totalAmountDue: count * 112 - 20,
						isDraft: false,
						isElectronicInvoice: true,
						softwareIdentity: "Quanby E-Invoicing — Version 1",
						statutoryDiscountBreakdown: [
							{
								lineNo: 1,
								description: "Synthetic benefit source",
								discountRate: "0.20",
								discountBase: "100.00",
								discountAmount: "20.00",
								vatExemptionRate: "1",
								vatExemptionAmount: "12.00",
							},
						],
						lineItems: Array.from({ length: count }, (_, index) => ({
							description: `Synthetic line ${index + 1} representative saved description.`,
							quantity: 1,
							unitPrice: 112,
							amount: 112,
							taxType,
							vatAmount: taxType === "vatable" ? 12 : 0,
							vatInclusive: true,
						})),
					}
					const template = {
						...DEFAULT_RECEIPT_TEMPLATE,
						templateType,
						sellerRegisteredName: receipt.sellerRegisteredName,
						sellerTin: receipt.sellerTin,
						sellerAddress: receipt.sellerAddress,
						footerHtml: "Synthetic retained footer.",
					}
					const html = await module.exports.buildInvoicePdfHtml(receipt, template)
					const page = await browser.newPage({
						javaScriptEnabled: false,
						viewport: { width: 794, height: 1123 },
					})
					const requests = []
					page.on("request", request => {
						if (!request.url().startsWith("data:")) requests.push(request.url())
					})
					await page.route("**/*", route => route.abort())
					await page.emulateMedia({ media: "print" })
					await page.setContent(html, { waitUntil: "load" })
					await page.evaluate("document.fonts.ready")
					const geometry = await page.evaluate(() => {
						const qr = document.querySelector(".qb-receipt-invoice-qr")
						const svg = qr?.querySelector("svg")
						const documentBox = document.querySelector(".qb-receipt-document")
						const form = document.querySelector(".qb-receipt-form")
						const received = qr?.closest(".qb-receipt-received, .qb-receipt-non-vat-received")
						const label = received?.querySelector("label")
						const line = received?.querySelector(".qb-receipt-sign-line, .qb-receipt-paid-amount")
						const left = document.querySelector(".qb-receipt-left-summary")
						const compliance = document.querySelector(".qb-receipt-compliance")
						const rect = el =>
							el
								? {
										x: el.getBoundingClientRect().x,
										y: el.getBoundingClientRect().y,
										right: el.getBoundingClientRect().right,
										bottom: el.getBoundingClientRect().bottom,
										height: el.getBoundingClientRect().height,
										width: el.getBoundingClientRect().width,
									}
								: null
						return {
							qr: rect(qr),
							svg: rect(svg),
							document: rect(documentBox),
							form: rect(form),
							caption: qr?.textContent.trim(),
							label: rect(label),
							line: rect(line),
							left: rect(left),
							compliance: rect(compliance),
							received: !!received,
							hasFooterQr: document.querySelectorAll(".qb-receipt-qr-footer").length,
							insideLeft: !!left?.contains(qr),
						}
					})
					assert.ok(
						geometry.received && geometry.insideLeft,
						`${templateType}/${count}: QR belongs inside received acknowledgement in left summary`
					)
					if (count < 4) {
						const printableHeight = (277 / 25.4) * 96
						assert.ok(
							Math.abs(geometry.document.height - printableHeight) <= 12,
							`${templateType}/${count}: invoice fills printable A4 height (actual ${geometry.document.height}px)`
						)
						assert.ok(
							geometry.form.height >= printableHeight * 0.9,
							`${templateType}/${count}: invoice form uses the full page height`
						)
						assert.ok(
							geometry.compliance.y - geometry.document.y >= printableHeight * 0.85,
							`${templateType}/${count}: compliance remains near the page bottom`
						)
					}
					assert.equal(geometry.caption, "", `${templateType}/${count}: QR has no visible caption`)
					assert.ok(
						geometry.svg.width > 0 && geometry.svg.width <= 80 && geometry.svg.height <= 80,
						`${templateType}/${count}: QR remains small while retaining its quiet zone`
					)
					assert.equal(geometry.hasFooterQr, 0)
					assert.ok(
						geometry.qr.y >= geometry.label.bottom,
						`${templateType}/${count}: QR below acknowledgement label`
					)
					assert.ok(
						geometry.qr.y >= geometry.line.bottom,
						`${templateType}/${count}: QR below retained acknowledgement line`
					)
					assert.ok(
						geometry.qr.x >= geometry.left.x - 1 && geometry.qr.right <= geometry.left.right + 1,
						`${templateType}/${count}: QR inside left column`
					)
					assert.ok(
						Math.abs(geometry.svg.x - geometry.left.x) <= 1,
						`${templateType}/${count}: QR aligns flush with the left summary edge`
					)
					assert.ok(
						Math.abs(geometry.svg.bottom - geometry.left.bottom) <= 1,
						`${templateType}/${count}: QR anchors at the bottom of the left summary`
					)
					assert.ok(
						geometry.qr.bottom <= geometry.compliance.y + 1,
						`${templateType}/${count}: QR above compliance footer`
					)
					const pdf = await page.pdf({
						format: "A4",
						printBackground: true,
						preferCSSPageSize: true,
					})
					const pages = pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0
					assert.ok(pages > 0)
					if (count < 4)
						assert.equal(
							pages,
							1,
							`${templateType}/${count}: short source, acknowledgement QR and footers must stay together`
						)
					else assert.ok(pages > 1)
					const extracted = spawnSync("pdftotext", ["-", "-"], { input: pdf, encoding: "utf8" })
					assert.equal(extracted.status, 0, "pdftotext must be available for this opt-in fixture")
					assert.doesNotMatch(extracted.stdout, /View invoice|Sign-in required/)
					assert.match(extracted.stdout, /Synthetic retained footer\./)
					assert.match(extracted.stdout, /Generated by Quanby E-Invoicing/)
					assert.match(extracted.stdout, /Synthetic benefit source/)
					assert.match(extracted.stdout, new RegExp(`Synthetic line ${count} representative`))
					assert.deepEqual(requests, [])
					await page.close()
				}
			}
		} finally {
			await browser.close()
		}
	}
)
