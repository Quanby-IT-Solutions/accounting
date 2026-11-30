import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const page = readFileSync(
	resolve(root, "apps/web/app/(site)/(workspace)/accounting/sales-return/page.tsx"),
	"utf8"
)
const hook = readFileSync(
	resolve(root, "apps/web/features/sales-returns/api/use-sales-returns.ts"),
	"utf8"
)

test("a failed sales return list shows the error instead of retrying", () => {
	assert.match(hook, /retry:\s*false/)
	assert.match(hook, /refetchOnWindowFocus:\s*false/)
	const errorAt = page.indexOf("returnsQuery.isError")
	const loadingAt = page.indexOf("returnsQuery.isLoading")
	assert.ok(errorAt >= 0 && loadingAt > errorAt)
	assert.match(page, /AccountingRecordLoadError/)
	assert.match(page, /title="sales returns"/)
	const detailErrorAt = page.indexOf("detailQuery.isError")
	const detailLoadingAt = page.indexOf("Loading detail...")
	assert.ok(detailErrorAt >= 0 && detailLoadingAt > detailErrorAt)
})
