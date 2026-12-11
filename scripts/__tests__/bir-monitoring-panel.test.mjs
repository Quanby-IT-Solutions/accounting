import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
function renderChildren(node) {
	if (Array.isArray(node)) return node.map(renderChildren)
	if (typeof node?.type === "function") return renderChildren(node.type(node.props))
	return node?.props
		? { ...node, props: { ...node.props, children: renderChildren(node.props.children) } }
		: node
}
function load(file, imports, globals = {}) {
	const module = { exports: {} }
	const path = resolve(root, "apps/web/app/(site)/(public)/bir-monitoring", file)
	const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
		compilerOptions: {
			jsx: ts.JsxEmit.ReactJSX,
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2022,
		},
	})
	vm.runInNewContext(outputText, {
		module,
		exports: module.exports,
		require: name => {
			if (name === "react/jsx-runtime") return { jsx, jsxs: jsx }
			assert.ok(name in imports, name)
			return imports[name]
		},
		...globals,
	})
	return module.exports
}
test("monitoring uses regular sign-in and password change and opens without a tenant assignment", async () => {
	let session = null
	const { default: page } = load("page.tsx", {
		"next/navigation": {
			redirect: path => {
				throw new Error(path)
			},
		},
		"@/core/lib/return-path": {
			loginRedirectPath: p => "/login?redirect=" + p,
			passwordChangeRedirectPath: p => "/force-password-change?redirect=" + p,
		},
		"@/core/lib/security-policy": { requiresPasswordChange: user => user.mustChangePassword },
		"@/services/better-auth/auth-server": {
			getSession: async () => session,
			SessionVerificationError: class extends Error {},
		},
		"@/features/auth/components/session-recovery": { SessionRecovery: "SessionRecovery" },
		"./monitoring-panel": { MonitoringPanel: "MonitoringPanel" },
	})
	await assert.rejects(page(), /login\?redirect=\/bir-monitoring/)
	session = { session: { id: "session" }, user: { companyId: null, mustChangePassword: true } }
	await assert.rejects(page(), /force-password-change\?redirect=\/bir-monitoring/)
	session.user.mustChangePassword = false
	assert.equal((await page()).type, "MonitoringPanel")
})

function fixture(responseFor, onSignOut = () => {}) {
	let cursor = 0,
		dirty = true,
		effects = [],
		tree
	const slots = [],
		requests = []
	const requestOptions = []
	const online = { onLine: true },
		window = new EventTarget(),
		document = new EventTarget()
	document.visibilityState = "visible"
	function useEffect(effect, deps) {
		const i = cursor++
		if (!slots[i] || deps.some((dep, k) => !Object.is(dep, slots[i].deps[k]))) {
			const prior = slots[i]
			effects.push(() => {
				prior?.cleanup?.()
				slots[i] = { deps, cleanup: effect() }
			})
		}
	}
	const { MonitoringPanel } = load(
		"monitoring-panel.tsx",
		{
			"react": {
				useState(initial) {
					const i = cursor++
					if (!(i in slots)) slots[i] = initial
					return [
						slots[i],
						update => {
							const next = typeof update === "function" ? update(slots[i]) : update
							if (!Object.is(next, slots[i])) {
								slots[i] = next
								dirty = true
							}
						},
					]
				},
				useEffect,
				useLayoutEffect: useEffect,
				useRef(initial) {
					return (slots[cursor++] ??= { current: initial })
				},
			},
			"@/core/components/ui/button": { Button: "Button" },
			"@/features/auth/api/session.hooks": { useSignOutMutation: () => ({ mutate: onSignOut }) },
			"@/core/lib/return-path": { loginRedirectPath: p => p },
			"./company-export": { CompanyExport: "CompanyExport" },
			"./loading": { default: "Loading", __esModule: true },
		},
		{
			window,
			document,
			navigator: online,
			AbortController,
			URLSearchParams,
			fetch: async (url, options) => {
				assert.equal(options.cache, "no-store")
				assert.equal(options.credentials, "same-origin")
				requests.push(url)
				requestOptions.push(options)
				return responseFor(url, options)
			},
		}
	)
	async function flush() {
		for (let i = 0; i < 10; i++) {
			if (dirty) {
				cursor = 0
				dirty = false
				tree = MonitoringPanel()
				for (const fn of effects.splice(0)) fn()
			}
			await new Promise(r => setImmediate(r))
		}
	}
	return {
		requests,
		requestOptions,
		flush,
		clickSignOut() {
			const walk = node =>
				Array.isArray(node)
					? node.map(walk).find(Boolean)
					: node?.props &&
						(node.type === "Button" && node.props.children === "Sign out"
							? node
							: walk(node.props.children))
			walk(tree).props.onClick()
		},
		offline() {
			online.onLine = false
			window.dispatchEvent(new Event("offline"))
		},
		selectCategory(value) {
			const walk = node =>
				Array.isArray(node)
					? node.map(walk).find(Boolean)
					: node?.props &&
						(node.type === "select" && node.props.children?.[0]?.props?.value === "invoices"
							? node
							: walk(node.props.children))
			walk(tree).props.onChange({ target: { value } })
		},
		acknowledge() {
			const walk = node =>
				Array.isArray(node)
					? node.map(walk).find(Boolean)
					: node?.props &&
						(node.type === "Button" && node.props.children === "Acknowledge receipt"
							? node
							: walk(node.props.children))
			walk(renderChildren(tree)).props.onClick()
		},
		selectExerciseType(value) {
			const walk = node =>
				Array.isArray(node)
					? node.map(walk).find(Boolean)
					: node?.props &&
						(node.type === "select" && node.props.id === "monitoring-exercise-type"
							? node
							: walk(node.props.children))
			walk(tree).props.onChange({ target: { value } })
		},
		get output() {
			return JSON.stringify(renderChildren(tree))
		},
	}
}
test("empty, forbidden and offline fallback directories never request a taxpayer report", async () => {
	for (const [response, message] of [
		[() => Response.json({ companies: [] }), "no active company grants"],
		[() => new Response(null, { status: 403 }), "does not have access"],
		[
			() =>
				Response.json(
					{ companies: [{ id: "other", name: "Other" }] },
					{ headers: { "X-QAcctg-Offline-Data": "1" } }
				),
			"could not be loaded",
		],
	]) {
		const f = fixture(response)
		await f.flush()
		assert.deepEqual(f.requests, ["/api/v1/bir-monitoring/companies"])
		assert.ok(f.output.includes(message))
	}
})

test("assigned officers receive and acknowledge the exact shared operational report version", async () => {
	const company = { id: "granted", name: "Granted company" }
	const id = "11111111-1111-4111-8111-111111111111"
	const sha256 = "c".repeat(64)
	let acknowledgedAt = null
	const f = fixture((url, options) => {
		if (url.endsWith("/companies")) return Response.json({ companies: [company] })
		if (url.endsWith("operational-filing-acknowledgment")) {
			assert.equal(options.method, "POST")
			assert.equal(options.headers["Content-Type"], "application/json")
			assert.deepEqual(JSON.parse(options.body), { companyId: company.id, id, sha256 })
			acknowledgedAt = "2026-12-10T03:20:00.000Z"
			return Response.json({ companyId: company.id, id, sha256, acknowledgedAt })
		}
		const query = new URL(url, "https://app.test").searchParams
		const year = Number(query.get("year"))
		if (!url.includes("/operational-filings?"))
			return Response.json({ company, year, kind: query.get("kind"), page: 1, records: [] })
		return Response.json({
			companyId: company.id,
			year,
			page: 1,
			hasMore: false,
			filings: [
				{
					id,
					from: `${year}-12-01`,
					to: `${year}-12-03`,
					sha256,
					publishedAt: "2026-12-08T03:20:00.000Z",
					acknowledgedAt,
				},
			],
		})
	})
	await f.flush()
	f.selectCategory("operational-filings")
	await f.flush()
	assert.match(f.output, new RegExp(`/operational-filing\\?companyId=granted&id=${id}`))
	assert.match(f.output, /Acknowledge receipt/)
	f.acknowledge()
	await f.flush()
	assert.match(f.output, /Portal receipt acknowledged/)
	assert.doesNotMatch(f.output, /Acknowledge receipt/)
	assert.equal(f.requests.filter(request => request.includes("/operational-filings?")).length, 2)
	f.offline()
	await f.flush()
	assert.doesNotMatch(f.output, new RegExp(id))
})

test("a stale officer acknowledgment aborts on scope change and can be retried after returning", async () => {
	const company = { id: "granted", name: "Granted company" }
	const id = "11111111-1111-4111-8111-111111111111"
	const sha256 = "c".repeat(64)
	let finish
	const f = fixture(url => {
		if (url.endsWith("/companies")) return Response.json({ companies: [company] })
		if (url.endsWith("operational-filing-acknowledgment"))
			return new Promise(resolve => {
				finish = resolve
			})
		const query = new URL(url, "https://app.test").searchParams
		const year = Number(query.get("year"))
		if (!url.includes("/operational-filings?"))
			return Response.json({ company, year, kind: query.get("kind"), page: 1, records: [] })
		return Response.json({
			companyId: company.id,
			year,
			page: 1,
			hasMore: false,
			filings: [
				{
					id,
					from: `${year}-12-01`,
					to: `${year}-12-03`,
					sha256,
					publishedAt: "2026-12-08T03:20:00.000Z",
					acknowledgedAt: null,
				},
			],
		})
	})
	await f.flush()
	f.selectCategory("operational-filings")
	await f.flush()
	f.acknowledge()
	await f.flush()
	const signal = f.requestOptions.at(-1).signal
	assert.match(f.output, /Acknowledging…/)
	f.selectCategory("invoices")
	await f.flush()
	assert.equal(signal.aborted, true)
	f.selectCategory("operational-filings")
	await f.flush()
	finish(
		Response.json({ companyId: company.id, id, sha256, acknowledgedAt: "2026-12-10T03:20:00.000Z" })
	)
	await f.flush()
	assert.doesNotMatch(f.output, /Portal receipt acknowledged|Acknowledging…/)
	assert.match(f.output, /Acknowledge receipt/)
})

test("only verified adjustment reports render a direct PDF link for available credit memos", async () => {
	const company = { id: "granted", name: "Granted company" }
	const f = fixture(url => {
		if (url.includes("/companies")) return Response.json({ companies: [company] })
		const query = new URL(url, "https://app.test").searchParams
		return Response.json({
			company,
			year: Number(query.get("year")),
			kind: query.get("kind"),
			page: 1,
			records: [
				{ id: "21", reference: "CM-21", creditMemoPdfAvailable: true },
				{ id: "22", reference: "RF-22", creditMemoPdfAvailable: false },
			],
		})
	})
	await f.flush()
	assert.doesNotMatch(f.output, /credit-memo-pdf/)
	f.selectCategory("adjustments")
	await f.flush()
	assert.match(f.output, /credit-memo-pdf\?companyId=granted&adjustmentId=21/)
	assert.doesNotMatch(f.output, /credit-memo-pdf\?companyId=granted&adjustmentId=22/)
	f.offline()
	await f.flush()
	assert.doesNotMatch(f.output, /credit-memo-pdf/)
})

test("authorized invoice rows expose sales data and available original downloads", async () => {
	const company = { id: "granted", name: "Granted company" }
	const f = fixture(url => {
		if (url.includes("/companies")) return Response.json({ companies: [company] })
		const query = new URL(url, "https://app.test").searchParams
		return Response.json({
			company,
			year: Number(query.get("year")),
			kind: "invoices",
			page: 1,
			records: [
				{
					id: "31",
					reference: "INV-31",
					salesData: { grossAmount: "99999999999999.99", outputVat: "0.00" },
					issuedInvoicePdfAvailable: true,
					issuedInvoiceJsonAvailable: true,
				},
				{
					id: "32",
					reference: "INV-32",
					issuedInvoicePdfAvailable: false,
					issuedInvoiceJsonAvailable: true,
				},
			],
		})
	})
	await f.flush()
	assert.match(f.output, /Gross amount.*99999999999999\.99/)
	assert.match(f.output, /issued-invoice\?companyId=granted&invoiceId=31&format=pdf/)
	assert.match(f.output, /issued-invoice\?companyId=granted&invoiceId=31&format=json/)
	assert.match(f.output, /issued-invoice\?companyId=granted&invoiceId=32&format=json/)
	assert.doesNotMatch(f.output, /issued-invoice\?companyId=granted&invoiceId=32&format=pdf/)
	f.offline()
	await f.flush()
	assert.doesNotMatch(f.output, /issued-invoice\?|99999999999999/)
})

for (const [kind, evidence, details] of [
	[
		"archive",
		{ archiveMetadata: { invoiceId: 31, byteSize: 480, pdfSha256: "a".repeat(64) } },
		/Invoice ID.*31.*PDF bytes.*480.*PDF SHA-256/,
	],
	[
		"audit",
		{ auditEvidence: { actorId: "operator-7", activity: "Issued the invoice" } },
		/User ID.*operator-7.*Activity.*Issued the invoice/,
	],
]) {
	test(`the ${kind} report displays structured evidence for the selected taxpayer`, async () => {
		const company = { id: "granted", name: "Granted company" }
		const f = fixture(url => {
			if (url.includes("/companies")) return Response.json({ companies: [company] })
			const query = new URL(url, "https://app.test").searchParams
			return Response.json({
				company,
				year: Number(query.get("year")),
				kind: query.get("kind"),
				page: 1,
				records: [{ id: "123", reference: "INV-31", ...evidence }],
			})
		})
		await f.flush()
		assert.doesNotMatch(f.output, details)
		f.selectCategory(kind)
		await f.flush()
		assert.match(f.output, details)
	})
}

test("a scoped transmission report displays ACK timestamps and per-document rejection results", async () => {
	const company = { id: "granted", name: "Granted company" }
	const f = fixture(url => {
		if (url.includes("/companies")) return Response.json({ companies: [company] })
		const query = new URL(url, "https://app.test").searchParams
		return Response.json({
			company,
			year: Number(query.get("year")),
			kind: query.get("kind"),
			page: 1,
			records: [
				{
					id: "attempt-1",
					reference: "INV-2",
					status: "awaiting_result",
					detail: "CAS certification attempt",
					transmissionEvidence: {
						profile: "cas-v2.2",
						action: "submit",
						attemptNo: 1,
						preparedAt: "2026-11-28T07:00:35.000Z",
						isRetransmission: true,
					},
				},
				{
					id: "attempt-2",
					reference: "INV-2",
					status: "rejected",
					detail: "CAS certification attempt",
					transmissionEvidence: {
						profile: "cas-v2.2",
						action: "inquiry",
						attemptNo: 2,
						acknowledgmentId: "BIR-20261128150045-LOCAL",
						acknowledgedAt: "2026-11-28T07:00:46.000Z",
						providerRespondedAt: "2026-11-28T07:00:45.000Z",
						documentResults: [
							{
								invoiceUid: "202611282098765400000015",
								status: "rejected",
								code: "SYN004",
								message: "The document failed BIR schema validation.",
							},
						],
					},
				},
			],
		})
	})
	await f.flush()
	assert.doesNotMatch(f.output, /BIR-20261128150045-LOCAL/)
	f.selectCategory("transmission")
	await f.flush()
	assert.match(f.output, /Dispatch prepared.*2026-11-28T07:00:35\.000Z/)
	assert.match(f.output, /Dispatch type.*Retransmission/)
	assert.match(f.output, /Acknowledgment ID.*BIR-20261128150045-LOCAL/)
	assert.match(f.output, /Received by Quanby.*2026-11-28T07:00:46\.000Z/)
	assert.match(f.output, /BIR response time.*2026-11-28T07:00:45\.000Z/)
	assert.match(f.output, /SYN004.*The document failed BIR schema validation/)
	f.offline()
	await f.flush()
	assert.doesNotMatch(f.output, /BIR-20261128150045-LOCAL/)
})

test("officers can review all five continuity exercise types and filter the assigned taxpayer's records", async () => {
	const company = { id: "granted", name: "Granted company" }
	const exerciseTypes = ["continuity", "recovery", "backup", "failover", "incident-response"]
	let wrongFilter = false
	const f = fixture(url => {
		if (url.includes("/companies")) return Response.json({ companies: [company] })
		const query = new URL(url, "https://app.test").searchParams
		const kind = query.get("kind")
		const exerciseType = query.get("exerciseType")
		assert.equal(query.get("companyId"), company.id)
		return Response.json({
			company,
			year: Number(query.get("year")),
			kind,
			page: Number(query.get("page")),
			...(exerciseType ? { exerciseType: wrongFilter ? "backup" : exerciseType } : {}),
			records:
				kind !== "continuity"
					? []
					: exerciseTypes
							.filter(type => !exerciseType || type === exerciseType)
							.map((type, i) => ({
								id: String(i + 20),
								occurredAt: "2026-11-02",
								reference: `EX-${type}`,
								status: type === "failover" ? "partial" : "pass",
								continuityEvidence: {
									exerciseType: type,
									performedOn: "2026-11-02",
									recordedAt: "2026-11-03T02:00:00.000Z",
									planVersion: "PLAN-2.1",
									evidenceReference: `EX-${type}`,
									result: type === "failover" ? "partial" : "pass",
								},
							})),
		})
	})
	await f.flush()
	assert.match(f.output, /Continuity and recovery tests/)
	f.selectCategory("continuity")
	await f.flush()
	assert.match(f.output, /Completed.*Test type.*Result.*Plan version.*Evidence reference.*Recorded/)
	for (const type of exerciseTypes) assert.match(f.output, new RegExp(`EX-${type}`))
	assert.match(f.output, /Disaster recovery/)
	assert.match(f.output, /Partial.*PLAN-2\.1.*EX-failover/)
	f.selectExerciseType("failover")
	await f.flush()
	assert.match(f.requests.at(-1), /kind=continuity&page=1&exerciseType=failover/)
	assert.match(f.output, /EX-failover/)
	assert.doesNotMatch(f.output, /EX-backup/)
	wrongFilter = true
	f.selectExerciseType("incident-response")
	await f.flush()
	assert.match(f.output, /response could not be verified/)
	assert.doesNotMatch(f.output, /EX-incident-response|EX-failover/)
	f.offline()
	await f.flush()
	assert.doesNotMatch(f.output, /PLAN-2\.1/)
})

test("report must match the selected scope, and going offline clears monitoring results", async () => {
	const company = { id: "granted", name: "Granted company" }
	for (const matches of [true, false]) {
		const f = fixture(url => {
			if (!url.includes("/records?")) return Response.json({ companies: [company] })
			const query = new URL(url, "https://app.test").searchParams
			assert.equal(query.get("companyId"), company.id)
			return Response.json({
				company: matches ? company : { id: "wrong" },
				year: Number(query.get("year")),
				kind: "invoices",
				page: 1,
				pageSize: 50,
				hasMore: false,
				records: [
					{
						id: "1",
						reference: "INVOICE-EXAMPLE",
						status: "issued",
						detail: "Issued",
						amount: "10.00",
						occurredAt: "2026-01-01",
					},
				],
			})
		})
		await f.flush()
		assert.equal(f.output.includes("INVOICE-EXAMPLE"), matches)
		f.offline()
		await f.flush()
		assert.ok(!f.output.includes("INVOICE-EXAMPLE"))
		assert.ok(!f.output.includes("Granted company"))
	}
})

test("signing out clears officer records before the session mutation finishes", async () => {
	const company = { id: "granted", name: "Granted company" }
	let signOutCalls = 0
	const f = fixture(
		url =>
			url.includes("/companies")
				? Response.json({ companies: [company] })
				: Response.json({
						company,
						year: Number(new URL(url, "https://app.test").searchParams.get("year")),
						kind: "invoices",
						page: 1,
						pageSize: 50,
						hasMore: false,
						records: [
							{
								id: "1",
								reference: "PRIVATE-REF",
								occurredAt: "2026-01-01",
								status: "paid",
								detail: "Invoice",
								amount: "1.00",
							},
						],
					}),
		() => {
			signOutCalls++
		}
	)
	await f.flush()
	assert.ok(f.output.includes("PRIVATE-REF"))
	const requestCount = f.requests.length
	f.clickSignOut()
	await f.flush()
	assert.equal(signOutCalls, 1)
	assert.match(f.output, /Signing out/)
	assert.ok(!f.output.includes("PRIVATE-REF"))
	assert.ok(!f.output.includes("Granted company"))
	assert.equal(f.requests.length, requestCount)
})
