import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, resolve, sep } from "node:path"
import test from "node:test"

const app = resolve(import.meta.dirname, "../../apps/web/app")
const pages = readdirSync(app, { recursive: true }).filter(path => basename(path) === "page.tsx")

function routeFiles(pathname) {
	const matches = pages.filter(path => {
		const segments = dirname(path)
			.split(sep)
			.filter(segment => segment !== "." && !segment.startsWith("("))
		return `/${segments.join("/")}` === pathname
	})
	assert.equal(matches.length, 1, `Expected one page for ${pathname}`)
	const page = join(app, matches[0])
	const layouts = []
	for (let directory = dirname(page); ; directory = dirname(directory)) {
		const layout = join(directory, "layout.tsx")
		if (existsSync(layout)) layouts.push(layout)
		if (directory === app) break
	}
	return { page, layouts }
}

const usesMarketingFrame = path => /\bMarketingFrame\b/u.test(readFileSync(path, "utf8"))

test("the onboarding dashboard has no public marketing frame", () => {
	const { page, layouts } = routeFiles("/onboarding")
	const marketingFrame = [page, ...layouts].find(usesMarketingFrame)
	assert.equal(marketingFrame, undefined, `${marketingFrame} adds public navigation to /onboarding`)
})

test("the public homepage still uses the marketing frame", () => {
	const { layouts } = routeFiles("/")
	assert.equal(layouts.some(usesMarketingFrame), true)
})

test("the onboarding dashboard opts out of search indexing", () => {
	const { page, layouts } = routeFiles("/onboarding")
	assert.ok(
		[page, ...layouts].some(path =>
			/\brobots:\s*\{[^}]*\bindex:\s*false\b/u.test(readFileSync(path, "utf8"))
		),
		"The /onboarding metadata should set robots.index to false"
	)
})
