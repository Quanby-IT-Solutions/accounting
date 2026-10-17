import { readFile, writeFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { PDFDocument, PDFPage, type PDFPageDrawTextOptions } from "pdf-lib"

import {
	createBlankBir0619EForm,
	validateBir0619EForm,
} from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-model"
import {
	BIR_0619_E_TEMPLATE_URL,
	buildFilledBir0619E,
} from "../app/(site)/(workspace)/accounting/bir-forms/0619-e-pdf"
import { createBlankBir1601CForm } from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-model"
import {
	BIR_1601_C_TEMPLATE_URL,
	buildFilledBir1601C,
} from "../app/(site)/(workspace)/accounting/bir-forms/1601-c-pdf"
import {
	birContactCapacity,
	normalizeBirContactNumber,
} from "../features/bir-compliance/lib/contact-number"
import { hasInvalidDraftFields } from "../features/bir-compliance/lib/form-draft"
import samples from "./fixtures/bir-form-samples.json" with { type: "json" }

const profilePhone = "+63 2 8000 0000"
const profileAddress = "Unit 1201 Ortigas Center, Pasig City, Metro Manila"
const companyIdentity: Record<string, string> = {
	tin: "00000000000000",
	taxpayerTin: "00000000000000",
	withholdingAgentName: "Quanby Solutions Inc.",
	taxpayerName: "Quanby Solutions Inc.",
	registeredName: "Quanby Solutions Inc.",
	registeredAddress: profileAddress,
	zipCode: "1605",
	rdoCode: "043",
	emailAddress: "admin@quanby.com",
}
const originalFetch = globalThis.fetch

test.beforeEach(() => {
	// Browser-relative overlay-font requests read the same packaged assets in this Node-only suite.
	globalThis.fetch = async (input, init) => {
		if (typeof input === "string" && input.startsWith("/bir-forms/"))
			return new Response(await templateBytes(input))
		return originalFetch(input, init)
	}
})

test.afterEach(() => {
	globalThis.fetch = originalFetch
})

async function templateBytes(url: string) {
	return Uint8Array.from(await readFile(new URL(`../public${url}`, import.meta.url))).buffer
}

function withContact(value: unknown, phone: string): unknown {
	if (Array.isArray(value)) return value.map(item => withContact(item, phone))
	if (!value || typeof value !== "object") return value
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [
			key,
			/contactNumber$|ContactNumber$|^telephone$/.test(key) ? phone : withContact(item, phone),
		])
	)
}

function withCompanyIdentity(sample: object, slug: string) {
	if (["1700", "1701", "1701a", "1701q", "1701-ms"].includes(slug)) return sample
	return {
		...sample,
		...Object.fromEntries(Object.entries(companyIdentity).filter(([key]) => key in sample)),
	}
}

test("formatted company phone numbers preserve every significant digit", () => {
	expect(normalizeBirContactNumber(profilePhone, 12)).toBe("63280000000")
	expect(normalizeBirContactNumber("(02) 8000-0000", 11)).toBe("0280000000")
	expect(normalizeBirContactNumber("+63 917 123 4567", 12)).toBe("639171234567")
	// The 11-cell forms use the equivalent domestic prefix, retaining all subscriber digits.
	expect(normalizeBirContactNumber("+63 917 123 4567", 11)).toBe("09171234567")
	expect(normalizeBirContactNumber("0063 917 123 4567", 11)).toBe("09171234567")
	expect(normalizeBirContactNumber("", 11)).toBe("")
})

test("invalid or overlong phone numbers remain visible errors instead of being shortened", () => {
	for (const value of ["09171234567 ext. 123", "09171234567 / 09179876543", "+", "---"])
		expect(() => normalizeBirContactNumber(value, 12)).toThrow(/Contact number/)
	expect(() => normalizeBirContactNumber("1234567890123", 12)).toThrow(/12 digits/)
	expect(() => normalizeBirContactNumber("+63 1234567890123", 11)).toThrow(/11 digits/)
})

test("1601-C auto-preview draws the complete current company phone in its printed cells", async ({}, testInfo) => {
	const data = createBlankBir1601CForm()
	Object.assign(data, withCompanyIdentity(data, "1601-c"))
	data.contactNumber = profilePhone
	const draws: { page: PDFPage; value: string; options: PDFPageDrawTextOptions }[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value, options = {}) {
		draws.push({ page: this, value, options })
		return original.call(this, value, options)
	}
	try {
		const result = await buildFilledBir1601C(data, await templateBytes(BIR_1601_C_TEMPLATE_URL))
		await writeFile(testInfo.outputPath("1601-c-current-company-preview.pdf"), result)
		expect((await PDFDocument.load(result)).getPageCount()).toBe(2)
		const firstPage = draws[0]!.page
		const contactDraws = draws.filter(
			entry =>
				entry.page === firstPage &&
				(entry.options.x ?? 0) >= 103.94 &&
				(entry.options.x ?? 0) <= 276.08 &&
				(entry.options.y ?? 0) >= 693 &&
				(entry.options.y ?? 0) <= 699
		)
		expect(contactDraws.map(entry => entry.value).join("")).toBe("63280000000")
	} finally {
		PDFPage.prototype.drawText = original
	}
})

test("0619-E prints the full company address across both official rows and rejects genuine overflow", async ({}, testInfo) => {
	const data = createBlankBir0619EForm()
	Object.assign(data, withCompanyIdentity(data, "0619-e"), { contactNumber: profilePhone })
	expect(data.registeredAddress).toHaveLength(50)
	expect(validateBir0619EForm(data).registeredAddress).toBeUndefined()
	const draws: { value: string; options: PDFPageDrawTextOptions }[] = []
	const original = PDFPage.prototype.drawText
	PDFPage.prototype.drawText = function (value, options = {}) {
		draws.push({ value, options })
		return original.call(this, value, options)
	}
	try {
		const template = await templateBytes(BIR_0619_E_TEMPLATE_URL)
		const bytes = await buildFilledBir0619E(data, template)
		await writeFile(testInfo.outputPath("0619-e-current-company-preview.pdf"), bytes)
		const addressRow = (bottom: number, right: number) =>
			draws
				.filter(
					entry =>
						(entry.options.x ?? 0) >= 17.78 &&
						(entry.options.x ?? 0) <= right &&
						(entry.options.y ?? 0) >= 792 - bottom + 2.5 &&
						(entry.options.y ?? 0) <= 792 - bottom + 5.5
				)
				.map(entry => entry.value)
				.join("")
		expect(addressRow(240.86, 593.62)).toBe(
			profileAddress.slice(0, 40).toUpperCase().replaceAll(" ", "")
		)
		expect(addressRow(259.13, 420.22)).toBe(
			profileAddress.slice(40).toUpperCase().replaceAll(" ", "")
		)
		expect(
			validateBir0619EForm({ ...data, registeredAddress: "A".repeat(68) }).registeredAddress
		).toBeUndefined()
		expect(
			validateBir0619EForm({ ...data, registeredAddress: "A".repeat(69) }).registeredAddress
		).toMatch(/68 characters/)
		await expect(
			buildFilledBir0619E({ ...data, registeredAddress: "A".repeat(69) }, template)
		).rejects.toThrow(/68 characters maximum/)
	} finally {
		PDFPage.prototype.drawText = original
	}
})

for (const [slug, sample] of Object.entries(samples)) {
	test(`${slug} accepts formatted profile contacts and produces a readable PDF`, async ({}, testInfo) => {
		const pdfModule = (await import(
			`../app/(site)/(workspace)/accounting/bir-forms/${slug}-pdf`
		)) as Record<string, unknown>
		const model = (await import(
			`../app/(site)/(workspace)/accounting/bir-forms/${slug}-model`
		)) as Record<string, unknown>
		const build = Object.entries(pdfModule).find(([name]) =>
			name.startsWith("buildFilledBir")
		)?.[1] as (data: unknown, template: ArrayBuffer) => Promise<Uint8Array>
		const validate = Object.entries(model).find(([name]) =>
			name.startsWith("validateBir")
		)?.[1] as (data: unknown) => Record<string, string>
		const templateUrl = Object.entries(pdfModule).find(([name]) =>
			name.endsWith("TEMPLATE_URL")
		)?.[1] as string
		const template = await templateBytes(templateUrl)
		for (const phone of [profilePhone, "+63 917 123 4567"]) {
			const data = withContact(withCompanyIdentity(sample, slug), phone)
			expect(validate(data)).toEqual({})
			const bytes = await build(data, template)
			const pdf = await PDFDocument.load(bytes)
			expect(pdf.getPageCount()).toBeGreaterThan(0)
			if (slug === "1702-mx" && phone === profilePhone)
				await writeFile(testInfo.outputPath("1702-mx-formatted-contact.pdf"), bytes)
		}
		if (slug !== "1701q") {
			const data = withContact(sample, "1234567890123456") as object
			const errors = validate(data)
			expect(Object.values(errors).some(message => /[Cc]ontact number.*digits/.test(message))).toBe(
				true
			)
			expect(hasInvalidDraftFields(data, errors)).toBe(true)
			await expect(build(data, template)).rejects.toThrow(/Contact number.*digits/)
		}
		expect(birContactCapacity(slug)).toBeGreaterThanOrEqual(11)
	})
}
