import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("Archive scheduling tests must use the mock database")
	}),
}))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

function fixture(backgroundJobs: string | undefined) {
	const environment = { ...process.env }
	if (backgroundJobs === undefined) delete environment.BACKGROUND_JOBS_ENABLED
	else environment.BACKGROUND_JOBS_ENABLED = backgroundJobs
	jest.replaceProperty(process, "env", environment)

	const execute = jest.fn().mockResolvedValue([])
	const service = new DocumentArchiveService({} as never, { execute } as never)
	return { execute, service }
}

describe("document archive background scheduling", () => {
	beforeEach(() => jest.useFakeTimers())
	afterEach(() => {
		jest.restoreAllMocks()
		jest.useRealTimers()
	})

	it("neither claims work at startup nor schedules a drain with background jobs disabled", () => {
		const { execute, service } = fixture("false")

		service.onModuleInit()

		expect(execute).not.toHaveBeenCalled()
		expect(jest.getTimerCount()).toBe(0)
	})

	it.each([undefined, "true"])(
		"drains at startup and polls while enabled (%s)",
		async backgroundJobs => {
			const { execute, service } = fixture(backgroundJobs)

			service.onModuleInit()
			expect(execute).toHaveBeenCalledTimes(1)

			await jest.advanceTimersByTimeAsync(15_000)
			expect(execute).toHaveBeenCalledTimes(2)

			service.onModuleDestroy()
			await jest.advanceTimersByTimeAsync(15_000)
			expect(execute).toHaveBeenCalledTimes(2)
		}
	)
})
