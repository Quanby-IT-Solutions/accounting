/**
 * Branch requests against the real backend: a branch outside the head office
 * exists only after a reviewer approves it, its registration changes only the
 * same way, and the older direct saves cannot skip either.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { randomUUID } from "node:crypto"
import { drizzle } from "drizzle-orm/node-postgres"
import { Client } from "pg"

import { ensureHeadOffice } from "../src/common/company/head-office"
import {
	buildBackend,
	demoAccount,
	HarnessBackend,
	messageOf,
	PLATFORM_DEMO_USER_ID,
} from "./support/harness-backend"

const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n")
const DETAILS = {
	code: "088",
	tinBranchSuffix: "00088",
	name: "Cebu Branch",
	address: "1 Osmena Boulevard, Cebu City",
	rdo: "RDO 081 Cebu City North",
}

describe("Branch requests (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	type Session = Awaited<ReturnType<HarnessBackend["signIn"]>>
	let client: Session
	let otherClient: Session
	let staff: Session
	let reviewer: Session

	beforeAll(async () => {
		process.env.E2E_BRANCH_APPROVAL = "true"
		buildBackend()
		await db.connect()
		await backend.start([PLATFORM_DEMO_USER_ID])
		client = await backend.signIn(demoAccount("admin@north.demo.quanby.example"))
		otherClient = await backend.signIn(demoAccount("admin@south.demo.quanby.example"))
		staff = await backend.signIn(demoAccount("branch-1@north.demo.quanby.example"))
		reviewer = await backend.signIn(demoAccount("platform@demo.quanby.example"))
	}, 600_000)

	afterAll(async () => {
		delete process.env.E2E_BRANCH_APPROVAL
		await backend.dispose()
		await db.end()
	})

	const send = (session: Session, request: unknown, kinds: string[] = []) => {
		const boundary = "----branch-request-e2e"
		const parts = [
			`--${boundary}\r\nContent-Disposition: form-data; name="request"\r\n\r\n${JSON.stringify(request)}\r\n`,
			...kinds.map(
				kind =>
					`--${boundary}\r\nContent-Disposition: form-data; name="${kind}"; filename="${kind}.pdf"\r\nContent-Type: application/pdf\r\n\r\n${PDF.toString("latin1")}\r\n`
			),
			`--${boundary}--\r\n`,
		]
		return session.call("POST", "/branch-requests", Buffer.from(parts.join(""), "latin1"), {
			"content-type": `multipart/form-data; boundary=${boundary}`,
		})
	}
	const branch = async (code = "088") =>
		(
			await db.query(
				"SELECT id, name, address, rdo_code, tin_branch_suffix, status, is_active FROM branches WHERE company_id = $1 AND series_code = $2",
				[client.user.companyId, code]
			)
		).rows[0]

	it("refuses a direct new branch on both routes", async () => {
		const answer = await client.call("POST", "/einvoice/branches", {
			code: "088",
			name: "Skipped",
			address: "Nowhere",
		})
		expect(answer.status).toBe(409)
		expect(messageOf(answer.json)).toContain("needs approval")
		const legacy = await client.call("POST", "/workspace-data/branches", {
			mode: "create",
			code: "088",
			name: "Skipped",
			address: "Nowhere",
			status: "Active",
		})
		expect(legacy.status).toBe(409)
		expect(await branch()).toBeUndefined()
		expect((await client.call("GET", "/einvoice/branches")).json.approvalRequired).toBe(true)
	})

	it("needs the certificate, and an administrator with the page", async () => {
		expect((await send(client, { details: DETAILS })).status).toBe(400)
		expect((await send(client, { details: DETAILS }, ["bir-notification"])).status).toBe(400)
		expect((await send(staff, { details: DETAILS }, ["bir-registration"])).status).toBe(403)
		expect(
			(await send(client, { details: { ...DETAILS, code: "000" } }, ["bir-registration"])).status
		).toBe(400)
	})

	it("goes from request to corrections to an approved, active branch", async () => {
		const sent = await send(client, { details: DETAILS }, ["bir-registration"])
		expect(sent.status).toBe(201)
		expect(sent.json).toMatchObject({ type: "new", status: "submitted", version: 0 })
		expect(sent.json.documents.map((item: any) => item.kind)).toEqual(["bir-registration"])
		expect(await branch()).toBeUndefined()
		const { id } = sent.json

		const twice = await send(client, { details: DETAILS }, ["bir-registration"])
		expect(twice.status).toBe(409)

		// Another company sees and reaches nothing.
		expect((await otherClient.call("GET", "/branch-requests")).json).toEqual([])
		const documentPath = `/branch-requests/${id}/documents/${sent.json.documents[0].id}`
		expect((await otherClient.call("GET", documentPath)).status).toBe(404)
		expect((await client.call("GET", documentPath)).status).toBe(200)

		// The client cannot approve its own request.
		const decision = `/onboarding/branch-requests/${id}/decision`
		const approve = { version: 0, decision: "approve" }
		expect((await client.call("POST", decision, approve)).status).toBe(403)
		expect((await client.call("GET", "/onboarding/branch-requests")).status).toBe(403)

		const queue = await reviewer.call("GET", "/onboarding/branch-requests?page=1&search=Cebu")
		expect(queue.status).toBe(200)
		expect(queue.json).toMatchObject({ total: 1, pending: 1 })
		expect((await reviewer.call("GET", `/onboarding${documentPath}`)).status).toBe(200)

		const asked = await reviewer.call("POST", decision, {
			version: 0,
			decision: "request_changes",
			corrections: [{ item: "address", remark: "Match the COR" }],
		})
		expect(asked.status).toBe(200)
		expect(asked.json).toMatchObject({ status: "changes_requested", version: 1 })

		const address = "2 Osmena Boulevard, Cebu City"
		const resent = await send(
			client,
			{ id, version: 1, details: { ...DETAILS, address }, keep: ["bir-registration"] },
			["pti-document"]
		)
		expect(resent.status).toBe(201)
		expect(resent.json).toMatchObject({ status: "submitted", updated: ["address", "pti-document"] })
		expect(resent.json).not.toHaveProperty("beforeCorrections")

		expect((await reviewer.call("POST", decision, approve)).status).toBe(409)
		const approved = await reviewer.call("POST", decision, { version: 2, decision: "approve" })
		expect(approved.status).toBe(200)
		const saved = await branch()
		expect(saved).toMatchObject({
			address,
			rdo_code: DETAILS.rdo,
			tin_branch_suffix: "00088",
			status: "active",
			is_active: true,
		})
		expect(approved.json.branchId).toBe(saved.id)
		expect((await client.call("GET", "/branch-requests")).json).toEqual([])
		const audits = await db.query(
			"SELECT activity FROM audit_logs WHERE module = 'branch-requests-v1' AND entity_id = $1 ORDER BY id",
			[id]
		)
		expect(audits.rows).toHaveLength(4)
	})

	it("changes an approved branch only through a request", async () => {
		const { id: branchId } = await branch()
		const direct = await client.call("POST", "/einvoice/branches", {
			id: branchId,
			code: "088",
			name: "Renamed",
			address: "Elsewhere",
		})
		expect(direct.status).toBe(409)
		// Turning it into the head office is not a way around it either.
		expect(
			(
				await client.call("POST", "/einvoice/branches", {
					id: branchId,
					code: "000",
					name: "Renamed",
					address: "Elsewhere",
				})
			).status
		).toBe(409)

		const details = { ...DETAILS, name: "Cebu Main Branch" }
		const change = await send(client, { branchId, details }, ["bir-registration"])
		expect(change.status).toBe(201)
		expect(change.json).toMatchObject({ type: "change", current: { name: "Cebu Branch" } })
		expect((await branch()).name).toBe("Cebu Branch")
		expect((await send(otherClient, { branchId, details }, ["bir-registration"])).status).toBe(404)

		const decision = `/onboarding/branch-requests/${change.json.id}/decision`
		expect(
			(await reviewer.call("POST", decision, { version: 0, decision: "approve" })).status
		).toBe(200)
		expect((await branch()).name).toBe("Cebu Main Branch")
	})

	it("cancels an open request and frees its code", async () => {
		const details = { ...DETAILS, code: "089", tinBranchSuffix: "00089" }
		const sent = await send(client, { details }, ["bir-registration"])
		const cancelled = await client.call("POST", `/branch-requests/${sent.json.id}/cancel`, {
			version: 0,
		})
		expect(cancelled.status).toBe(200)
		expect(cancelled.json.status).toBe("cancelled")
		expect((await send(client, { details }, ["bir-registration"])).status).toBe(201)
	})

	it("lets the administrator edit a request that waits for review", async () => {
		const details = { ...DETAILS, code: "090", tinBranchSuffix: "00090" }
		const sent = await send(client, { details }, ["bir-registration"])
		const { id, submittedAt } = sent.json
		const edit = (version: number, changes = {}, session = client) =>
			send(session, {
				id,
				version,
				details: { ...details, name: "Edited Branch", ...changes },
				keep: ["bir-registration"],
			})
		expect((await edit(0, {}, staff)).status).toBe(403)
		expect((await edit(0, {}, otherClient)).status).toBe(404)
		// 089 is another open request.
		expect((await edit(0, { code: "089" })).status).toBe(409)

		const edited = await edit(0)
		expect(edited.status).toBe(201)
		expect(edited.json).toMatchObject({
			id,
			status: "submitted",
			version: 1,
			submittedAt,
			details: { name: "Edited Branch" },
			documents: sent.json.documents,
		})
		expect(edited.json).not.toHaveProperty("updated")
		expect((await edit(0)).status).toBe(409)

		// The reviewer cannot decide on the version they saw before the edit.
		const decision = `/onboarding/branch-requests/${id}/decision`
		const decide = (version: number, body: object) =>
			reviewer.call("POST", decision, { version, ...body })
		expect((await decide(0, { decision: "approve" })).status).toBe(409)
		expect((await decide(1, { decision: "request_changes", note: "Fix the address" })).status).toBe(
			200
		)
		const address = "3 Osmena Boulevard, Cebu City"
		expect((await edit(2, { address })).json.updated).toEqual(["address"])
		// Still lists what answered the corrections after another edit.
		expect((await edit(3, { address, rdo: "RDO 082" })).json.updated).toEqual(["address", "rdo"])
		expect((await decide(4, { decision: "approve" })).status).toBe(200)
		expect(await branch("090")).toMatchObject({ name: "Edited Branch", address })
		expect((await edit(5)).status).toBe(409)
		const audits = await db.query(
			"SELECT activity FROM audit_logs WHERE module = 'branch-requests-v1' AND entity_id = $1 AND activity LIKE 'Edited%'",
			[id]
		)
		expect(audits.rows).toHaveLength(2)
	})

	it("still saves the head office directly", async () => {
		const directory = await client.call("GET", "/einvoice/branches")
		const head = directory.json.branches.find((item: any) => item.isHeadOffice)
		const answer = await client.call("POST", "/einvoice/branches", {
			id: head.id,
			code: "000",
			name: head.name,
			address: head.address,
		})
		expect(answer.status).toBe(200)
	})

	it("lists open requests beside the branches, for the administrator only", async () => {
		const { json } = await client.call("GET", "/einvoice/branches")
		expect(json.requests).toEqual([
			expect.objectContaining({
				type: "new",
				status: "submitted",
				branchId: null,
				details: expect.objectContaining({ code: "089" }),
			}),
		])
		expect((await otherClient.call("GET", "/einvoice/branches")).json.requests).toEqual([])
		expect((await staff.call("GET", "/einvoice/branches")).json.requests).toEqual([])
	})

	it("gives a company without one its main branch, once, and follows the Company Profile", async () => {
		const companyId = otherClient.user.companyId
		const mainBranches = async () =>
			(
				await db.query(
					"SELECT id, name, address, rdo_code, tin_branch_suffix, status FROM branches WHERE company_id = $1 AND is_head_office",
					[companyId]
				)
			).rows
		const company = async () =>
			(await db.query("SELECT * FROM companies WHERE id = $1", [companyId])).rows[0]
		await db.query(
			"UPDATE branches SET is_head_office = false, series_code = '077', code = '00077' WHERE company_id = $1 AND is_head_office",
			[companyId]
		)
		expect(await mainBranches()).toEqual([])

		const answers = await Promise.all(
			[1, 2, 3].map(() => otherClient.call("GET", "/branch-workspaces"))
		)
		expect(answers.map(answer => answer.status)).toEqual([200, 200, 200])
		expect(answers[0]!.json.branches[0]).toMatchObject({ name: "Head Office", isHeadOffice: true })
		const before = await company()
		const [main, ...more] = await mainBranches()
		expect(more).toEqual([])
		expect(main).toMatchObject({
			name: "Head Office",
			address: before.business_address,
			rdo_code: before.rdo_code,
			tin_branch_suffix: before.branch_code,
			status: "active",
		})

		const follow = async (previous: Record<string, unknown>) => {
			const orm = drizzle({ client: db })
			await orm.transaction(tx =>
				ensureHeadOffice(tx as never, companyId!, otherClient.user.id, previous)
			)
			return (await mainBranches())[0]
		}
		await db.query(
			"UPDATE companies SET business_address = 'New registered address' WHERE id = $1",
			[companyId]
		)
		expect(await follow(before)).toMatchObject({ id: main.id, address: "New registered address" })

		// An address edited on the branch itself is not overwritten.
		await db.query("UPDATE branches SET address = 'Edited here' WHERE id = $1", [main.id])
		const edited = await company()
		await db.query("UPDATE companies SET business_address = 'Another address' WHERE id = $1", [
			companyId,
		])
		expect(await follow(edited)).toMatchObject({ address: "Edited here" })
	})

	it("creates the main branch when an application is approved", async () => {
		const userId = randomUUID()
		const address = "5 Rizal Street, Legazpi City, Albay 4500"
		const document = (kind: string) => ({
			id: randomUUID(),
			kind,
			name: `${kind}.pdf`,
			size: PDF.length,
			mimeType: "application/pdf",
		})
		const submittedAt = new Date().toISOString()
		await db.query(
			"INSERT INTO users (id, name, email, email_verified) VALUES ($1, 'Applicant', $2, true)",
			[userId, `applicant-${userId}@example.test`]
		)
		await db.query(
			"INSERT INTO gam_page_collections (module_key, collection_key, payload) VALUES ('applicant-onboarding-v1', $1, $2)",
			[
				userId,
				JSON.stringify({
					status: "submitted",
					version: 1,
					details: {
						legalName: "Mayon Trading Corporation",
						tin: "987-123-654",
						branchCode: "00000",
						rdo: "RDO 067 Legazpi City",
						address,
						contactName: "Applicant",
						phone: "09170000000",
						taxpayerSize: "Small",
					},
					documents: [document("bir-registration"), document("representative-id")],
					reviewNote: null,
					submittedAt,
					consentedAt: submittedAt,
				}),
			]
		)
		const approved = await reviewer.call("POST", `/onboarding/review/${userId}/decision`, {
			version: 1,
			decision: "approve",
		})
		expect(approved.status).toBe(200)
		const { rows } = await db.query(
			"SELECT code, series_code, name, address, rdo_code, tin_branch_suffix, is_head_office, is_active, status FROM branches WHERE company_id = $1",
			[approved.json.companyId]
		)
		expect(rows).toEqual([
			{
				code: "00000",
				series_code: "000",
				name: "Head Office",
				address,
				rdo_code: "RDO 067 Legazpi City",
				tin_branch_suffix: "00000",
				is_head_office: true,
				is_active: true,
				status: "active",
			},
		])
	})
})
