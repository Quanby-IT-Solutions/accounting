import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import test from "node:test"

const root = resolve(import.meta.dirname, "../..")
const component = readFileSync(
	resolve(root, "apps/web/core/components/header/connection-status.tsx"),
	"utf8"
)
const styles = readFileSync(
	resolve(root, "apps/web/core/components/header/connection-status.module.css"),
	"utf8"
)
const tokens = readFileSync(resolve(root, "apps/web/core/styles/globals.css"), "utf8")

test("the header pill names Online and Offline from the browser connection", () => {
	assert.match(component, /online \? "Online" : "Offline"/)
	assert.match(component, /data-state=\{state\}/)
	assert.match(component, /Connection status: \$\{label\}/)
	assert.equal(component.includes('href="/offline"'), false)
})

test("the offline pill uses a design token rather than a hard-coded color", () => {
	assert.match(styles, /data-state="offline"/)
	assert.match(styles, /var\(--status-offline\)/)
	assert.equal(/#[0-9a-fA-F]{3,8}/.test(styles), false)
	assert.match(tokens, /--status-offline:\s*var\(--brand-gold\)/)
	assert.match(tokens, /--status-online:\s*var\(--chart-2\)/)
})
