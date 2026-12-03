import { drizzle } from "drizzle-orm/node-postgres"
import { Pool } from "pg"

import { DocumentArchiveService } from "./document-archive.service"
import { createInvoiceQrBulkRepository, refreshCompanyInvoiceQr } from "./invoice-qr-refresh"
import { runInvoiceQrRefreshCommand } from "./invoice-qr-refresh-command"
import { inspectDocumentArchiveSchema } from "./schema-command"

jest.mock("dotenv/config", () => ({}))
jest.mock("pg", () => ({ Pool: jest.fn() }))
jest.mock("drizzle-orm/node-postgres", () => ({ drizzle: jest.fn() }))
jest.mock("@repo/db/client", () => ({
	databaseConnectionOptions: jest.fn(() => ({ connectionString: "private-test-connection" })),
}))
jest.mock("@repo/db/schema", () => ({ schema: {} }))
jest.mock("../s3/s3.service", () => ({ S3Service: jest.fn() }))
jest.mock("./document-archive.service", () => ({ DocumentArchiveService: jest.fn() }))
jest.mock("./invoice-qr-refresh", () => ({
	...jest.requireActual("./invoice-qr-refresh"),
	createInvoiceQrBulkRepository: jest.fn(),
	refreshCompanyInvoiceQr: jest.fn(),
}))
jest.mock("./schema-command", () => ({ inspectDocumentArchiveSchema: jest.fn() }))

const args = [
	"--expected-database",
	"test_records",
	"--company-id",
	"company-a",
	"--actor-id",
	"operator:qr",
]
const environment = {
	DATABASE_URL: "postgres://synthetic.invalid/test_records",
	FRONTEND_URL: "https://invoices.example.test/app",
}
describe("standalone document-only QR command wiring", () => {
	beforeEach(() => jest.resetAllMocks())
	it("does not connect when target arguments or QR configuration are missing", async () => {
		await expect(runInvoiceQrRefreshCommand([], environment)).rejects.toThrow()
		await expect(
			runInvoiceQrRefreshCommand(args, { DATABASE_URL: environment.DATABASE_URL })
		).rejects.toThrow(/FRONTEND_URL/)
		expect(Pool).not.toHaveBeenCalled()
	})
	it("owns one bounded pool, avoids lifecycle hooks, passes exact company/operator and closes the pool", async () => {
		const pool = { on: jest.fn(), end: jest.fn().mockResolvedValue(undefined) }
		jest.mocked(Pool).mockImplementation(() => pool as never)
		const db = { transaction: jest.fn() }
		jest.mocked(drizzle).mockReturnValue(db as never)
		const refreshInvoiceQr = jest.fn()
		jest.mocked(DocumentArchiveService).mockImplementation(() => ({ refreshInvoiceQr }) as never)
		jest.mocked(createInvoiceQrBulkRepository).mockReturnValue({ marker: "repository" } as never)
		jest
			.mocked(refreshCompanyInvoiceQr)
			.mockResolvedValue({ mode: "preview", issuedInvoices: 81 } as never)
		await expect(runInvoiceQrRefreshCommand(args, environment)).resolves.toMatchObject({
			mode: "preview",
			issuedInvoices: 81,
		})
		expect(Pool).toHaveBeenCalledWith(
			expect.objectContaining({ max: 1, connectionTimeoutMillis: 5000, query_timeout: 20000 })
		)
		expect(refreshCompanyInvoiceQr).toHaveBeenCalledWith(
			{
				expectedDatabase: "test_records",
				companyId: "company-a",
				actorId: "operator:qr",
				apply: false,
			},
			{ marker: "repository" }
		)
		const adapter = jest.mocked(createInvoiceQrBulkRepository).mock.calls[0]!
		await adapter[1]("company-a", 42, "operator:qr")
		expect(refreshInvoiceQr).toHaveBeenCalledWith(
			"company-a",
			42,
			"operator:qr",
			environment.FRONTEND_URL,
			{ operatorMarker: true }
		)
		jest
			.mocked(inspectDocumentArchiveSchema)
			.mockResolvedValue({ status: "compatible", validColumns: true })
		await expect(adapter[2]()).resolves.toBe(true)
		expect(pool.end).toHaveBeenCalledTimes(1)
		expect(db.transaction).not.toHaveBeenCalled()
	})
	it("closes its pool on failure and propagates only to the CLI's sanitized error boundary", async () => {
		const pool = { on: jest.fn(), end: jest.fn().mockResolvedValue(undefined) }
		jest.mocked(Pool).mockImplementation(() => pool as never)
		jest.mocked(refreshCompanyInvoiceQr).mockRejectedValue(new Error("synthetic failure"))
		await expect(runInvoiceQrRefreshCommand(args, environment)).rejects.toThrow("synthetic failure")
		expect(pool.end).toHaveBeenCalledTimes(1)
	})
})
