import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Logger,
	ServiceUnavailableException,
	type ArgumentsHost,
} from "@nestjs/common"
import { FILTER_CATCH_EXCEPTIONS } from "@nestjs/common/constants"
import { ZodSerializationException } from "nestjs-zod"
import { z } from "zod"

import { HttpExceptionFilter } from "./http-exception.filter"

function fixture(headersSent = false, writableEnded = false) {
	const response = {
		headersSent,
		writableEnded,
		status: jest.fn().mockReturnThis(),
		json: jest.fn(),
		end: jest.fn(),
	}
	const host = { switchToHttp: () => ({ getResponse: () => response }) } as unknown as ArgumentsHost
	const filter = new HttpExceptionFilter()
	function render(error: unknown) {
		filter.catch(error, host)
		return response.json.mock.calls[0]?.[0] as {
			success: false
			error: { code: string; message: string; details?: Record<string, unknown> }
			timestamp: string
		}
	}
	return { response, render }
}

describe("REST API error responses", () => {
	let log: jest.SpyInstance
	beforeEach(() => {
		log = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined)
	})
	afterEach(() => jest.restoreAllMocks())

	it("handles untyped failures in every REST controller", () => {
		expect(Reflect.getMetadata(FILTER_CATCH_EXCEPTIONS, HttpExceptionFilter)).toEqual([])
	})

	it("returns all validation messages and a consistent response envelope", () => {
		const { response, render } = fixture()
		const body = render(
			new BadRequestException({
				message: ["Supplier is required.", "Enter a positive quantity."],
			})
		)
		expect(response.status).toHaveBeenCalledWith(400)
		expect(body).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } })
		expect(body.error.message).toContain("Supplier is required.")
		expect(body.error.message).toContain("Enter a positive quantity.")
		expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false)
		expect(log).not.toHaveBeenCalled()
	})

	it.each([
		[new ForbiddenException("This client workspace is read-only."), 403, "FORBIDDEN"],
		[new HttpException("Choose a supported file type.", 415), 415, "UNSUPPORTED_MEDIA_TYPE"],
	] as const)("preserves an intentional HTTP rejection", (exception, status, code) => {
		const { response, render } = fixture()
		expect(render(exception).error).toEqual({ code, message: exception.message })
		expect(response.status).toHaveBeenCalledWith(status)
	})

	it("retains the missing setup steps needed to resolve a conflict", () => {
		const { response, render } = fixture()
		const missing = ["company-profile", "chart-of-accounts"]
		const body = render(
			new ConflictException({ message: "Finish each required setup step first.", missing })
		)
		expect(response.status).toHaveBeenCalledWith(409)
		expect(body.error.details).toEqual({ missing })
	})

	it("preserves public saved-document retry identifiers in deliberate service failures", () => {
		const { response, render } = fixture()
		const body = render(
			new ServiceUnavailableException({
				message: "The document is saved. Its PDF is still being prepared.",
				code: "DOCUMENT_PDF_PENDING",
				invoiceId: 42,
				query: "select private details",
				credentials: { password: "private-password" },
			})
		)
		expect(response.status).toHaveBeenCalledWith(503)
		expect(body.error).toEqual({
			code: "SERVICE_UNAVAILABLE",
			message: "The document is saved. Its PDF is still being prepared.",
			details: { code: "DOCUMENT_PDF_PENDING", invoiceId: 42 },
		})
	})

	it("explains a wrapped database conflict without returning SQL or record values", () => {
		const { response, render } = fixture()
		const error = new Error("Failed query: insert into suppliers values ('private supplier')", {
			cause: { code: "23505", detail: "Key (tin)=(private tin) already exists." },
		})
		const body = render(error)
		expect(response.status).toHaveBeenCalledWith(409)
		expect(body.error.code).toBe("CONFLICT")
		expect(body.error.message).not.toMatch(/internal server error/i)
		expect(JSON.stringify(body)).not.toMatch(
			/private supplier|private tin|Failed query|insert into/
		)
	})

	it("logs unexpected diagnostics privately while returning a safe specific response", () => {
		const { response, render } = fixture()
		const error = new Error("private-password in a failed database query")
		const body = render(error)
		expect(response.status).toHaveBeenCalledWith(500)
		expect(body.error.code).toBe("INTERNAL_SERVER_ERROR")
		expect(body.error.message).not.toMatch(/internal server error/i)
		expect(JSON.stringify(body)).not.toContain("private-password")
		expect(log).toHaveBeenCalledWith(expect.any(String), error.stack)
	})

	it("keeps serialization diagnostics in the server log", () => {
		const { response, render } = fixture()
		const parsed = z.object({ id: z.number() }).safeParse({ id: "private-response-value" })
		if (parsed.success) throw new Error("Expected a serialization validation failure")
		const body = render(new ZodSerializationException(parsed.error))
		expect(response.status).toHaveBeenCalledWith(500)
		expect(log).toHaveBeenCalledWith(expect.stringContaining("ZodSerializationException:"))
		expect(JSON.stringify(body)).not.toContain("private-response-value")
	})

	it("ends a failed stream without writing a second response body", () => {
		const { response, render } = fixture(true)
		render(new Error("Stream failed"))
		expect(response.status).not.toHaveBeenCalled()
		expect(response.json).not.toHaveBeenCalled()
		expect(response.end).toHaveBeenCalledTimes(1)
		expect(log).toHaveBeenCalled()
	})

	it("does not end an already finished response again", () => {
		const { response, render } = fixture(true, true)
		render(new Error("Response already ended"))
		expect(response.status).not.toHaveBeenCalled()
		expect(response.json).not.toHaveBeenCalled()
		expect(response.end).not.toHaveBeenCalled()
	})
})
