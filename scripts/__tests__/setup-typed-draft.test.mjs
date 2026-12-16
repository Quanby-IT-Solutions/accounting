import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const source = readFileSync(
	resolve(
		root,
		"apps/web/app/(site)/(workspace)/accounting/components/setup-onboarding-context.tsx"
	),
	"utf8"
)
const empty = { companyId: null, setupSteps: {}, skippedSteps: [] }
const plain = value => JSON.parse(JSON.stringify(value))

/** One browser: `open` mounts the provider again over the same stored entries, like a refresh. */
function browser({ blocked = false } = {}) {
	const store = new Map()
	const localStorage = {
		getItem: key => store.get(key) ?? null,
		setItem(key, value) {
			if (blocked) throw new Error("Storage is blocked")
			store.set(key, value)
		},
		removeItem: key => store.delete(key),
	}
	function open(props) {
		const states = []
		let index = 0
		const react = {
			useState(initial) {
				const slot = index++
				if (!(slot in states)) states[slot] = typeof initial === "function" ? initial() : initial
				return [
					states[slot],
					value => {
						states[slot] = typeof value === "function" ? value(states[slot]) : value
					},
				]
			},
			useCallback: callback => callback,
			useContext: value => value,
			useEffect() {},
			createContext: () => ({ Provider: "Provider" }),
		}
		const module = { exports: {} }
		vm.runInNewContext(
			ts.transpileModule(source, {
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}).outputText,
			{
				module,
				exports: module.exports,
				window: { localStorage },
				fetch: async () => ({ ok: true, json: async () => ({}) }),
				require(name) {
					if (name === "react") return react
					if (name === "react/jsx-runtime") return { jsx: (type, p) => ({ type, props: p }) }
					if (name.endsWith("/setup-progress"))
						return { EMPTY_SETUP_PROGRESS: empty, normalizeSetupProgress: value => value }
					if (name.endsWith("/api-error")) return { getApiErrorMessage: (_v, text) => text }
					if (name.endsWith("/use-realtime-refresh")) return { useRealtimeRefresh() {} }
					throw new Error(`Unexpected import: ${name}`)
				},
			}
		)
		return () => {
			index = 0
			return module.exports.SetupOnboardingProvider(props).props.value
		}
	}
	return { open, store }
}
const setup = (userId, companyId, active = true) => ({
	active,
	userId,
	initialState: { ...empty, companyId },
})

test("typed setup entries survive a refresh and stay with their user and company", () => {
	const tab = browser()
	const first = tab.open(setup("user-a", "company-a"))
	first().keepTyped("company", { zipCode: "4511" })
	first().keepTyped("company", { taxRelief: "No" })
	first().keepTyped("numbering:sales_invoice", { startNo: "00001" })
	const expected = {
		"company": { zipCode: "4511", taxRelief: "No" },
		"numbering:sales_invoice": { startNo: "00001" },
	}
	assert.deepEqual(plain(first().typed), expected)
	assert.deepEqual(plain(tab.open(setup("user-a", "company-a"))().typed), expected)
	assert.deepEqual(plain(tab.open(setup("user-b", "company-a"))().typed), {})
	assert.deepEqual(plain(tab.open(setup("user-a", "company-b"))().typed), {})
	assert.deepEqual(plain(tab.open(setup("user-a", "company-a", false))().typed), {})
})

test("entries typed before the first company follow it, and a saved form is cleared alone", () => {
	const tab = browser()
	tab.open(setup("user-a", null))().keepTyped("company", { legalName: "Sample" })
	const later = tab.open(setup("user-a", "company-a"))
	assert.deepEqual(plain(later().typed), { company: { legalName: "Sample" } })
	later().keepTyped("tax", { code: "VAT12" })
	later().clearTyped("company")
	assert.deepEqual(plain(later().typed), { tax: { code: "VAT12" } })
})

test("finishing setup removes every stored entry and queues the welcome", async () => {
	const tab = browser()
	const page = tab.open(setup("user-a", "company-a"))
	page().keepTyped("template", { brandName: "Sample" })
	assert.equal(tab.store.size, 1)
	await page().finishOnboarding()
	assert.deepEqual([...tab.store.keys()], ["invoicing-welcome:user-a"])
	assert.deepEqual(JSON.parse(tab.store.get("invoicing-welcome:user-a")), {
		stage: "congratulations",
		companyId: "company-a",
	})
})

test("blocked or damaged storage never breaks setup or claims a draft was kept", () => {
	const blocked = browser({ blocked: true }).open(setup("user-a", "company-a"))
	blocked().keepTyped("company", { zipCode: "4511" })
	assert.deepEqual(plain(blocked().typed), {})
	const tab = browser()
	tab.store.set("invoicing-setup-draft:user-a", "{not json")
	assert.deepEqual(plain(tab.open(setup("user-a", "company-a"))().typed), {})
})
