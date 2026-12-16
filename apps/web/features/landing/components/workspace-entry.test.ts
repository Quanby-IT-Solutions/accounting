import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, it } from "vitest"

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8")

it("enters the workspace with a full page load, so the redirect to setup never stays blank", () => {
	for (const file of ["marketing-onboarding-status.tsx", "marketing-onboarding.tsx"]) {
		const source = read(`features/landing/components/${file}`)
		expect(source).toMatch(/<a\s+href=\{WORKSPACE_PATH\}/)
		expect(source).not.toMatch(/<Link\s+href=(?:"\/dashboard"|\{WORKSPACE_PATH\})/)
	}
})

it("shows a light loading screen in light mode and a dark one in dark mode", () => {
	const css = read("core/styles/globals.css")
	expect(css).toMatch(/\n\.invoice-loading-screen \{[^}]*\bbg-white\b/)
	expect(css).toMatch(/\n\.dark \.invoice-loading-screen \{[^}]*\bbg-black\b/)
	// The artwork follows the app theme, not the device's.
	expect(read("public/brand/invoices-ph-loader.svg")).not.toContain("prefers-color-scheme")
	expect(css).toContain("/brand/invoices-ph-loader-reversed.svg")
})
