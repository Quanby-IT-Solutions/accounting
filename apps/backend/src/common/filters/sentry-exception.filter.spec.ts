import {
	BadRequestException,
	InternalServerErrorException,
	type ArgumentsHost,
} from "@nestjs/common"
import * as Sentry from "@sentry/nestjs"

import { SentryExceptionFilter } from "./sentry-exception.filter"

jest.mock("@sentry/nestjs", () => ({ captureException: jest.fn() }))

function host(request: Record<string, unknown>) {
	const response = { headersSent: false, status: jest.fn().mockReturnThis(), json: jest.fn() }
	return {
		response,
		host: {
			switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
		} as unknown as ArgumentsHost,
	}
}

describe("SentryExceptionFilter (OBS-3)", () => {
	beforeEach(() => jest.mocked(Sentry.captureException).mockReset())

	it("reports a 5xx once with the request ID and renders the same body as today", () => {
		const { host: h, response } = host({ id: "req-12345678" })
		const error = new Error("boom")
		new SentryExceptionFilter().catch(error, h)
		expect(Sentry.captureException).toHaveBeenCalledWith(error, {
			tags: { status_code: "500", request_id: "req-12345678" },
		})
		expect(response.status).toHaveBeenCalledWith(500)
		expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }))
	})

	it("reports an HttpException 5xx without a request ID in nest log mode", () => {
		const { host: h } = host({})
		new SentryExceptionFilter().catch(new InternalServerErrorException(), h)
		expect(Sentry.captureException).toHaveBeenCalledWith(expect.anything(), {
			tags: { status_code: "500" },
		})
	})

	it("never reports a 4xx", () => {
		const { host: h, response } = host({ id: "req-12345678" })
		new SentryExceptionFilter().catch(new BadRequestException("bad"), h)
		expect(Sentry.captureException).not.toHaveBeenCalled()
		expect(response.status).toHaveBeenCalledWith(400)
	})
})
