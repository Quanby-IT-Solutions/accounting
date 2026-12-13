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

test("shows the provider acknowledgment ID separately from the client submission ID", () => {
	const panel = fixture()
	panel.state.detail.acknowledgmentId = "cert-test-ack-001"
	assert.match(panel.text(), /BIR submit ID bir-test-submit/)
	assert.match(panel.text(), /Acknowledgment ID cert-test-ack-001/)
	assert.match(panel.text(), /Awaiting BIR result/)
})

function fixture({
	submission = baseSubmission,
	healthError = false,
	listError = false,
	loading = false,
	canRetry = false,
} = {}) {
	const state = {
		health: { environment: "certification", enabled: true, ready: true, missingConfig: [] },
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
				if (name === "@/core/components/ui/alert")
					return { Alert: "Alert", AlertDescription: "AlertDescription", AlertTitle: "AlertTitle" }
				if (name === "@/core/components/ui/badge") return { Badge: "Badge" }
				if (name === "@/core/components/ui/button") return { Button: "Button" }
				if (name === "@/core/components/ui/skeleton") return { Skeleton: "Skeleton" }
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

test("a submit ID and HTTP receipt do not appear as BIR acceptance", () => {
	const f = fixture()
	const content = f.text()
	assert.match(content, /test submissions to the BIR certification environment/)
	assert.match(content, /Awaiting BIR result/)
	assert.match(content, /BIR submit ID bir-test-submit/)
	assert.doesNotMatch(content, /Accepted by BIR/)
	assert.equal(f.requests.length, 0)
})

test("an unposted invoice without a submission shows the posting prompt", () => {
	const f = fixture({ submission: null })
	const content = f.text({ postingStatus: "not_posted" })
	assert.match(content, /Post the invoice to create a certification submission/)
	assert.doesNotMatch(content, /Accepted by BIR/)
	assert.deepEqual(
		f.reads.map(({ kind, enabled }) => ({ kind, enabled })),
		[
			{ kind: "health", enabled: true },
			{ kind: "list", enabled: true },
		]
	)
})

test("historical invoices exclude automatic submissions even if cached evidence is available", () => {
	const f = fixture({ submission: { ...baseSubmission, status: "accepted", acceptedAt: time } })
	const content = f.text({ recordOrigin: "historical" })
	assert.match(content, /Historical source records are excluded from automatic EIS certification/)
	assert.doesNotMatch(content, /Accepted by BIR/)
	assert.deepEqual(
		f.reads.map(({ kind, enabled }) => ({ kind, enabled })),
		[
			{ kind: "health", enabled: false },
			{ kind: "list", enabled: false },
		]
	)
})

test("acceptance is displayed only from the recorded certification outcome", () => {
	const f = fixture({ submission: { ...baseSubmission, status: "accepted", acceptedAt: time } })
	assert.match(f.text(), /Accepted by BIR \(certification\)/)
	assert.match(f.text(), /PHT/)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
})

test("only a server-authorized retry is offered and it does not invent a successful outcome", async () => {
	const denied = fixture({ submission: { ...baseSubmission, status: "retry" } })
	assert.equal(
		denied.nodes().some(node => node.type === "Button"),
		false
	)
	const f = fixture({ submission: { ...baseSubmission, status: "retry" }, canRetry: true })
	const button = f.nodes().find(node => node.type === "Button")
	await button.props.onClick()
	assert.equal(f.requests.length, 1)
	assert.equal(f.requests[0].id, id)
	assert.deepEqual(Object.keys(f.requests[0]), ["id"])
	assert.match(f.text(), /Retry scheduled/)
	assert.doesNotMatch(f.text(), /Accepted by BIR/)
	f.state.pending = true
	const pending = f.nodes().find(node => node.type === "Button")
	assert.equal(pending.props.disabled, true)
	await pending.props.onClick()
	assert.equal(f.requests.length, 1)
})

test("configuration problems and read errors remain explicit rather than appearing unqueued or accepted", () => {
	const f = fixture({ submission: { ...baseSubmission, status: "configuration_required" } })
	f.state.health = {
		environment: "certification",
		enabled: false,
		ready: false,
		missingConfig: ["BIR_EIS_CERT_APPLICATION_ID"],
	}
	assert.match(f.text(), /transmission is disabled/)
	assert.match(f.text(), /BIR_EIS_CERT_APPLICATION_ID/)
	const failed = fixture({ healthError: true, listError: true })
	assert.match(failed.text(), /could not be loaded/)
	assert.doesNotMatch(failed.text(), /No certification submission is recorded|Accepted by BIR/)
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
	assert.match(f.text(), /Result inquiry/)
	assert.match(f.text(), /HTTP 200/)
	assert.match(f.text(), /Invalid invoice field/)
	assert.doesNotMatch(f.text(), /private-unexposed-body|Accepted by BIR/)
})

test("a failed retry leaves the last recorded status visible", async () => {
	const f = fixture({ submission: { ...baseSubmission, status: "needs_review" }, canRetry: true })
	f.state.rejectRetry = true
	await f
		.nodes()
		.find(node => node.type === "Button")
		.props.onClick()
	await Promise.resolve()
	assert.match(f.text(), /The retry could not be requested/)
	assert.match(f.text(), /Needs review/)
	assert.doesNotMatch(f.text(), /Accepted by BIR/)
})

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
	assert.match(f.text(), /VATABLE-UID\s*:\s*Accepted/)
	assert.match(f.text(), /EXEMPT-UID\s*:\s*Rejected/)
	assert.match(f.text(), /Needs review/)
	assert.doesNotMatch(f.text(), /Accepted by BIR/)
	assert.equal(
		f.nodes().some(node => node.type === "Button"),
		false
	)
})
