import { HEADERS_METADATA } from "@nestjs/common/constants"

import { BirMonitoringFilingController } from "./bir-monitoring-filing.controller"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./bir-monitoring-filing.service", () => ({ BirMonitoringFilingService: class {} }))

const session = { user: { id: "officer" } } as never
const filing = { companyId: "taxpayer-a", id: "02dca62f-a428-4a20-9a52-705d24be2c95" }
const sha256 = "c".repeat(64)

function fixture() {
	const service = { list: jest.fn(), download: jest.fn(), acknowledge: jest.fn() }
	return { service, controller: new BirMonitoringFilingController(service as never) }
}

it("validates the taxpayer and closing year of an officer's requested filing page", () => {
	const { controller, service } = fixture()
	controller.list(session, { companyId: filing.companyId, year: "2026" })
	expect(service.list).toHaveBeenCalledWith("officer", {
		companyId: filing.companyId,
		year: 2026,
		page: 1,
	})
	expect(() =>
		controller.list(session, { companyId: filing.companyId, year: "2026", page: "0" })
	).toThrow()
})

it("returns the scoped frozen JSON bytes in a non-cacheable attachment", async () => {
	const { controller, service } = fixture()
	const bytes = Buffer.from('{"sample":true}\n')
	service.download.mockResolvedValue({ bytes, fileName: "report.json", sha256 })
	const response = { setHeader: jest.fn() }
	const download = await controller.download(session, filing, response as never)
	expect(service.download).toHaveBeenCalledWith("officer", filing)
	expect(response.setHeader).toHaveBeenCalledWith("X-Document-Sha256", sha256)
	expect(download.getHeaders()).toMatchObject({
		type: "application/json; charset=utf-8",
		disposition: 'attachment; filename="report.json"',
		length: bytes.byteLength,
	})
	expect(Reflect.getMetadata(HEADERS_METADATA, controller.download)).toContainEqual({
		name: "Cache-Control",
		value: "private, no-store",
	})
})

it("takes the acknowledgment actor from the session and exactly binds the filing and checksum", () => {
	const { controller, service } = fixture()
	controller.acknowledge(session, { ...filing, sha256 })
	expect(service.acknowledge).toHaveBeenCalledWith("officer", { ...filing, sha256 })
	service.acknowledge.mockClear()
	for (const body of [
		{ ...filing, sha256, actorId: "another" },
		{ ...filing, sha256: "123" },
		{ ...filing, id: "bad", sha256 },
	]) {
		expect(() => controller.acknowledge(session, body)).toThrow()
	}
	expect(() => controller.acknowledge(undefined, { ...filing, sha256 })).toThrow()
	expect(service.acknowledge).not.toHaveBeenCalled()
})
