/**
 * RON-366: what the mobile app relies on when it sends and cancels branch
 * requests: a refusal names its field, and the same request sent again never
 * makes a second one. RON-367: a refused review is audited.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { Client } from "pg"

import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	PLATFORM_DEMO_USER_ID,
} from "./support/harness-backend"

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")
const DETAILS = {
	code: "366",
	tinBranchSuffix: "00366",
	name: "Mobile Branch",
	address: "1 Example Street",
	rdo: "RDO 081 Cebu City North",
}

describe("Branch requests from the mobile app (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let client: Awaited<ReturnType<HarnessBackend["signIn"]>>

	beforeAll(async () => {
		process.env.E2E_BRANCH_APPROVAL = "true"
		buildBackend()
		await db.connect()
		await backend.start([PLATFORM_DEMO_USER_ID])
		client = await backend.signIn(demoAccount("admin@north.demo.quanby.example"))
	}, 600_000)

	afterAll(async () => {
		delete process.env.E2E_BRANCH_APPROVAL
		await backend.dispose()
		await db.end()
	})

	const send = (details: object, key: string, withCertificate = true) => {
		const boundary = "----branch-request-mobile-e2e"
		const body = [
			`--${boundary}\r\nContent-Disposition: form-data; name="request"\r\n\r\n${JSON.stringify({ details, keep: [] })}\r\n`,
			...(withCertificate
				? [
						`--${boundary}\r\nContent-Disposition: form-data; name="bir-registration"; filename="cor.pdf"\r\nContent-Type: application/pdf\r\n\r\n${PDF.toString("latin1")}\r\n`,
					]
				: []),
			`--${boundary}--\r\n`,
		].join("")
		return client.call("POST", "/branch-requests", Buffer.from(body, "latin1"), {
			"content-type": `multipart/form-data; boundary=${boundary}`,
			"idempotency-key": key,
		})
	}
	const openWithCode = async () =>
		(await client.call("GET", "/branch-requests")).json.filter(
			(item: any) => item.details.code === DETAILS.code
		)

	it("names the refused field", async () => {
		const suffix = await send({ ...DETAILS, tinBranchSuffix: "1" }, randomUUID())
		expect(suffix.status).toBe(400)
		expect(suffix.json.error.details).toEqual({ field: "tinBranchSuffix" })
		const certificate = await send(DETAILS, randomUUID(), false)
		expect(certificate.status).toBe(400)
		expect(certificate.json.error.details).toEqual({ field: "bir-registration" })
		expect(await openWithCode()).toEqual([])
	})

	it("makes one request, however often it is sent", async () => {
		const key = randomUUID()
		expect((await send(DETAILS, key)).status).toBe(201)
		// The answer may be the stored one or a 409; there is never a second.
		expect([201, 409]).toContain((await send(DETAILS, key)).status)
		const other = await send(DETAILS, randomUUID())
		expect(other.status).toBe(409)
		expect(other.json.error.details).toEqual({ field: "code" })
		expect(await openWithCode()).toHaveLength(1)
	})

	it("cancels once, and a repeated cancellation changes nothing", async () => {
		const [{ id, version }] = await openWithCode()
		const key = { "idempotency-key": randomUUID() }
		const path = `/branch-requests/${id}/cancel`
		expect((await client.call("POST", path, { version }, key)).status).toBe(200)
		expect([200, 409]).toContain((await client.call("POST", path, { version }, key)).status)
		expect((await client.call("POST", path, { version: version + 1 }, key)).status).toBe(409)
		expect(await openWithCode()).toEqual([])
	})

	it("audits an account that may not review, and still answers 403", async () => {
		const denials = async () =>
			(
				await db.query(
					"SELECT activity, new_values FROM audit_logs WHERE module = 'onboarding' AND user_id = $1 ORDER BY id",
					[client.user.id]
				)
			).rows
		// Other specs in the same run may have been refused too.
		const before = (await denials()).length
		const id = randomUUID()
		expect((await client.call("GET", "/onboarding/branch-requests?page=1")).status).toBe(403)
		const decision = { version: 0, decision: "approve" }
		expect(
			(await client.call("POST", `/onboarding/branch-requests/${id}/decision`, decision)).status
		).toBe(403)
		expect(
			(await client.call("GET", `/onboarding/branch-requests/${id}/documents/${id}`)).status
		).toBe(403)
		const rows = (await denials()).slice(before)
		expect(rows).toHaveLength(3)
		expect(rows[0].activity).toBe("Denied branch request review (administrator required)")
		// An unmarked review route stays as it was.
		expect((await client.call("GET", "/onboarding/review")).status).toBe(403)
		expect(await denials()).toHaveLength(before + 3)
	})
})
