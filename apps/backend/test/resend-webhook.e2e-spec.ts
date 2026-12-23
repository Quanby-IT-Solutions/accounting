/**
 * Resend webhook (owner, 2026-12-19): a signed delivery event about a buyer
 * invoice email is recorded once in `audit_logs` and shows in the invoice
 * list as `buyerEmailProviderStatus`. Unsigned, wrongly signed or replayed
 * events change nothing; events about other emails are ignored.
 *
 * Runs only through the harness (`pnpm --filter @repo/e2e-web backend-e2e`);
 * the database is thrown away. The signing key is made up for this test.
 */
import { createHmac, randomUUID } from "node:crypto"
import { Client } from "pg"

import { buildBackend, demoAccount, HarnessBackend } from "./support/harness-backend"

const ADMIN = "admin@north.demo.quanby.example"
const KEY = Buffer.from("synthetic-e2e-resend-signing-key")
const SECRET = `whsec_${KEY.toString("base64")}`

describe("Resend webhook statuses (e2e)", () => {
	const db = new Client({ connectionString: process.env.E2E_HARNESS_DATABASE_URL })
	const backend = new HarnessBackend()
	let admin: Awaited<ReturnType<HarnessBackend["signIn"]>>
	let workspace: Record<string, string> = {}
	let invoiceId = 0
	const messageId = randomUUID()

	const post = (payload: unknown, id = `msg_${randomUUID()}`, signingKey = KEY) => {
		const body = JSON.stringify(payload)
		const timestamp = String(Math.floor(Date.now() / 1000))
		const signature = createHmac("sha256", signingKey)
			.update(`${id}.${timestamp}.${body}`)
			.digest("base64")
		return fetch(`${backend.base}/api/v1/webhooks/resend`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"svix-id": id,
				"svix-timestamp": timestamp,
				"svix-signature": `v1,${signature}`,
			},
			body,
		})
	}
	const providerRows = async () =>
		Number(
			(
				await db.query<{ n: string }>(
					`SELECT count(*) AS n FROM audit_logs WHERE new_values->>'protocol' = 'buyer-invoice-provider-event-v1'
					 AND new_values->>'messageId' = $1`,
					[messageId]
				)
			).rows[0]!.n
		)
	const listed = async () => {
		const list = await admin.call(
			"GET",
			"/sales-invoice-official-receipt/invoices",
			undefined,
			workspace
		)
		expect(list.status).toBe(200)
		return (list.json as any[]).find(row => row.id === invoiceId)
	}

	beforeAll(async () => {
		buildBackend()
		await db.connect()
		await backend.start(undefined, { RESEND_WEBHOOK_SECRET: SECRET })
		admin = await backend.signIn(demoAccount(ADMIN))
		const company = admin.user.companyId
		const branches = await admin.call("GET", "/branch-workspaces")
		const head = branches.json.branches.find((branch: any) => branch.isHeadOffice)
		workspace = {
			"x-workspace-user-id": admin.user.id,
			"x-workspace-company-id": company,
			"x-workspace-branch-id": String(head.id),
		}
		const [vat] = (
			await db.query<{ id: number }>(
				`SELECT id FROM tax_configurations WHERE company_id = $1 AND code = 'VAT12'`,
				[company]
			)
		).rows
		const created = await admin.call(
			"POST",
			"/sales-invoice-official-receipt/invoices",
			{
				companyId: company,
				transactionDate: new Date().toISOString().slice(0, 10),
				lineItems: [
					{ description: "Webhook item", quantity: "1", unitPrice: "100.00", taxConfigId: vat!.id },
				],
			},
			workspace
		)
		expect(created.status).toBeLessThan(300)
		invoiceId = created.json.id
		// The SMTP outcome the server records after Resend accepts an email.
		const event = (
			await db.query<{ id: number }>(
				`INSERT INTO invoice_delivery_events (company_id, sales_invoice_id, status) VALUES ($1, $2, 'sent') RETURNING id`,
				[company, invoiceId]
			)
		).rows[0]!.id
		await db.query(
			`INSERT INTO audit_logs (company_id, branch_id, action, module, entity_name, entity_id, activity, new_values)
			 VALUES ($1, $2, 'export', 'sales-invoice', 'invoice_delivery_events', $3, 'Buyer invoice SMTP attempt sent', $4)`,
			[
				company,
				head.id,
				String(event),
				JSON.stringify({
					protocol: "buyer-invoice-delivery-v1",
					eventId: event,
					attemptId: event,
					channel: "smtp",
					messageId,
					status: "sent",
				}),
			]
		)
		await db.query(`UPDATE sales_invoice SET buyer_delivery_status = 'sent' WHERE id = $1`, [
			invoiceId,
		])
	}, 300_000)

	afterAll(async () => {
		await backend.dispose()
		await db.end()
	})

	it("refuses an unsigned or wrongly signed event", async () => {
		const wrong = await post(
			{ type: "email.delivered", data: { email_id: messageId } },
			undefined,
			Buffer.from("other")
		)
		expect(wrong.status).toBe(401)
		expect(await providerRows()).toBe(0)
		expect((await listed()).buyerEmailProviderStatus).toBeUndefined()
	})

	it("records delivered, then opened, once each; a replay adds nothing", async () => {
		const delivered = await post({ type: "email.delivered", data: { email_id: messageId } })
		expect(delivered.status).toBe(200)
		expect((await listed()).buyerEmailProviderStatus).toBe("delivered")
		const id = `msg_${randomUUID()}`
		expect((await post({ type: "email.opened", data: { email_id: messageId } }, id)).status).toBe(
			200
		)
		expect((await post({ type: "email.opened", data: { email_id: messageId } }, id)).status).toBe(
			200
		)
		expect(await providerRows()).toBe(2)
		expect((await listed()).buyerEmailProviderStatus).toBe("opened")
		// A late "delivered" does not hide the open.
		await post({ type: "email.delivered", data: { email_id: messageId } })
		expect((await listed()).buyerEmailProviderStatus).toBe("opened")
	})

	it("ignores events about other emails and unknown types", async () => {
		const before = await providerRows()
		const other = await post({ type: "email.delivered", data: { email_id: randomUUID() } })
		expect(other.status).toBe(200)
		expect((await other.json()).result).toBe("ignored")
		const unknown = await post({ type: "contact.created", data: { email_id: messageId } })
		expect((await unknown.json()).result).toBe("ignored")
		expect(await providerRows()).toBe(before)
	})
})
