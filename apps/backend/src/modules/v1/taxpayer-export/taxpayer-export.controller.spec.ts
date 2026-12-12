import { EventEmitter } from "node:events"

import { TaxpayerExportController } from "./taxpayer-export.controller"

jest.mock("./taxpayer-export.service", () => ({ TaxpayerExportService: class {} }))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

function fixture() {
	const service = {
		export: jest.fn(async () => ({
			bytes: Buffer.from('{"data":{}}'),
			digest: "a".repeat(64),
			capturedAt: "2026-12-08T01:00:00.000Z",
		})),
	}
	const controller = new TaxpayerExportController(service as never)
	const request = Object.assign(new EventEmitter(), { aborted: false })
	const response = Object.assign(new EventEmitter(), { destroyed: false, setHeader: jest.fn() })
	const download = controller.download.bind(controller) as (
		session: unknown,
		request: unknown,
		response: unknown,
		mode?: unknown
	) => ReturnType<TaxpayerExportController["download"]>
	return { service, request, response, download }
}

it("uses a distinct records-only download name and explicit mode response header", async () => {
	const f = fixture()
	const file = await f.download({ user: { id: "admin" } }, f.request, f.response, "records")
	expect(f.service.export).toHaveBeenCalledWith("admin", expect.any(AbortSignal), "records")
	expect(file.getHeaders().disposition).toBe(
		'attachment; filename="taxpayer-records-2026-12-08.json"'
	)
	expect(f.response.setHeader).toHaveBeenCalledWith("X-Export-Mode", "records")
	expect(f.response.setHeader).toHaveBeenCalledWith("X-Export-Sha256", "a".repeat(64))
})

it("keeps the original complete export when mode is absent", async () => {
	const f = fixture()
	const file = await f.download({ user: { id: "admin" } }, f.request, f.response)
	expect(f.service.export).toHaveBeenCalledWith("admin", expect.any(AbortSignal), "complete")
	expect(file.getHeaders().disposition).toBe(
		'attachment; filename="taxpayer-export-2026-12-08.json"'
	)
})

it.each(["unsupported", "complete", "", ["records", "records"]])(
	"rejects unsupported or ambiguous mode %j before preparing data",
	async mode => {
		const f = fixture()
		await expect(
			f.download({ user: { id: "admin" } }, f.request, f.response, mode)
		).rejects.toMatchObject({ status: 400 })
		expect(f.service.export).not.toHaveBeenCalled()
	}
)

it("requires a session before any export regardless of mode", async () => {
	const f = fixture()
	await expect(f.download(undefined, f.request, f.response, "records")).rejects.toMatchObject({
		status: 401,
	})
	expect(f.service.export).not.toHaveBeenCalled()
})
