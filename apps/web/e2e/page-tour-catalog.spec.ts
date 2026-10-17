import { readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { expect, test } from "@playwright/test"

import { BIR_FORM_CATALOG, birFormPath } from "../features/accounting-fmis/bir-form-catalog"
import { getPageTour, PAGE_TOURS } from "../features/page-tour/lib/tour-catalog"
import { tourProgressKey } from "../features/page-tour/lib/tour-progress"

function pageFiles(directory: string): string[] {
	return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
		const path = join(directory, entry.name)
		return entry.isDirectory() ? pageFiles(path) : entry.name === "page.tsx" ? [path] : []
	})
}

test("every workspace page and all 21 BIR forms have a complete page-specific guide", () => {
	const root = join(process.cwd(), "app/(site)/(workspace)")
	const paths = pageFiles(root).flatMap(path => {
		const route = `/${relative(root, path).replace(/\/page\.tsx$/, "")}`
		return route === "/accounting/bir-forms/[formSlug]"
			? BIR_FORM_CATALOG.map(form => birFormPath(form.slug))
			: [route]
	})
	const missing = paths.filter(path => !getPageTour(path))
	expect(missing, "All authenticated pages must have a guide, including read-only pages").toEqual(
		[]
	)
	expect(new Set(paths).size).toBe(paths.length)
	for (const path of paths) {
		const guide = getPageTour(path)!
		expect(guide.title, path).not.toBe("")
		expect(guide.description, path).not.toBe("")
		expect(guide.steps.length, path).toBeGreaterThanOrEqual(6)
		expect(new Set(guide.steps.map(step => step.id)).size, path).toBe(guide.steps.length)
		expect(
			guide.steps.every(step => step.title.trim() && step.content.trim()),
			path
		).toBe(true)
	}
})

test("tour route resolution is exact and does not reuse another module's guide", () => {
	expect(getPageTour("/accounting/products-services/?type=service#catalog")).toBe(
		PAGE_TOURS["/accounting/products-services"]
	)
	expect(getPageTour("/accounting/bir-forms/1601-c")?.title).toContain("1601-C")
	expect(getPageTour("/accounting/bir-forms/unknown")).toBeUndefined()
	expect(getPageTour("/accounting/products-services-not-a-module")).toBeUndefined()
	const identities = new Set([
		getPageTour("/accounting/products-services"),
		getPageTour("/accounting/inventory-listing"),
		getPageTour("/accounting/bir-forms/1601-c"),
		getPageTour("/accounting/sales-invoice"),
	])
	expect(identities.size).toBe(4)
})

test("tour progress is isolated by signed-in user, company and route", () => {
	const keys = [
		tourProgressKey("user:one", "company:one", "/accounting/products-services"),
		tourProgressKey("user", "one:company:one", "/accounting/products-services"),
		tourProgressKey("user:one", "company:two", "/accounting/products-services"),
		tourProgressKey("user:two", "company:one", "/accounting/products-services"),
		tourProgressKey("user:one", "company:one", "/accounting/inventory-listing"),
		tourProgressKey("user:one", null, "/accounting/products-services"),
	]
	expect(new Set(keys).size).toBe(keys.length)
})
