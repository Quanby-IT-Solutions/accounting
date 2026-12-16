/**
 * RON-356: no route voids, retires or releases an invoice number. The RON-355
 * renumbering examples went when drafts stopped having numbers (owner,
 * 2026-12-17): see `invoice-number-at-posting.e2e-spec.ts`.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away.
 */
import { Client } from "pg"

import { v1Contract } from "@repo/contracts"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const STAFF = "branch-1@north.demo.quanby.example"
const INVOICES = "/sales-invoice-official-receipt/invoices"

describe("No route voids an invoice number (RON-356, e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let session: Awaited<ReturnType<HarnessBackend["signIn"]>> | null = null
	const staff = async () => (session ??= await backend.signIn(demoAccount(STAFF)))

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start()
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("no route voids, retires or releases an invoice number", async () => {
		const paths: string[] = []
		const walk = (node: unknown) => {
			if (!node || typeof node !== "object") return
			const procedure = (node as { "~orpc"?: { route?: { path?: string } } })["~orpc"]
			if (procedure) {
				if (procedure.route?.path) paths.push(procedure.route.path)
				return
			}
			for (const child of Object.values(node)) walk(child)
		}
		walk(v1Contract)
		expect(paths.length).toBeGreaterThan(0)
		expect(
			paths.filter(path => /void|retire|release/i.test(path) && path !== "/release-log")
		).toEqual([])
		const api = await staff()
		const id = (await db.query<{ id: number }>("SELECT max(id) AS id FROM sales_invoice")).rows[0]!
			.id
		for (const route of [
			`${INVOICES}/${id}/void-number`,
			`${INVOICES}/${id}/retire-number`,
			`${INVOICES}/${id}/release-number`,
			"/einvoice/invoice-numbers/void",
			"/einvoice/invoice-numbers/retire",
			"/einvoice/invoice-numbers/release",
		])
			expect((await api.call("POST", route, {})).status).toBe(404)
	})
})
