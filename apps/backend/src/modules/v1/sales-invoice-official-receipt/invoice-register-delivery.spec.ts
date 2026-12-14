import { PgDialect } from "drizzle-orm/pg-core"

import { requireCompanyActor } from "@/common/security/actor-policy"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/security/actor-policy", () => ({
	...jest.requireActual("@/common/security/actor-policy"),
	requireCompanyActor: jest.fn(),
}))
jest.mock("./invoice-register", () => ({
	...jest.requireActual("./invoice-register"),
	assertRegisterAccess: jest.fn(),
}))
jest.mock("@/modules/document-archive/document-archive.service", () => ({
	DocumentArchiveService: class {},
}))
jest.mock("@/modules/v1/accounting-engine/canonical-posting.service", () => ({
	CanonicalPostingService: class {},
}))
jest.mock("@/modules/v1/payments/payments.service", () => ({ PaymentsService: class {} }))

function fixture(events: unknown[]) {
	jest.mocked(requireCompanyActor).mockResolvedValue({
		id: "staff",
		companyId: "company-a",
		homeCompanyId: "company-a",
		isAdmin: false,
		branchId: 3,
		role: "accountant",
	} as never)
	const record = {
		id: 5,
		companyId: "company-a",
		branchId: 3,
		customerId: null,
		status: "posted",
		recordOrigin: "system_issued",
	}
	const query: any = {
		from: () => query,
		where: () => query,
		orderBy: () => query,
		limit: () => query,
		offset: async () => [record],
	}
	const db = {
		select: jest.fn(() => query),
		execute: jest
			.fn(async (_query: unknown) => [{ id: 3 }] as unknown[])
			.mockResolvedValueOnce([{ id: 3 }])
			.mockResolvedValueOnce(events),
	}
	const service = new SalesInvoiceOfficialReceiptService(
		{} as never,
		{} as never,
		{} as never
	) as any
	service.db = db
	service.hydrateInvoices = jest.fn(async (rows: unknown[]) => rows)
	return { service, db }
}

it("adds buyer openings to a register page, within the company and branch", async () => {
	const f = fixture([
		{ invoiceId: "5", mode: "qr" },
		{ invoiceId: "5", mode: "email" },
		{ invoiceId: "5", mode: "created" },
		{ invoiceId: "99", mode: "link" },
	])

	const [row] = await f.service.list({ limit: 25, offset: 0 }, "staff")

	expect(row).toMatchObject({
		id: 5,
		source: expect.any(String),
		buyerAccessModes: ["email", "qr"],
		buyerCreatedModes: ["link", "qr"],
	})
	const query = new PgDialect().sqlToQuery(f.db.execute.mock.calls.at(-1)![0] as never)
	expect(query.params).toEqual(["company-a", 3, "buyer-invoice-share-v1", '["5"]'])
})

it("leaves a register row without openings as it was", async () => {
	const f = fixture([])

	const [row] = await f.service.list({ limit: 25, offset: 0 }, "staff")

	expect(row).not.toHaveProperty("buyerAccessModes")
	expect(row).not.toHaveProperty("buyerCreatedModes")
})
