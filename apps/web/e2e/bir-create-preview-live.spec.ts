import { writeFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFDocument } from "pdf-lib"

import { createSystemGeneratedBir2550QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import { createBlankBir2551QForm } from "../app/(site)/(workspace)/accounting/bir-forms/2551q-model"
import { loginToBirWorkspace } from "./fixtures/bir-form-editor"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

test.setTimeout(300_000)
test.use({ serviceWorkers: "block" })

const withholdingForms = new Set([
	"0619-e",
	"0619-f",
	"1601-c",
	"1601-eq",
	"1601-fq",
	"1604-c",
	"1604-e",
	"1604-f",
])

test("all 21 Create dialogs produce a PDF preview without writing accounting records", async ({
	page,
}, testInfo) => {
	await loginToBirWorkspace(page)
	const profileResponse = await page.request.get("/api/setup/module-records?module=company-profile")
	expect(profileResponse.ok()).toBeTruthy()
	const profilePayload = (await profileResponse.json()) as { records: Record<string, unknown>[] }
	const company = profilePayload.records[0]!
	const phone = String(company.registeredPhone ?? "")
	const zip = String(company.zipCode ?? "")
	expect(phone).not.toBe("")
	expect(zip).toMatch(/^\d{4}$/)
	const common = {
		taxpayerTin: `${String(company.tin).replace(/\D/g, "").slice(0, 9)}${String(company.branchCode ?? "00000").padStart(5, "0")}`,
		taxpayerName: String(company.legalName),
		registeredAddress: String(company.businessAddress),
		zipCode: zip,
		contactNumber: phone,
		emailAddress: String(company.registeredEmail),
		rdoCode: String(company.rdoCode),
	}
	let activeSlug = ""
	let stagedVatRecord: Record<string, unknown> | null = null
	const interceptedWrites: string[] = []
	const unexpectedWrites: string[] = []
	const failures: string[] = []
	const pageErrors: string[] = []
	const results: Record<string, unknown>[] = []
	page.on("pageerror", error => pageErrors.push(error.message))
	await page.route("**/api/**", async route => {
		const request = route.request()
		const url = new URL(request.url())
		if (
			url.pathname === "/api/setup/module-records" &&
			url.searchParams.get("module") === "company-profile"
		) {
			await route.fulfill({
				json:
					activeSlug === "2551q"
						? {
								...profilePayload,
								records: profilePayload.records.map(record => ({
									...record,
									businessTaxRegime: "non_vat",
								})),
							}
						: profilePayload,
			})
			return
		}
		if (url.pathname.endsWith("/bir-reports/2550q-preview")) {
			await route.fulfill({
				json: {
					sourceCount: 1,
					summary: {
						vatableSales: "100.00",
						outputVat: "12.00",
						zeroRatedSales: "0.00",
						exemptSales: "0.00",
						vatablePurchases: "0.00",
						inputVat: "0.00",
						exemptPurchases: "0.00",
						zeroRatedPurchases: "0.00",
						vatAdjustments: "0.00",
						vatPayable: "12.00",
					},
				},
			})
			return
		}
		if (url.pathname === "/api/v1/bir-reports/997001") {
			await route.fulfill({
				json: {
					id: 997001,
					reportType: activeSlug.toUpperCase(),
					status: "generated",
					branchId: null,
					summary: { sourceCount: 1, calculationVersion: "exact-cent-v2" },
				},
			})
			return
		}
		if (
			url.pathname === "/api/v1/bir-forms" &&
			request.method() === "GET" &&
			["2550q", "2551q"].includes(activeSlug)
		) {
			await route.fulfill({
				json: activeSlug === "2550q" && stagedVatRecord ? [stagedVatRecord] : [],
			})
			return
		}
		if (["GET", "HEAD", "OPTIONS"].includes(request.method())) {
			await route.continue()
			return
		}
		if (url.pathname.endsWith("/bir-forms/prefill")) {
			if (!["2550q", "2551q"].includes(activeSlug)) {
				// All other form prefills read only the actual company profile.
				await route.continue()
				return
			}
			interceptedWrites.push(`${activeSlug}: source preparation`)
			const input = request.postDataJSON() as { periodStart: string; periodEnd: string }
			const period = {
				periodType: "calendar",
				yearEndedMonth: "12",
				yearEndedYear: input.periodEnd.slice(0, 4),
				quarter: ["first", "second", "third", "fourth"][
					Math.floor((Number(input.periodStart.slice(5, 7)) - 1) / 3)
				],
			}
			const formData =
				activeSlug === "2550q"
					? {
							...createSystemGeneratedBir2550QForm(),
							...common,
							...period,
							classification: company.vatTaxpayerClassification ?? "small",
							taxRelief: "no",
							periodFrom: input.periodStart,
							periodTo: input.periodEnd,
							vatableSales: "100.00",
							vatableOutputTax: "12.00",
							totalSalesForAllocation: "100.00",
						}
					: {
							...createBlankBir2551QForm(),
							...common,
							...period,
							scheduleRows: [
								{ atc: "PT010", taxableAmount: "100.00", taxRate: "3", taxDue: "3.00" },
							],
						}
			await route.fulfill({
				json: {
					supported: true,
					reason: null,
					formData,
					reportRun: {
						id: 997001,
						reportType: activeSlug.toUpperCase(),
						status: "generated",
						branchId: null,
						periodStart: input.periodStart,
						periodEnd: input.periodEnd,
						summary: { sourceCount: 1, calculationVersion: "exact-cent-v2" },
					},
				},
			})
			return
		}
		if (
			url.pathname === "/api/v1/bir-forms" &&
			request.method() === "POST" &&
			activeSlug === "2550q"
		) {
			interceptedWrites.push("2550q: generated draft persistence")
			const input = request.postDataJSON() as Record<string, unknown>
			stagedVatRecord = {
				...input,
				id: 997002,
				companyId: company.id,
				branchId: null,
				createdAt: "2026-10-17T00:00:00Z",
				updatedAt: "2026-10-17T00:00:00Z",
			}
			await route.fulfill({ json: stagedVatRecord })
			return
		}
		unexpectedWrites.push(`${request.method()} ${url.pathname}`)
		await route.fulfill({
			status: 405,
			json: { message: "Accounting writes are disabled in this read-only smoke test." },
		})
	})

	for (const slug of Object.keys(samples)) {
		activeSlug = slug
		await test.step(slug, async () => {
			try {
				await page.goto(`/accounting/bir-forms/${slug}`, { waitUntil: "domcontentloaded" })
				const buttonName =
					slug === "0605"
						? "Manual 0605 payment"
						: slug === "2550q"
							? "Generate from posted books"
							: `Create BIR Form ${slug.toUpperCase()}`
				const button = page.getByRole("button", { name: buttonName, exact: true })
				await expect(button).toBeEnabled({ timeout: 15_000 })
				await button.click()
				if (slug === "2550q") await page.getByRole("button", { name: "Open", exact: true }).click()
				const dialog = page.getByRole("dialog")
				await expect(dialog).toBeVisible()
				const contacts = dialog.getByLabel(/Contact Number|Telephone Number/i)
				if (withholdingForms.has(slug) || ["2550q", "2551q"].includes(slug)) {
					await expect(contacts.first()).toHaveValue(phone)
					await expect(dialog.getByLabel("ZIP Code", { exact: true })).toHaveValue(zip)
				} else if (await contacts.count()) {
					await contacts.first().fill(phone)
				}
				// Let the editor's 180ms preview debounce process the final prefill/phone value.
				await page.waitForTimeout(750)
				const preview = dialog.locator('iframe[title*="PDF preview"]').first()
				await expect(preview).toHaveAttribute("src", /^(?:data:application\/pdf|blob:)/, {
					timeout: 20_000,
				})
				await expect(
					dialog.getByText(
						/The text is too long for the BIR form field|No digits will be truncated|Template load failed|Preview failed/
					)
				).toHaveCount(0)
				const pdfBase64 = await preview.evaluate(async element => {
					const bytes = new Uint8Array(
						await (await fetch((element as HTMLIFrameElement).src)).arrayBuffer()
					)
					let binary = ""
					for (let index = 0; index < bytes.length; index++)
						binary += String.fromCharCode(bytes[index]!)
					return btoa(binary)
				})
				const document = await PDFDocument.load(Buffer.from(pdfBase64, "base64"))
				expect(document.getPageCount()).toBeGreaterThan(0)
				if (["1601-c", "0619-e", "1702-mx"].includes(slug)) {
					await writeFile(
						testInfo.outputPath(`${slug}-live-generated.pdf`),
						Buffer.from(pdfBase64, "base64")
					)
					await page.waitForTimeout(3_000)
					await dialog.screenshot({ path: testInfo.outputPath(`${slug}-create-preview.png`) })
				}
				results.push({
					slug,
					passed: true,
					pages: document.getPageCount(),
					actualCompanyPrefill: withholdingForms.has(slug),
					preparedSourceIntercepted: ["2550q", "2551q"].includes(slug),
					contactExercised: (await contacts.count()) > 0,
				})
				console.info(
					`${slug}: generated ${document.getPageCount()} PDF pages; profile/contact checks passed.`
				)
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error)
				failures.push(`${slug}: ${message}`)
				results.push({ slug, passed: false, error: message })
				await page.screenshot({ path: testInfo.outputPath(`${slug}-failure.png`) })
			}
		})
	}
	await writeFile(
		testInfo.outputPath("bir-create-preview-results.json"),
		JSON.stringify({ results, interceptedWrites, unexpectedWrites, pageErrors }, null, 2)
	)
	expect(unexpectedWrites).toEqual([])
	expect(pageErrors).toEqual([])
	expect(failures).toEqual([])
})
