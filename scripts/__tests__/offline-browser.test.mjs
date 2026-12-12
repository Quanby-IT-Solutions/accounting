import assert from "node:assert/strict"
import { createHash } from "node:crypto"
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
	"a phone-sized prepared workspace restores drafts, retries an unconfirmed sync, and retains the receipt",
	{ skip: !enabled, timeout: 60_000 },
	async () => {
		const { chromium } = createRequire(resolve(root, "apps/backend/package.json"))("playwright")
		const reference = load("packages/contracts/src/offline-invoice.ts")
		const runtime = load("apps/web/features/offline/lib/offline-runtime.ts", {
			"@repo/contracts/offline-invoice": reference,
		})
		const shell = load("apps/web/features/offline/lib/offline-shell.ts", {
			"@repo/contracts/product-identity": load("packages/contracts/src/product-identity.ts"),
			"./offline-runtime": runtime,
		})
		const captureRoute = load("apps/web/app/offline/route.ts", {
			"node:crypto": { createHash },
			"@/features/offline/lib/offline-shell": shell,
		})
		const worker = load("apps/web/app/offline-worker.js/route.ts")
		const workerSource = await worker.GET().text()
		const preparation = compile("apps/web/features/offline/lib/offline-preparation.ts")
		const context = {
			userId: "browser-fixture-user",
			companyId: "browser-fixture-company",
			branchId: 17,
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
		const queryKey = `query:${context.userId}:${context.companyId}:branch:${context.branchId}`
		const calls = []
		const synchronized = []
		const draftRequests = []
		const savedDraftReceipts = new Map()
		let returnConfirmedReceipt = false
		const html = `<!doctype html><html data-qacctg-workspace=""><head><title>Offline browser verification</title><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/_next/static/offline-fixture.css"></head><body><h1>Offline browser verification</h1><p id="status">Starting</p><script src="/_next/static/offline-fixture.js"></script></body></html>`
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
      await runtime.writeQueryCache('${queryKey}', { savedCustomer: 'Offline browser customer' });
    } else if (!saved.context || saved.context.userId !== '${context.userId}' || saved.context.companyId !== '${context.companyId}') {
      throw new Error('The saved workspace did not restore for the same account and company.');
    }
    window.fixture.customers = await (await fetch('/api/v1/customers')).json();
    window.fixture.issuingScope = await (await fetch('/api/setup/issuing-scope')).json();
    window.fixture.queryCache = await runtime.readQueryCache('${queryKey}');
    window.fixture.state = await runtime.getState();
    document.getElementById('status').textContent = navigator.onLine ? 'Prepared online' : 'Restored offline';
  },
  async capture() {
    const response = await fetch('/api/v1/sales-invoice-official-receipt/invoices', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({companyId:'${context.companyId}',branchId:${context.branchId},customerId:1,netAmount:'112.00'})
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
			if (path === "/offline") {
				const capture = captureRoute.GET()
				response.writeHead(capture.status, Object.fromEntries(capture.headers))
				return response.end(await capture.text())
			}
			if (
				[
					"/brand/invoices-ph-horizontal-full.svg",
					"/brand/invoices-ph-horizontal-reversed.svg",
					"/invoices-ph-icons/favicon.svg",
				].includes(path)
			)
				return send("image/svg+xml", readFileSync(resolve(root, `apps/web/public${path}`)))
			if (
				["/brand/fonts/inter-variable.ttf", "/brand/fonts/parkinsans-variable.ttf"].includes(path)
			)
				return send("font/ttf", readFileSync(resolve(root, `apps/web/public${path}`)))
			if (path === "/_next/static/offline-fixture.js") return send("application/javascript", script)
			if (path === "/_next/static/offline-fixture.css")
				return send("text/css", "body{font-family:system-ui;color:#123}")
			if (path === "/api/v1/offline/context")
				return send("application/json", JSON.stringify(context))
			if (path === "/api/v1/customers") return send("application/json", JSON.stringify(customers))
			if (path === "/api/v1/products-services")
				return send(
					"application/json",
					JSON.stringify([{ id: 1, name: "Synthetic item", unitPrice: "112.00", unit: "each" }])
				)
			if (path === "/api/setup/issuing-scope")
				return send("application/json", JSON.stringify(issuingScope))
			if (path === "/api/v1/offline/sync") {
				let body = ""
				for await (const chunk of request) body += chunk
				const draft = JSON.parse(body)
				draftRequests.push(draft)
				if (!savedDraftReceipts.has(draft.mutationId)) {
					savedDraftReceipts.set(draft.mutationId, {
						kind: "sales-draft",
						mutationId: draft.mutationId,
						recordId: "43",
						referenceNo: "DRAFT-000043",
						syncedAt: new Date().toISOString(),
						offlineReference: draft.offlineReference,
						offlineCreatedAt: draft.createdAt,
					})
				}
				const receipt = savedDraftReceipts.get(draft.mutationId)
				// Model one saved draft whose first response is unusable on the device.
				return send(
					"application/json",
					JSON.stringify(returnConfirmedReceipt ? receipt : { ...receipt, recordId: "" })
				)
			}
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
			const browserContext = await browser.newContext({
				serviceWorkers: "allow",
				viewport: { width: 390, height: 844 },
				isMobile: true,
				hasTouch: true,
			})
			const invoiceUrl = `${origin}/accounting/sales-invoice`
			const captureUrl = `${origin}/offline?returnTo=%2Faccounting%2Fsales-invoice&reason=connection`
			const pageErrors = []
			const openPage = async () => {
				const next = await browserContext.newPage()
				next.on("pageerror", error => pageErrors.push(error.message))
				return next
			}
			let page = await openPage()
			const reopen = async (url = invoiceUrl) => {
				await page.close()
				page = await openPage()
				const response = await page.goto(url, { waitUntil: "domcontentloaded" })
				assert.equal(response.status(), 200)
				if (url === invoiceUrl) await page.getByText("Restored offline", { exact: true }).waitFor()
				else {
					assert.match(response.headers()["content-security-policy"], /script-src 'sha256-/)
					assert.match(response.headers()["content-security-policy"], /font-src 'self'/)
					await page.getByRole("heading", { name: "Draft queue" }).waitFor()
					await page.waitForFunction(() => document.querySelector(".brand-full")?.naturalWidth > 0)
					assert.match(await page.title(), /invoices\.ph/)
					assert.equal(
						await page.evaluate(async () => {
							const weights = ["400 14px Inter", "700 26px Parkinsans"]
							const fonts = await Promise.all(weights.map(weight => document.fonts.load(weight)))
							return fonts.every(matches => matches.some(font => font.status === "loaded"))
						}),
						true
					)
				}
			}
			const queue = () => page.evaluate(() => window.qacctgOffline.listMutations())
			await page.goto(invoiceUrl)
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
			const [originalInvoice] = await queue()
			await reopen()
			assert.deepEqual(await queue(), [originalInvoice])
			assert.equal(
				await page.evaluate(async () => (await window.qacctgOffline.getState()).pending),
				1
			)
			assert.equal(synchronized.length, 0)
			await browserContext.setOffline(false)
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
			assert.equal(synchronized[0].payload.netAmount, "112.00")
			assert.equal(synchronized[0].idempotencyKey, originalInvoice.id)
			assert.equal(synchronized[0].offlineReference, originalInvoice.offlineReference)
			assert.equal(synchronized[0].createdAt, originalInvoice.createdAt)
			assert.equal((await queue())[0].result.referenceNo, "000042")
			assert.equal(
				await page.evaluate(async () => (await window.qacctgOffline.getState()).failed),
				0
			)

			await browserContext.setOffline(true)
			await reopen(captureUrl)
			assert.ok(
				await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
				"The offline form must fit a phone viewport."
			)
			await page.locator("#sale-customer").selectOption("1")
			await page.locator('[name="line-product"]').selectOption("1")
			await page.locator('[name="line-quantity"]').fill("2")
			await page.locator("#save-draft").click()
			await page
				.locator("#draft-notice")
				.getByText(/Saved on this device/)
				.waitFor()
			const draft = (await queue()).find(row => row.kind === "sales-draft")
			assert.match(draft.offlineReference, /^OFF-\d{8}-\d{9}-[0-9A-F]{32}$/)
			assert.deepEqual(draft.payload.lineItems, [
				{
					productServiceId: 1,
					description: "Synthetic item",
					unit: "each",
					quantity: "2",
					unitPrice: "112.00",
					discountAmount: "0",
					vatInclusive: true,
				},
			])
			await reopen(captureUrl)
			await page
				.locator("#queue-content")
				.getByText(draft.offlineReference, { exact: false })
				.waitFor()
			const storedDraft = () => queue().then(rows => rows.find(row => row.id === draft.id))
			assert.equal((await storedDraft()).status, "pending")
			assert.equal((await storedDraft()).offlineReference, draft.offlineReference)
			assert.deepEqual((await storedDraft()).payload, draft.payload)
			assert.equal(draftRequests.length, 0)

			await browserContext.setOffline(false)
			await waitUntil(async () => {
				const state = await page.evaluate(() => window.qacctgOffline.getState())
				return draftRequests.length > 0 && !state.syncing && Boolean(state.error)
			}, "The malformed acknowledgment did not surface a retryable sync error.")
			assert.equal(savedDraftReceipts.size, 1)
			assert.equal((await storedDraft()).status, "pending")
			assert.equal((await storedDraft()).result, undefined)

			await browserContext.setOffline(true)
			await reopen(captureUrl)
			assert.equal((await storedDraft()).status, "pending")
			returnConfirmedReceipt = true
			await browserContext.setOffline(false)
			await waitUntil(async () => {
				return (await storedDraft())?.status === "synced"
			}, "The device did not save the confirmed receipt after the retry.")
			assert.ok(draftRequests.length >= 2)
			assert.equal(savedDraftReceipts.size, 1)
			assert.ok(draftRequests.every(request => request.mutationId === draft.id))
			assert.ok(draftRequests.every(request => request.offlineReference === draft.offlineReference))
			for (const request of draftRequests) assert.deepEqual(request.payload, draft.payload)
			const review = page.getByRole("link", { name: "Review synced draft" })
			await review.waitFor()
			assert.equal(
				await review.getAttribute("href"),
				"/accounting/sales-invoice?search=DRAFT-000043"
			)

			await browserContext.setOffline(true)
			await reopen(captureUrl)
			await page
				.locator("#queue-content")
				.getByText("DRAFT-000043", { exact: false })
				.first()
				.waitFor()
			assert.equal((await storedDraft()).result.recordId, "43")
			assert.equal((await storedDraft()).result.offlineReference, draft.offlineReference)
			assert.equal((await storedDraft()).result.syncedAt, savedDraftReceipts.get(draft.id).syncedAt)
			assert.deepEqual(pageErrors, [])
			await browserContext.close()
		} finally {
			await browser?.close()
			server.closeAllConnections()
			await new Promise(resolve => server.close(resolve))
		}
	}
)
