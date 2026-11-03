import { createDBClient } from "@repo/db/client"

import { DocumentArchiveService } from "./document-archive.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("../s3/s3.service", () => ({ S3Service: class {} }))
jest.mock("../v1/sales-invoice-official-receipt/qlegal-invoice-pdf", () => ({
	renderInvoicePdf: jest.fn(),
}))

afterEach(() => jest.clearAllMocks())

it("retains the shared application client for normal one-argument construction", () => {
	new DocumentArchiveService({} as never)
	expect(createDBClient).toHaveBeenCalledTimes(1)
})

it("uses an explicitly supplied command client without opening or closing the shared pool", () => {
	const owned = { $client: { end: jest.fn() } }
	const storage = { onModuleInit: jest.fn(), uploadBuffer: jest.fn() }
	const timers = jest.spyOn(global, "setInterval")
	new DocumentArchiveService(storage as never, owned as never)
	expect(createDBClient).not.toHaveBeenCalled()
	expect(owned.$client.end).not.toHaveBeenCalled()
	expect(storage.onModuleInit).not.toHaveBeenCalled()
	expect(storage.uploadBuffer).not.toHaveBeenCalled()
	expect(timers).not.toHaveBeenCalled()
	timers.mockRestore()
})
