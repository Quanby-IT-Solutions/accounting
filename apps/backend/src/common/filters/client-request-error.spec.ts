import { BadRequestException } from "@nestjs/common"
import express from "express"
import request from "supertest"

import {
	clientRequestErrorBody,
	clientRequestErrorHandler,
	isClientErrorJsonEnabled,
	readClientRequestError,
} from "@/common/filters/client-request-error"

function buildApp(enabled: boolean) {
	const app = express()
	app.use(express.json({ limit: "2mb" }))
	if (enabled) app.use(clientRequestErrorHandler)
	app.post("/api/v1/x", (_req, res) => res.json({ ok: true }))
	app.get("/api/v1/boom", () => {
		throw new Error("database exploded at 10.0.0.5")
	})
	// Stand-in for the existing exception filter's output.
	app.use(
		(error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
			res
				.status(599)
				.json({ fallback: true, seen: error instanceof Error ? error.message : String(error) })
		}
	)
	return app
}

describe("JSON client errors (API-3)", () => {
	it("is off unless exactly true", () => {
		expect(isClientErrorJsonEnabled(undefined)).toBe(false)
		expect(isClientErrorJsonEnabled("1")).toBe(false)
		expect(isClientErrorJsonEnabled(" TRUE ")).toBe(true)
	})

	it("off: body-parser errors keep today's path", async () => {
		const res = await request(buildApp(false))
			.post("/api/v1/x")
			.set("Content-Type", "application/json")
			.send('{"a":')
		expect(res.status).toBe(599)
	})

	it("on: malformed JSON is a 400 with the standard body and no parser detail", async () => {
		const res = await request(buildApp(true))
			.post("/api/v1/x")
			.set("Content-Type", "application/json")
			.send('{"a":')
		expect(res.status).toBe(400)
		expect(res.body).toEqual({
			statusCode: 400,
			code: "BAD_REQUEST",
			message: "Malformed request body",
		})
		expect(res.text).not.toMatch(/Unexpected|SyntaxError|at /)
	})

	it("on: a body over 2 MB is a 413 with the standard body", async () => {
		const res = await request(buildApp(true))
			.post("/api/v1/x")
			.send({ pad: "x".repeat(2 * 1024 * 1024 + 10) })
		expect(res.status).toBe(413)
		expect(res.body).toEqual({
			statusCode: 413,
			code: "PAYLOAD_TOO_LARGE",
			message: "Request body too large",
		})
	})

	it("on: unknown server errors still reach the existing filter", async () => {
		const res = await request(buildApp(true)).get("/api/v1/boom")
		expect(res.status).toBe(599)
	})

	it("only recognises body-parser client errors", () => {
		expect(readClientRequestError(new BadRequestException("x"))).toBeNull()
		expect(readClientRequestError(new Error("plain"))).toBeNull()
		expect(readClientRequestError({ status: 500, type: "entity.parse.failed" })).toBeNull()
		expect(readClientRequestError({ status: 400, type: "entity.parse.failed" })).toEqual({
			status: 400,
			type: "entity.parse.failed",
		})
		expect(readClientRequestError({ statusCode: 413, expose: true })).toEqual({
			status: 413,
			type: undefined,
		})
		expect(clientRequestErrorBody(415).code).toBe("UNSUPPORTED_MEDIA_TYPE")
	})
})
