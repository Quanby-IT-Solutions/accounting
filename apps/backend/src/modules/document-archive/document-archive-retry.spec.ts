import { Logger } from "@nestjs/common"

import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn() }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

function fixture() {
	const execute = jest.fn().mockResolvedValue([])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	return {
		execute,
		drain: () => (service as unknown as { drain(): Promise<void> }).drain(),
	}
}

describe("document archive background retry diagnostics", () => {
	let warn: jest.SpyInstance
	let log: jest.SpyInstance
	beforeEach(() => {
		warn = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => {})
		log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => {})
	})
	afterEach(() => jest.restoreAllMocks())

	it("reports the wrapped database cause without leaking SQL, connection values, or arbitrary codes", async () => {
		const f = fixture()
		const privateValue = "postgres://private-user:private-password@private-host/private-db"
		f.execute.mockRejectedValueOnce(
			Object.assign(new Error(`Failed query with ${privateValue}`), {
				code: privateValue,
				cause: Object.assign(new Error(`relation unavailable: ${privateValue}`), { code: "42P01" }),
			})
		)
		await expect(f.drain()).resolves.toBeUndefined()
		expect(warn).toHaveBeenCalledWith(
			"Document archive processing unavailable [42P01]; check the document archive schema migration; durable retry will continue"
		)
		expect(JSON.stringify(warn.mock.calls)).not.toContain(privateValue)
	})

	it("keeps retrying while throttling identical failures, reports changed causes, and announces recovery once", async () => {
		const f = fixture()
		const now = jest.spyOn(Date, "now").mockReturnValue(0)
		f.execute.mockRejectedValue({ cause: { code: "ECONNREFUSED" } })
		await f.drain()
		now.mockReturnValue(15_000)
		await f.drain()
		expect(f.execute).toHaveBeenCalledTimes(2)
		expect(warn).toHaveBeenCalledTimes(1)
		now.mockReturnValue(60_000)
		await f.drain()
		expect(warn).toHaveBeenCalledTimes(2)
		f.execute.mockRejectedValue({ cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } })
		await f.drain()
		expect(warn).toHaveBeenCalledTimes(3)
		expect(warn).toHaveBeenLastCalledWith(
			"Document archive processing unavailable [DEPTH_ZERO_SELF_SIGNED_CERT]; check the configured database TLS certificate; durable retry will continue"
		)
		f.execute.mockResolvedValue([])
		await f.drain()
		await f.drain()
		expect(log).toHaveBeenCalledTimes(1)
		expect(log).toHaveBeenCalledWith(
			"Document archive database processing recovered; durable retries remain active"
		)
		f.execute.mockRejectedValue({ cause: { code: "DEPTH_ZERO_SELF_SIGNED_CERT" } })
		await f.drain()
		expect(warn).toHaveBeenCalledTimes(4)
	})

	it("uses a generic diagnostic for untrusted errors and handles circular causes", async () => {
		const f = fixture()
		const error: { code: string; cause?: unknown } = { code: "private connection detail" }
		error.cause = error
		f.execute.mockRejectedValue(error)
		await f.drain()
		expect(warn).toHaveBeenCalledWith(
			"Document archive processing unavailable [UNKNOWN]; check database connectivity and availability; durable retry will continue"
		)
		expect(JSON.stringify(warn.mock.calls)).not.toContain("private connection detail")
	})
})
