/**
 * SET-1 (RF-2). Company Profile identity and registration saved from a native
 * client: the real built backend on the harness database.
 *
 *   - Loading (`module-records`) reads the saved company and creates nothing;
 *     a save round-trips the loaded record with the edits.
 *   - A TIN or Branch Code without its five-digit suffix, or a TIN Issuance or Business
 *     Registration Date after today (Asia/Manila), is refused with 400 and
 *     `error.details.field` naming the field; nothing changes.
 *   - A save bound to another company (a stale workspace) is refused, and
 *     neither company changes.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`).
 */
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend, messageOf } from "./support/harness-backend"

const NORTH_ADMIN = "admin@north.demo.quanby.example"
const SOUTH_COMPANY = "b6fe9000-253a-4a80-9fa6-000000000003"

function manilaDay(offsetDays: number) {
	return new Date(Date.now() + 8 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10)
}

describe("Company Profile identity and registration (SET-1, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let api: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let saved: Record<string, unknown> = {}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
		api = await backend.signIn(demoAccount(NORTH_ADMIN))
	}, 600_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	const companyCount = async () =>
		Number((await db.query("SELECT count(*) AS n FROM companies")).rows[0].n)
	const company = async (id: string) =>
		(
			await db.query(
				`SELECT trade_name, branch_code, business_registration_date::text AS reg, updated_at
				 FROM companies WHERE id = $1`,
				[id]
			)
		).rows[0]
	// The seeded TIN has no registered suffix yet; the user completes it.
	const TIN = "123-456-701-00000"
	const draftFrom = (record: Record<string, unknown>, edits: Record<string, unknown> = {}) => {
		const { id: _id, referenceNo: _ref, ...rest } = record
		return { ...rest, tin: TIN, ...edits }
	}
	const save = (draft: Record<string, unknown>, headers?: Record<string, string>) =>
		api.call("POST", "/setup/save-step", { step: "company", draft }, headers)

	it("loading reads the saved company and creates nothing", async () => {
		const before = await companyCount()
		const loaded = await api.call("GET", "/setup/module-records?module=company-profile")
		expect(loaded.status).toBe(200)
		expect(loaded.json.records).toHaveLength(1)
		saved = loaded.json.records[0]
		expect(saved).toMatchObject({
			id: api.user.companyId,
			legalName: expect.any(String),
			tin: expect.any(String),
		})
		expect(loaded.json.managedFields).toMatchObject({ softwareName: expect.any(String) })
		expect(await companyCount()).toBe(before)
	})

	it("an administrator saves edited identity facts; the rest of the profile is kept", async () => {
		const before = await companyCount()
		const answer = await save(
			draftFrom(saved, { tradeName: "North Trading SET-1", businessRegistrationDate: "2020-03-01" })
		)
		expect(answer.status).toBe(201)
		expect(answer.json).toMatchObject({ ok: true, step: "company", companyId: api.user.companyId })
		const reloaded = (await api.call("GET", "/setup/module-records?module=company-profile")).json
			.records[0]
		expect(reloaded).toMatchObject({
			tradeName: "North Trading SET-1",
			businessRegistrationDate: "2020-03-01",
			legalName: saved.legalName,
			tin: TIN,
			registeredEmail: saved.registeredEmail,
		})
		expect(await companyCount()).toBe(before)
		saved = reloaded
	})

	it.each([
		["tin", { tin: "123-456-701-0000" }, "TIN must be in the format 000-000-000-00000."],
		["branchCode", { branchCode: "1234" }, "Branch Code must contain exactly five digits."],
		[
			"businessRegistrationDate",
			{ businessRegistrationDate: manilaDay(1) },
			"Business Registration Date cannot be in the future.",
		],
		[
			"tinIssuanceDate",
			{ tinIssuanceDate: manilaDay(2) },
			"TIN Issuance Date cannot be in the future.",
		],
	])("%s is refused on its field and nothing changes", async (field, edits, message) => {
		const before = await company(api.user.companyId)
		const answer = await save(draftFrom(saved, edits))
		expect(answer.status).toBe(400)
		expect(messageOf(answer.json)).toBe(message)
		expect(answer.json.error.details).toEqual({ field })
		expect(await company(api.user.companyId)).toEqual(before)
	})

	it("today's date is accepted (not the future)", async () => {
		const answer = await save(draftFrom(saved, { businessRegistrationDate: manilaDay(0) }))
		expect(answer.status).toBe(201)
	})

	it("RF-2: a save bound to another company is refused; neither company changes", async () => {
		const north = await company(api.user.companyId)
		const south = await company(SOUTH_COMPANY)
		const answer = await save(draftFrom(saved, { tradeName: "Should not land" }), {
			"x-workspace-user-id": api.user.id,
			"x-workspace-company-id": SOUTH_COMPANY,
		})
		expect(answer.status).toBe(403)
		expect(await company(api.user.companyId)).toEqual(north)
		expect(await company(SOUTH_COMPANY)).toEqual(south)
	})

	it("logs no errors while running", () => {
		expect(backend.logs.filter(line => /\bERROR\b/.test(line))).toEqual([])
	})
})
