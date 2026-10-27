import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

import { checkClientBundle } from "../check-client-bundle.mjs"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const featureDirectory = "apps/web/features/accounting-fmis"

function loadConfiguration(name) {
	const filename = resolve(root, featureDirectory, name)
	const source = readFileSync(filename, "utf8")
	const compiled = ts.transpileModule(source, {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
	const exports = {}
	vm.runInNewContext(compiled, {
		exports,
		require(name) {
			assert.equal(name, "server-only", "Configuration may import only the server boundary")
			return {}
		},
	})
	return exports
}

test("the shared accounting catalog contains navigation metadata without schemas or fixture records", () => {
	const { ACCOUNTING_MODULES, getAccountingModulesByCategory } =
		loadConfiguration("accounting-modules.ts")
	assert.equal(ACCOUNTING_MODULES.length, 27)
	const allowedKeys = new Set([
		"slug",
		"title",
		"shortTitle",
		"prefix",
		"category",
		"description",
		"capabilities",
		"accessCapability",
		"linkedPages",
	])
	for (const module of ACCOUNTING_MODULES) {
		assert.ok(module.title && module.slug && module.accessCapability)
		assert.deepEqual(
			Object.keys(module).filter(key => !allowedKeys.has(key)),
			[]
		)
	}
	assert.equal(getAccountingModulesByCategory().flatMap(([, modules]) => modules).length, 25)
})

test("server-only forms retain editable fields and metrics without any seeded records", () => {
	const financial = loadConfiguration("financial-pages.ts")
	const backup = loadConfiguration("backup-disaster-recovery-page.ts")
	for (const module of [...Object.values(financial), ...Object.values(backup)]) {
		assert.ok(module.formFields.length > 0, module.slug)
		assert.ok(module.columns.length > 0, module.slug)
		assert.ok(module.metrics.length > 0, module.slug)
		assert.equal("defaultRows" in module, false, module.slug)
	}
	assert.ok(financial.PAYROLL_PAGE.formFields.some(field => field.key === "grossPayroll"))
	assert.ok(financial.TIME_SHEETS_PAGE.formFields.some(field => field.key === "overtimeHours"))
	assert.ok(
		backup.BACKUP_DISASTER_RECOVERY_PAGE.formFields.some(field => field.key === "restoreResult")
	)
	for (const name of ["financial-pages.ts", "backup-disaster-recovery-page.ts"]) {
		assert.match(
			readFileSync(resolve(root, featureDirectory, name), "utf8"),
			/^import "server-only"/
		)
	}
	for (const page of ["payroll", "schedules", "time-sheets", "backup-disaster-recovery"]) {
		const source = readFileSync(
			resolve(root, `apps/web/app/(site)/(workspace)/accounting/${page}/page.tsx`),
			"utf8"
		)
		assert.doesNotMatch(source, /["']use client["']/)
		assert.match(source, /if \(!\(await getSession\(\)\)\) redirect\("\/login"\)/)
	}
})

test("generic form pages require a server session before sending form configuration", async () => {
	const financial = loadConfiguration("financial-pages.ts")
	const backup = loadConfiguration("backup-disaster-recovery-page.ts")
	for (const page of ["payroll", "schedules", "time-sheets", "backup-disaster-recovery"]) {
		const filename = resolve(root, `apps/web/app/(site)/(workspace)/accounting/${page}/page.tsx`)
		const source = ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.ReactJSX,
			},
		}).outputText
		let session = null
		const exports = {}
		vm.runInNewContext(source, {
			exports,
			require(name) {
				if (name === "react/jsx-runtime")
					return { jsx: (component, props) => ({ component, props }) }
				if (name === "next/navigation")
					return {
						redirect: path => {
							throw new Error(`Redirect: ${path}`)
						},
					}
				if (name === "@/services/better-auth/auth-server")
					return { getSession: async () => session }
				if (name.endsWith("/financial-pages")) return financial
				if (name.endsWith("/backup-disaster-recovery-page")) return backup
				if (name === "../components/static-accounting-record-page")
					return { StaticAccountingRecordPage: "record-page" }
				throw new Error(`Unexpected page import: ${name}`)
			},
		})
		await assert.rejects(exports.default(), /Redirect: \/login/, page)
		session = { user: { id: "test-user" } }
		const result = await exports.default()
		assert.equal(result.component, "record-page")
		assert.equal(result.props.module.slug, page)
		assert.equal("defaultRows" in result.props.module, false)
	}
})

test("production scanner rejects disclosed data in chunks and source maps", async t => {
	const directory = await mkdtemp(resolve(tmpdir(), "quanby-client-bundle-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	await mkdir(resolve(directory, "static/chunks"), { recursive: true })
	await writeFile(resolve(directory, "static/chunks/app.js"), "const title = 'Payroll';")
	assert.deepEqual((await checkClientBundle(directory)).violations, [])
	await writeFile(
		resolve(directory, "static/chunks/fixture.js"),
		"const email='admin@quanby.com'; const schema='grossPayroll';"
	)
	await writeFile(
		resolve(directory, "static/chunks/fixture.js.map"),
		'{"sourcesContent":["192.168.1.25"]}'
	)
	const result = await checkClientBundle(directory)
	assert.equal(result.filesChecked, 3)
	assert.deepEqual(result.violations.map(item => item.marker).sort(), [
		"192.168.1.25",
		"admin@quanby.com",
		"grossPayroll",
	])
})

test("production scanner fails closed when no compiled browser output exists", async t => {
	const directory = await mkdtemp(resolve(tmpdir(), "quanby-client-empty-"))
	t.after(() => rm(directory, { recursive: true, force: true }))
	await assert.rejects(checkClientBundle(directory))
	await mkdir(resolve(directory, "static"))
	await assert.rejects(checkClientBundle(directory), /No browser JavaScript/)
})
