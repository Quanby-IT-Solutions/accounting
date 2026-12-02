import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const ts = createRequire(resolve(root, "package.json"))("typescript")
const jsx = (type, props) => ({ type, props })
const id = "e4f156d2-657c-4b01-80a9-b49a8d0a1320"
const time = "2026-11-28T07:30:45.123Z"
const baseSubmission = {
	id,
	invoiceId: 42,
	documentNo: "000042",
	environment: "certification",
	status: "awaiting_result",
	attemptCount: 1,
	nextRetryAt: null,
	submitId: "bir-test-submit",
	submittedAt: time,
	acceptedAt: null,
	lastError: null,
	createdAt: time,
	updatedAt: time,
	canRetry: false,
}
function nodes(value) {
	if (Array.isArray(value)) return value.flatMap(nodes)
	if (!value || typeof value !== "object") return []
	if (typeof value.type === "function") return nodes(value.type(value.props))
	return [value, ...nodes(value.props?.children)]
}
function text(value) {
	if (Array.isArray(value)) return value.map(text).join(" ")
	if (value === null || value === undefined || typeof value === "boolean") return ""
	if (typeof value !== "object") return String(value)
	if (typeof value.type === "function") return text(value.type(value.props))
	return text(value.props?.children)
}
function fixture({
	submission = baseSubmission,
	healthError = false,
	listError = false,
	loading = false,
	canRetry = false,
} = {}) {
	const state = {
		health: {
			environment: "certification",
			enabled: true,
			ready: true,
			missingConfig: [],
			integrationStatus: "gated",
			gateReasons: ["Approved standalone schema pending", "Authorized sandbox pending"],
		},
		detail: submission ? { ...submission, canRetry, attempts: [] } : null,
		pending: false,
		retryError: false,
		rejectRetry: false,
	}
	const requests = [],
		reads = []
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(
			readFileSync(
				resolve(root, "apps/web/features/bir-eis/components/bir-eis-status-panel.tsx"),
				"utf8"
			),
			{
				compilerOptions: {
					module: ts.ModuleKind.CommonJS,
					target: ts.ScriptTarget.ES2022,
					jsx: ts.JsxEmit.ReactJSX,
				},
			}
		).outputText,
		{
			module,
			exports: module.exports,
			require(name) {
				if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" }
				if (name === "@/core/components/ui/badge") return { Badge: "Badge" }
				if (name === "@/core/components/ui/button") return { Button: "Button" }
				if (name === "@/features/bir-eis/api/use-bir-eis")
					return {
						useBirEisHealthQuery: enabled => {
							reads.push({ kind: "health", enabled })
							return { data: state.health, isError: healthError }
						},
						useBirEisSubmissionsQuery: (input, enabled) => {
							reads.push({ kind: "list", input, enabled })
							return {
								data: listError || loading ? undefined : submission ? [submission] : [],
								isError: listError,
								isLoading: loading,
							}
						},
						useBirEisSubmissionQuery: submissionId => {
							reads.push({ kind: "detail", id: submissionId })
							return { data: state.detail, isError: false, isLoading: false }
						},
						useRetryBirEisSubmissionMutation: () => ({
							isPending: state.pending,
							isError: state.retryError,
							mutateAsync: async payload => {
								requests.push(payload)
								if (state.rejectRetry) {
									state.retryError = true
									throw new Error("test retry failure")
								}
								return { ...submission, status: "queued" }
							},
						}),
					}
				throw new Error(`Unexpected EIS panel import: ${name}`)
			},
		}
	)
	const render = (props = {}) =>
		module.exports.BirEisStatusPanel({
			invoiceId: 42,
			postingStatus: "posted",
			recordOrigin: "system_issued",
			...props,
		})
	return {
		state,
		requests,
		reads,
		render,
		nodes: props => nodes(render(props)),
		text: props => text(render(props)),
	}
}

test("a submit ID and HTTP receipt remain recorded sandbox evidence behind the hard gate", () => {
	const f = fixture()
	const content = f.text()
	assert.match(content, /BIR sandbox reporting/)
	assert.match(
		content,
		/Transmission is gated pending an approved standalone invoice schema and an authorized sandbox/
	)
	assert.match(content, /Recorded: awaiting sandbox result/)
	assert.match(content, /Sandbox submit ID bir-test-submit/)
	assert.match(content, /do not validate the standalone invoice schema/)
	assert.doesNotMatch(content, /Accepted by BIR/)
	assert.equal(f.requests.length, 0)
})

test("draft and historical invoices remain gated and perform no submission reads", () => {
	for (const props of [{ postingStatus: "not_posted" }, { recordOrigin: "historical" }]) {
		const f = fixture({ submission: { ...baseSubmission, status: "accepted", acceptedAt: time } })
		const content = f.text(props)
		assert.match(content, /Draft invoices cannot be submitted|not automatically submitted/)
		assert.match(content, /Transmission is gated/)
		assert.doesNotMatch(content, /Accepted by BIR/)
		assert.equal(f.reads.filter(read => read.kind === "detail").length, 0)
		assert.equal(
			f.reads.every(read => read.enabled === false),
			true
		)
	}
})

test("past acceptance is explicitly sandbox-only and does not approve the current standalone schema", () => {
	const f = fixture({ submission: { ...baseSubmission, status: "accepted", acceptedAt: time } })
	assert.match(f.text(), /Accepted in sandbox \(recorded\)/)
	assert.match(
		f.text(),
		/do not validate the standalone invoice schema or establish production acceptance or BIR approval/
	)
	assert.match(f.text(), /PHT/)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
})

test("fully configured credentials and a stale server retry grant cannot unlock transmission", () => {
	const f = fixture({
		submission: { ...baseSubmission, status: "retry", canRetry: true },
		canRetry: true,
	})
	assert.equal(f.state.health.enabled, true)
	assert.equal(f.state.health.ready, true)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
	assert.match(f.text(), /Recorded retry state/)
	assert.match(f.text(), /Approved standalone schema pending/)
	assert.match(f.text(), /Authorized sandbox pending/)
	assert.doesNotMatch(f.text(), /configuration is ready|Retry certification submission/)
	assert.equal(f.requests.length, 0)
})

test("configuration problems and read errors remain explicit rather than appearing unqueued or accepted", () => {
	const f = fixture({ submission: { ...baseSubmission, status: "configuration_required" } })
	f.state.health = {
		environment: "certification",
		enabled: false,
		ready: false,
		missingConfig: ["BIR_EIS_CERT_APPLICATION_ID"],
	}
	assert.match(f.text(), /Transmission is gated/)
	assert.match(f.text(), /An approved standalone invoice schema is pending/)
	assert.doesNotMatch(f.text(), /configuration is ready/)
	const failed = fixture({ healthError: true, listError: true })
	assert.match(failed.text(), /could not be loaded/)
	assert.match(failed.text(), /BIR gate status is unavailable.*Transmission remains gated/)
	assert.doesNotMatch(failed.text(), /No sandbox submission is recorded|Accepted by BIR/)
})

test("a failed gate read preserves recorded sandbox acceptance without allowing its stale retry grant", () => {
	const f = fixture({
		healthError: true,
		submission: { ...baseSubmission, status: "accepted", acceptedAt: time, canRetry: true },
		canRetry: true,
	})
	assert.match(f.text(), /BIR gate status is unavailable.*Transmission remains gated/)
	assert.match(f.text(), /Accepted in sandbox \(recorded\)/)
	assert.match(f.text(), /do not validate the standalone invoice schema/)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
	assert.equal(f.requests.length, 0)
})

test("attempt history shows the recorded operation, HTTP result and sanitized error without raw bodies", () => {
	const f = fixture({
		submission: { ...baseSubmission, status: "rejected", lastError: "Invalid invoice field" },
	})
	f.state.detail.attempts = [
		{
			id,
			action: "inquiry",
			attemptNo: 1,
			status: "rejected",
			httpStatus: 200,
			startedAt: time,
			completedAt: time,
			error: "Invalid invoice field",
			requestBody: "private-unexposed-body",
		},
	]
	assert.match(f.text(), /Sandbox result inquiry/)
	assert.match(f.text(), /HTTP 200/)
	assert.match(f.text(), /Invalid invoice field/)
	assert.doesNotMatch(f.text(), /private-unexposed-body|Accepted by BIR/)
})

for (const health of [
	undefined,
	{ enabled: true, ready: true, missingConfig: [] },
	{ integrationStatus: "ready", enabled: true, ready: true, gateReasons: [] },
]) {
	test(`missing or stale gate data fails closed: ${JSON.stringify(health)}`, () => {
		const f = fixture({
			submission: { ...baseSubmission, status: "needs_review", canRetry: true },
			canRetry: true,
		})
		f.state.health = health
		assert.match(f.text(), /Transmission is gated/)
		assert.match(f.text(), /An approved standalone invoice schema is pending/)
		assert.match(f.text(), /Needs review/)
		assert.equal(
			f.nodes().some(node => node.type === "Button"),
			false
		)
		assert.equal(f.requests.length, 0)
	})
}

test("partial acceptance lists each BIR document outcome while the overall submission still needs review", () => {
	const f = fixture({
		submission: { ...baseSubmission, status: "needs_review", lastError: "EIS_PARTIALLY_ACCEPTED" },
	})
	f.state.detail.attempts = [
		{
			id,
			action: "inquiry",
			attemptNo: 1,
			status: "needs_review",
			httpStatus: 200,
			startedAt: time,
			completedAt: time,
			error: "EIS_PARTIALLY_ACCEPTED",
			documentResults: [
				{ invoiceUid: "VATABLE-UID", status: "accepted", code: "EIS_ACCEPTED" },
				{ invoiceUid: "EXEMPT-UID", status: "rejected", code: "EIS_REJECTED" },
			],
		},
	]
	assert.match(f.text(), /VATABLE-UID\s*:\s*Accepted in sandbox/)
	assert.match(f.text(), /EXEMPT-UID\s*:\s*Rejected in sandbox/)
	assert.match(f.text(), /Needs review/)
	assert.doesNotMatch(f.text(), /Accepted by BIR/)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
})
