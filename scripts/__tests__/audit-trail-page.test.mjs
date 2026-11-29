import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const pagePath = resolve(
	dirname(fileURLToPath(import.meta.url)),
	"../../apps/web/app/(site)/(workspace)/accounting/audit-trail/page.tsx"
)
const source = readFileSync(pagePath, "utf8")

test("the audit trail page shows the table without the filter panel", () => {
	assert.equal(source.includes("Filter audit activity"), false)
	assert.equal(source.includes("Search all audit evidence"), false)
	assert.equal(source.includes("Source / reference"), false)
	assert.match(source, /<Table>/)
	assert.match(source, /from record/)
	assert.match(source, /Loading audit evidence/)
	assert.match(source, /No audit events are recorded for this workspace/)
	assert.match(source, /Audit evidence could not be loaded/)
})

test("the audit trail table and print output omit the Scope column", () => {
	assert.equal(source.includes(">Scope<"), false)
	assert.equal(source.includes("Branch / terminal"), false)
	assert.equal(source.includes("Scope:"), false)
	assert.match(source, />Date \/ time</)
	assert.match(source, />User</)
	assert.match(source, />Module</)
	assert.match(source, />Activity</)
	assert.match(source, />Reference</)
	assert.match(source, />Evidence</)
	assert.match(source, /colSpan=\{6\}/)
})
