import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import vm from "node:vm"

// Opt in because this check needs a local listener and an installed Chrome.
// QACCTG_RUN_OFFLINE_BROWSER_TEST=1 node --test scripts/__tests__/offline-browser.test.mjs
const root = resolve(import.meta.dirname, "../..")
const require = createRequire(resolve(root, "package.json"))
const enabled = process.env.QACCTG_RUN_OFFLINE_BROWSER_TEST === "1"

function compile(path) {
	const ts = require("typescript")
	return ts.transpileModule(readFileSync(resolve(root, path), "utf8"), {
		compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
	}).outputText
}

function load(path, imports = {}) {
	const module = { exports: {} }
	vm.runInNewContext(compile(path), {
		module,
		exports: module.exports,
		Response,
		require(name) {
			assert.ok(Object.hasOwn(imports, name), `Unexpected fixture import: ${name}`)
			return imports[name]
		},
	})
	return module.exports
}

async function waitUntil(check, message) {
	const deadline = Date.now() + 10_000
	while (Date.now() < deadline) {
		if (await check()) return
		await delay(25)
	}
	assert.fail(message)
}

test(
	"a prepared workspace reloads offline, restores saved data, and synchronizes one local invoice",
	{ skip: !enabled, timeout: 60_000 },
	async () => {
		const { chromium } = createRequire(resolve(root, "apps/backend/package.json"))("playwright")
		const reference = load("packages/contracts/src/offline-invoice.ts")
		const runtime = load("apps/web/features/offline/lib/offline-runtime.ts", {
			"@repo/contracts/offline-invoice": reference,
		})
		const worker = load("apps/web/app/offline-worker.js/route.ts", {
			"@repo/contracts": {
				APP_ROUTE_PATHS: ["/accounting/sales-invoice", "/accounting/unrelated-slow"],
				DASHBOARD_ROUTE: "/dashboard",
			},
		})
		const workerSource = await worker.GET().text()
		const preparation = compile("apps/web/features/offline/lib/offline-preparation.ts")
		const context = {
			userId: "browser-fixture-user",
			companyId: "browser-fixture-company",
			name: "Synthetic offline company",
			allowedRoutes: [
				"/accounting/customers",
				"/accounting/products-services",
				"/accounting/sales-invoice",
			],
			expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
			lastInvoiceNumber: 41,
		}
		const customers = [{ id: 1, name: "Offline browser customer" }]
		const issuingScope = { companyId: context.companyId, issuingScope: "goods_and_services" }
		const calls = []
		const synchronized = []
		const html = `<!doctype html><html data-qacctg-workspace=""><head><title>Offline browser verification</title><link rel="stylesheet" href="/_next/static/offline-fixture.css"></head><body><h1>Offline browser verification</h1><p id="status">Starting</p><script src="/_next/static/offline-fixture.js"></script></body></html>`
		const script = `
const preparation = (() => { const module = {exports:{}}; const exports = module.exports; ${preparation}; return module.exports; })();
window.qacctgOffline = (${runtime.offlineRuntimeFactory.toString()})(${reference.formatOfflineInvoiceReference.toString()});
window.fixture = {
  async boot() {
    const runtime = window.qacctgOffline;
    const saved = await runtime.getState();
    if (navigator.onLine) {
      const response = await fetch('/api/v1/offline/context');
      await runtime.activate(await response.json());
      await preparation.prepareOfflineShell('/accounting/sales-invoice');
      await runtime.refresh();
      await runtime.writeQueryCache('query:${context.userId}:${context.companyId}', { savedCustomer: 'Offline browser customer' });
    } else if (!saved.context || saved.context.userId !== '${context.userId}' || saved.context.companyId !== '${context.companyId}') {
      throw new Error('The saved workspace did not restore for the same account and company.');
    }
    window.fixture.customers = await (await fetch('/api/v1/customers')).json();
    window.fixture.issuingScope = await (await fetch('/api/setup/issuing-scope')).json();
    window.fixture.queryCache = await runtime.readQueryCache('query:${context.userId}:${context.companyId}');
    window.fixture.state = await runtime.getState();
    document.getElementById('status').textContent = navigator.onLine ? 'Prepared online' : 'Restored offline';
  },
  async capture() {
    const response = await fetch('/api/v1/sales-invoice-official-receipt/invoices', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({companyId:'${context.companyId}',customerId:1,netAmount:'112.00'})
    });
    return response.json();
  }
};
window.fixture.boot().catch(error => { window.fixture.error = error.message; document.getElementById('status').textContent = error.message; });
`
		const server = createServer(async (request, response) => {
			const path = new URL(request.url, "http://fixture.local").pathname
			calls.push({ path, method: request.method, rsc: request.headers.rsc === "1" })
			// These deliberately never respond: they must not delay preparation.
			if (path === "/accounting/unrelated-slow" || request.headers.rsc === "1") return
			const send = (type, body) => {
				response.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" })
				response.end(body)
			}
			if (path === "/offline-worker.js") {
				response.setHeader("Service-Worker-Allowed", "/")
				return send("application/javascript", workerSource)
			}
			if (path === "/_next/static/offline-fixture.js") return send("application/javascript", script)
			if (path === "/_next/static/offline-fixture.css")
				return send("text/css", "body{font-family:system-ui;color:#123}")
			if (path === "/api/v1/offline/context")
				return send("application/json", JSON.stringify(context))
			if (path === "/api/v1/customers") return send("application/json", JSON.stringify(customers))
			if (path === "/api/v1/products-services")
				return send("application/json", JSON.stringify([{ id: 1, name: "Synthetic item" }]))
			if (path === "/api/setup/issuing-scope")
				return send("application/json", JSON.stringify(issuingScope))
			if (path === "/api/v1/einvoice/offline-serial-sync") {
				let body = ""
				for await (const chunk of request) body += chunk
				const invoice = JSON.parse(body)
				synchronized.push(invoice)
				return send(
					"application/json",
					JSON.stringify({
						id: 42,
						mutationId: invoice.idempotencyKey,
						recordId: "42",
						referenceNo: "000042",
						invoiceNo: "000042",
						finalNumber: "000042",
						renumbered: false,
						offlineReference: invoice.offlineReference,
						offlineCreatedAt: invoice.createdAt,
					})
				)
			}
			if (path.startsWith("/api/")) return send("application/json", "[]")
			return send("text/html", html)
		})
		let browser
		try {
			await new Promise((resolve, reject) => {
				server.once("error", reject)
				server.listen(0, "127.0.0.1", resolve)
			})
			const origin = `http://127.0.0.1:${server.address().port}`
			browser = await chromium.launch({ channel: "chrome", headless: true })
			const browserContext = await browser.newContext({ serviceWorkers: "allow" })
			const page = await browserContext.newPage()
			await page.goto(`${origin}/accounting/sales-invoice`)
			await page.waitForFunction(
				() => document.getElementById("status").textContent === "Prepared online"
			)
			await waitUntil(async () => {
				const snapshots = await page.evaluate(() => window.qacctgOffline.listSnapshots())
				return snapshots.some(row => row.url === "/api/setup/issuing-scope")
			}, "The invoice setup snapshot was not saved.")
			assert.equal(await page.evaluate(() => window.fixture.error), undefined)
			assert.ok(!calls.some(call => call.path === "/accounting/unrelated-slow"))
			await browserContext.setOffline(true)
			await page.reload({ waitUntil: "domcontentloaded" })
			await page.waitForFunction(
				() => document.getElementById("status").textContent === "Restored offline"
			)
			assert.deepEqual(await page.evaluate(() => window.fixture.customers), customers)
			assert.deepEqual(await page.evaluate(() => window.fixture.issuingScope), issuingScope)
			assert.deepEqual(await page.evaluate(() => window.fixture.queryCache), {
				savedCustomer: "Offline browser customer",
			})
			const invoice = await page.evaluate(() => window.fixture.capture())
			assert.equal(invoice.pendingSync, true)
			assert.equal(invoice.invoiceNo, invoice.offlineReference)
			assert.equal(invoice.status, "draft")
			assert.equal(invoice.postingStatus, "not_posted")
			assert.match(invoice.id, /^tmp_/)
			assert.match(invoice.offlineReference, /^OFF-\d{8}-\d{9}-[0-9A-F]{32}$/)
			assert.equal(
				await page.evaluate(async () => (await window.qacctgOffline.getState()).pending),
				1
			)
			assert.equal(synchronized.length, 0)
			await browserContext.setOffline(false)
			await page.evaluate(() => window.qacctgOffline.sync(true))
			await waitUntil(async () => {
				const state = await page.evaluate(() => window.qacctgOffline.getState())
				return state.pending === 0 && state.failed === 0 && !state.syncing
			}, "The queued invoice did not finish synchronizing.")
			assert.equal(
				synchronized.length,
				1,
				JSON.stringify({
					calls,
					state: await page.evaluate(() => window.qacctgOffline.getState()),
					queue: await page.evaluate(() => window.qacctgOffline.listMutations()),
				})
			)
			assert.equal(synchronized[0].payload.customerId, 1)
			assert.equal(synchronized[0].provisionalNumber, 42)
			assert.equal(synchronized[0].payload.companyId, context.companyId)
			assert.equal(
				await page.evaluate(async () => (await window.qacctgOffline.getState()).failed),
				0
			)
			await browserContext.close()
		} finally {
			await browser?.close()
			server.closeAllConnections()
			await new Promise(resolve => server.close(resolve))
		}
	}
)
