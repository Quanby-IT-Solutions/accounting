import {
	BadGatewayException,
	BadRequestException,
	GatewayTimeoutException,
	HttpException,
	InternalServerErrorException,
	ServiceUnavailableException,
} from "@nestjs/common"

import { describeApiError } from "./api-error"

describe("public API error messages", () => {
	it.each([
		new BadRequestException("Enter the cash disbursement for this purchase invoice."),
		new BadRequestException({ message: "Select a supplier from the current company." }),
	])("preserves deliberate validation messages", error => {
		expect(describeApiError(error)).toEqual({
			status: 400,
			code: "BAD_REQUEST",
			message: error.message,
		})
	})

	it("joins multiple validation failures instead of returning the generic exception title", () => {
		expect(
			describeApiError(
				new BadRequestException({
					message: ["Supplier is required.", "Invoice number is required.", null, ""],
				})
			)
		).toEqual({
			status: 400,
			code: "BAD_REQUEST",
			message: "Supplier is required.\nInvoice number is required.",
		})
	})

	it("uses the exception message when response metadata has no message", () => {
		const error = new BadRequestException({ reason: "validation" })
		error.message = "Review the entered account."
		expect(describeApiError(error).message).toBe("Review the entered account.")
	})

	it.each([
		{ type: "entity.parse.failed", status: 400 },
		{ type: "entity.parse.failed", statusCode: 400 },
	])("explains malformed JSON without echoing its contents", error => {
		expect(
			describeApiError({ ...error, body: "private-password", message: "private JSON" })
		).toEqual({
			status: 400,
			code: "BAD_REQUEST",
			message: "The request body contains invalid JSON. Check the submitted data.",
		})
	})

	it("explains an oversized HTTP request body", () => {
		expect(describeApiError({ type: "entity.too.large", status: 413 })).toEqual({
			status: 413,
			code: "PAYLOAD_TOO_LARGE",
			message: "The submitted data is too large. Reduce its size and try again.",
		})
	})

	it("does not trust an arbitrary error's HTTP status and private message", () => {
		expect(describeApiError({ status: 400, message: "private database contents" }).status).toBe(500)
	})

	it.each([
		[401, "UNAUTHORIZED"],
		[403, "FORBIDDEN"],
		[404, "NOT_FOUND"],
		[405, "METHOD_NOT_ALLOWED"],
		[409, "CONFLICT"],
		[413, "PAYLOAD_TOO_LARGE"],
		[422, "UNPROCESSABLE_ENTITY"],
		[429, "TOO_MANY_REQUESTS"],
		[499, "HTTP_499"],
		[500, "INTERNAL_SERVER_ERROR"],
		[503, "SERVICE_UNAVAILABLE"],
		[504, "GATEWAY_TIMEOUT"],
	])("preserves intended HTTP %i errors", (status, code) => {
		expect(
			describeApiError(new HttpException("The saved document could not be verified.", status))
		).toEqual({
			status,
			code,
			message: "The saved document could not be verified.",
		})
	})

	it("preserves a service's actionable recovery instruction", () => {
		const message = "The document is saved. Its PDF is still being prepared. Retry the saved PDF."
		expect(
			describeApiError(new ServiceUnavailableException({ message, code: "PDF_PENDING" }))
		).toEqual({
			status: 503,
			code: "SERVICE_UNAVAILABLE",
			message,
		})
	})

	it.each([
		["23505", 409, "already exists"],
		["23503", 409, "related record"],
		["23502", 400, "required value"],
		["23514", 400, "requirements"],
		["22P02", 400, "invalid format"],
		["22003", 400, "numeric value"],
		["22007", 400, "date or time"],
		["22008", 400, "date or time"],
		["42P01", 503, "missing required application setup"],
		["42703", 503, "missing required application setup"],
		["42501", 503, "database access"],
		["40001", 409, "Another request changed"],
		["40P01", 409, "temporarily blocked"],
		["08006", 503, "database connection"],
		["28P01", 503, "database access"],
		["53300", 503, "database is busy"],
		["57014", 503, "cancelled or took too long"],
		["57P01", 503, "database connection"],
	])("explains database failure %s without its private diagnostic", (code, status, fragment) => {
		const error = new Error("Failed query: insert private_customer values ($1); params: secret")
		error.cause = {
			code,
			message: "private database diagnostic",
			constraint: "private_customer_email_key",
			detail: "private@example.com",
		}
		const result = describeApiError(error)
		expect(result.status).toBe(status)
		expect(result.message.toLowerCase()).toContain(String(fragment).toLowerCase())
		expect(JSON.stringify(result)).not.toMatch(/secret|private|insert|params|constraint|@example/)
	})

	it("finds a database failure through multiple wrapping causes", () => {
		expect(describeApiError({ cause: { cause: { code: "23505" } } })).toMatchObject({
			status: 409,
			code: "CONFLICT",
		})
	})

	it("explains PostgreSQL pool timeouts that have no SQLSTATE", () => {
		expect(describeApiError(new Error("timeout exceeded when trying to connect"))).toMatchObject({
			status: 503,
			message: "The database connection is unavailable. Please try again shortly.",
		})
	})

	it("identifies a database connection failure from its wrapper", () => {
		expect(
			describeApiError({
				name: "DrizzleQueryError",
				cause: { code: "ECONNREFUSED", message: "private database host" },
			})
		).toMatchObject({
			status: 503,
			message: "The database connection is unavailable. Please try again shortly.",
		})
	})

	it("does not mislabel a non-database service connection failure", () => {
		const result = describeApiError({ code: "ECONNREFUSED", message: "private OCR host" })
		expect(result).toMatchObject({ status: 503, code: "SERVICE_UNAVAILABLE" })
		expect(result.message).toContain("required service")
		expect(result.message).not.toMatch(/database|private OCR/)
	})

	it("explains a service timeout found inside an aggregate connection failure", () => {
		expect(describeApiError(new AggregateError([{ code: "ETIMEDOUT" }]))).toMatchObject({
			status: 503,
			message: "The request to a required service timed out. Please try again shortly.",
		})
	})

	it.each(["ENOENT", "NoSuchKey"])("explains missing file error %s without its path", code => {
		expect(describeApiError({ code, message: "private/storage/key.pdf" })).toEqual({
			status: 404,
			code: "NOT_FOUND",
			message: "The requested file could not be found. Check the file and try again.",
		})
	})

	it("recognizes the S3 missing-object name", () => {
		expect(describeApiError({ name: "NoSuchKey" }).status).toBe(404)
	})

	it.each(["EACCES", "EPERM"])("explains server resource access error %s", code => {
		const result = describeApiError({ code, path: "private/storage/key.pdf" })
		expect(result.status).toBe(503)
		expect(result.message).toContain("could not access the required resource")
	})

	it.each(["AccessDenied", "InvalidAccessKeyId", "SignatureDoesNotMatch", "ExpiredToken"])(
		"explains storage configuration error %s without exposing credentials",
		name => {
			const result = describeApiError({ name, message: "private-key/private-token" })
			expect(result.status).toBe(503)
			expect(result.message).toContain("File storage access is unavailable")
			expect(JSON.stringify(result)).not.toMatch(/private/)
		}
	)

	it("does not replace a deliberate business rejection with its underlying cause", () => {
		expect(
			describeApiError(
				new BadRequestException("This invoice is already posted.", { cause: { code: "23505" } })
			)
		).toMatchObject({ status: 400, message: "This invoice is already posted." })
	})

	it("describes a known cause when Nest wraps it in a generic 500", () => {
		expect(
			describeApiError(new InternalServerErrorException(undefined, { cause: { code: "23505" } }))
		).toMatchObject({ status: 409, code: "CONFLICT" })
	})

	it.each([
		[new BadGatewayException(), 502, "invalid response"],
		[new ServiceUnavailableException(), 503, "temporarily unavailable"],
		[new GatewayTimeoutException(), 504, "too long"],
	])("explains default server exception %s", (error, status, fragment) => {
		const result = describeApiError(error)
		expect(result.status).toBe(status)
		expect(result.message).toContain(fragment)
	})

	it("explains response validation failures without exposing invalid data", () => {
		const error = new InternalServerErrorException()
		error.name = "ZodSerializationException"
		expect(describeApiError(error)).toMatchObject({
			status: 500,
			message:
				"The server could not prepare a valid response for this request. Please retry or contact support.",
		})
	})

	it.each([
		new Error("Failed query: select credentials, password from private_table"),
		new Error("postgresql://private-user:secret-password@private-host/database"),
		new InternalServerErrorException(),
		{ code: "UNKNOWN", message: "token=private-token" },
		{ code: "constructor", message: "private prototype key" },
		null,
		"private string failure",
	])("keeps unexpected failures private while explaining how to proceed", error => {
		expect(describeApiError(error)).toEqual({
			status: 500,
			code: "INTERNAL_SERVER_ERROR",
			message:
				"An unexpected error prevented this request from completing. Please retry or contact support.",
		})
	})

	it("handles cyclic cause chains without throwing", () => {
		const error: { cause?: unknown } = {}
		error.cause = error
		expect(describeApiError(error).status).toBe(500)
	})

	it("handles unreadable diagnostic properties without throwing", () => {
		const error = Object.defineProperty({}, "cause", {
			get() {
				throw new Error("private getter failure")
			},
		})
		expect(describeApiError(error).status).toBe(500)
	})
})
