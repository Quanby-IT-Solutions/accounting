import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { expect, test } from "@playwright/test"
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFPage,
	type PDFPageDrawTextOptions,
} from "pdf-lib"

import { BIR_FORM_CATALOG } from "../features/accounting-fmis/bir-form-catalog"

type FormData = Record<string, unknown>
type FormBuilder = (data: FormData, template: ArrayBuffer) => Promise<Uint8Array>
type DrawBounds = {
	value: string
	x: number
	y: number
	size: number
	width: number
	top: number
	bottom: number
	pageWidth: number
	pageHeight: number
}

const formsDir = resolve(import.meta.dirname, "../app/(site)/(workspace)/accounting/bir-forms")
const publicDir = resolve(import.meta.dirname, "../public")
const samples = JSON.parse(
	readFileSync(new URL("./fixtures/bir-form-samples.json", import.meta.url), "utf8")
) as Record<string, FormData>

function mergeForm(base: unknown, patch: unknown): unknown {
	if (!patch || typeof patch !== "object" || Array.isArray(patch)) return patch ?? base
	const initial = base && typeof base === "object" && !Array.isArray(base) ? (base as FormData) : {}
	const changes = patch as FormData
	return Object.fromEntries(
		[...new Set([...Object.keys(initial), ...Object.keys(changes)])].map(key => [
			key,
			Object.hasOwn(changes, key) ? mergeForm(initial[key], changes[key]) : initial[key],
		])
	)
}

async function buildAndCapture(build: FormBuilder, data: FormData, template: ArrayBuffer) {
	const draws: DrawBounds[] = []
	const originalDraw = PDFPage.prototype.drawText
	const originalFetch = globalThis.fetch
	globalThis.fetch = async input => {
		const asset = String(input)
		if (!asset.startsWith("/bir-forms/") || asset.includes(".."))
			throw new Error(`Unexpected external PDF asset: ${asset}`)
		return new Response(await readFile(resolve(publicDir, asset.slice(1))))
	}
	PDFPage.prototype.drawText = function (value, options: PDFPageDrawTextOptions = {}) {
		const { x, y, size, font } = options
		if (value.trim()) {
			if (x === undefined || y === undefined || size === undefined || !font)
				throw new Error(`PDF overlay is missing explicit geometry: ${value}`)
			const ascent = font.heightAtSize(size, { descender: false })
			draws.push({
				value,
				x,
				y,
				size,
				width: font.widthOfTextAtSize(value, size),
				top: this.getHeight() - y - ascent,
				bottom: this.getHeight() - y + font.heightAtSize(size) - ascent,
				pageWidth: this.getWidth(),
				pageHeight: this.getHeight(),
			})
		}
		return originalDraw.call(this, value, options)
	}
	try {
		return { bytes: await build(data, template), draws }
	} finally {
		PDFPage.prototype.drawText = originalDraw
		globalThis.fetch = originalFetch
	}
}

// These are PDF-only checks: no browser, authentication, saved return or database is used.
// Every catalog entry gets a blank and fully populated synthetic-data generation path.
for (const form of BIR_FORM_CATALOG) {
	for (const variant of ["blank", "sample"] as const) {
		test(`${form.formNo} ${variant}: page geometry, contained text and static print content`, async () => {
			const model = (await import(
				pathToFileURL(resolve(formsDir, `${form.slug}-model.ts`)).href
			)) as Record<string, unknown>
			const renderer = (await import(
				pathToFileURL(resolve(formsDir, `${form.slug}-pdf.ts`)).href
			)) as Record<string, unknown>
			const create = Object.entries(model).find(([key]) => /^createBlankBir/.test(key))?.[1] as
				| (() => FormData)
				| undefined
			const build = Object.entries(renderer).find(([key]) => /^buildFilledBir/.test(key))?.[1] as
				| FormBuilder
				| undefined
			const templateUrl = Object.entries(renderer).find(([key]) => /_TEMPLATE_URL$/.test(key))?.[1]
			expect(typeof create).toBe("function")
			expect(typeof build).toBe("function")
			expect(typeof templateUrl).toBe("string")
			expect(samples[form.slug], "every supported form has a synthetic fixture").toBeDefined()
			const blank = create!()
			const data = variant === "sample" ? (mergeForm(blank, samples[form.slug]) as FormData) : blank
			const bytes = Uint8Array.from(
				await readFile(resolve(publicDir, (templateUrl as string).slice(1)))
			).buffer
			const source = await PDFDocument.load(bytes, { ignoreEncryption: true })
			const result = await buildAndCapture(build!, data, bytes)
			const output = await PDFDocument.load(result.bytes)
			expect(output.getPageCount()).toBeGreaterThanOrEqual(source.getPageCount())
			for (const [index, page] of output.getPages().entries()) {
				const sourcePage = source.getPages()[Math.min(index, source.getPageCount() - 1)]!
				expect(page.getWidth()).toBe(sourcePage.getWidth())
				expect(page.getHeight()).toBe(sourcePage.getHeight())
				expect(page.getRotation().angle).toBe(sourcePage.getRotation().angle)
				expect(page.node.Contents(), `page ${index + 1} has printable content`).toBeDefined()
				for (const ref of page.node.Annots()?.asArray() ?? []) {
					const annotation = output.context.lookup(ref)
					if (annotation instanceof PDFDict)
						expect(annotation.get(PDFName.of("Subtype"))?.toString()).not.toBe("/Widget")
				}
			}
			const acroForm = output.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict)
			expect(acroForm?.lookupMaybe(PDFName.of("Fields"), PDFArray)?.size() ?? 0).toBe(0)
			expect(result.draws.length, "generated overlay has printable text").toBeGreaterThan(0)
			const invalidDraws = result.draws.flatMap(draw => {
				const finite = [
					draw.x,
					draw.y,
					draw.size,
					draw.width,
					draw.top,
					draw.bottom,
					draw.pageWidth,
					draw.pageHeight,
				].every(Number.isFinite)
				const contained =
					draw.size > 0 &&
					draw.x >= 0 &&
					draw.x + draw.width <= draw.pageWidth &&
					draw.top >= 0 &&
					draw.bottom <= draw.pageHeight
				return finite && contained ? [] : [draw]
			})
			expect(
				invalidDraws,
				"every overlay glyph has finite geometry and remains inside the physical page"
			).toEqual([])
		})
	}
}
