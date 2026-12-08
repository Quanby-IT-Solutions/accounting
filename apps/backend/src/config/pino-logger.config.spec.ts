import { Writable } from "node:stream"
import express from "express"
import pinoHttp from "pino-http"
import request from "supertest"

import {
	buildPinoHttpOptions,
	REQUEST_ID_PATTERN,
	resolveLogFormat,
	resolveLogLevel,
	resolveRequestId,
} from "@/config/pino-logger.config"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function buildApp() {
	const lines: Record<string, any>[] = []
	const sink = new Writable({
		write(chunk, _enc, done) {
			for (const line of chunk.toString().split("\n").filter(Boolean)) lines.push(JSON.parse(line))
			done()
		},
	})
	const app = express()
	app.use(pinoHttp(buildPinoHttpOptions({ level: "info" }), sink))
	app.use(express.json())
	app.get("/api/v1/invoices/:id", (_req, res) => res.json({ ok: true }))
	app.post("/api/v1/sales-invoice-official-receipt/invoices", (_req, res) =>
		res.status(201).json({ id: 1 })
	)
	app.post("/api/v1/customers", (_req, res) => res.status(400).json({ message: "bad" }))
	// Better Auth answers without an Express route (mounted handler).
	app.use("/api/v1/auth", (_req, res) =>
		res.status(401).json({ code: "INVALID_EMAIL_OR_PASSWORD" })
	)
	return { app, lines }
}

describe("structured logs (OBS-1)", () => {
	it("is off unless LOG_FORMAT is exactly json", () => {
		expect(resolveLogFormat(undefined)).toBe("nest")
		expect(resolveLogFormat("nest")).toBe("nest")
		expect(resolveLogFormat("pretty")).toBe("nest")
		expect(resolveLogFormat(" JSON ")).toBe("json")
		expect(resolveLogLevel(undefined)).toBe("info")
		expect(resolveLogLevel("verbose")).toBe("info")
		expect(resolveLogLevel("debug")).toBe("debug")
	})

	it("reuses a valid inbound request ID and replaces anything else with a UUIDv4", () => {
		expect(resolveRequestId("trace-1234.abc_DEF")).toBe("trace-1234.abc_DEF")
		for (const bad of [undefined, "short", "has space 12345", "x".repeat(129), "evil\nline12345"]) {
			expect(resolveRequestId(bad)).toMatch(UUID)
		}
		expect(REQUEST_ID_PATTERN.source).toBe("^[A-Za-z0-9._-]{8,128}$")
	})

	it("writes exactly one line per request with requestId, method, route, status and duration", async () => {
		const { app, lines } = buildApp()
		const res = await request(app).get("/api/v1/invoices/42?page=2")
		expect(lines).toHaveLength(1)
		const line = lines[0]!
		expect(line.requestId).toBe(res.headers["x-request-id"])
		expect(line.requestId).toMatch(UUID)
		expect(line).toMatchObject({ method: "GET", route: "/api/v1/invoices/:id", status: 200 })
		expect(typeof line.durationMs).toBe("number")
	})

	it("echoes a valid inbound X-Request-Id, including on auth routes", async () => {
		const { app, lines } = buildApp()
		const res = await request(app)
			.post("/api/v1/auth/sign-in/email")
			.set("X-Request-Id", "client-req-0001")
			.send({ email: "a@b.test", password: "p" })
		expect(res.headers["x-request-id"]).toBe("client-req-0001")
		expect(lines).toHaveLength(1)
		expect(lines[0]).toMatchObject({
			requestId: "client-req-0001",
			status: 401,
			route: "/api/v1/auth/sign-in/email",
		})
		expect(lines[0]!.req.headers["x-request-id"]).toBeUndefined()
	})

	it("redacts cookies, authorization, passwords, TINs and buyer tokens", async () => {
		const { app, lines } = buildApp()
		await request(app)
			.post("/api/v1/customers?token=abc123")
			.set("Cookie", "quanby-accounting.session_token=secret-cookie")
			.set("Authorization", "Bearer secret-bearer")
			.send({
				name: "Buyer Co",
				tin: "123-456-789-000",
				email: "buyer@x.test",
				password: "pw",
				buyerLinkToken: "blt",
			})
		await request(app).get("/api/v1/einvoice/buyer/buyer-token-xyz")
		const text = JSON.stringify(lines)
		for (const secret of [
			"secret-cookie",
			"secret-bearer",
			"123-456-789-000",
			"buyer@x.test",
			'"pw"',
			"blt",
			"abc123",
			"buyer-token-xyz",
		]) {
			expect(text).not.toContain(secret)
		}
		expect(lines[0]!.req.headers.cookie).toBe("[redacted]")
		expect(lines[0]!.req.headers.authorization).toBe("[redacted]")
		expect(lines[0]!.body).toMatchObject({
			name: "Buyer Co",
			tin: "[redacted]",
			password: "[redacted]",
		})
	})

	it("logs invoice bodies as a byte count only", async () => {
		const { app, lines } = buildApp()
		const body = { customerName: "Juan", lines: [{ amount: "1000.00" }] }
		await request(app).post("/api/v1/sales-invoice-official-receipt/invoices").send(body)
		expect(lines[0]!.body).toEqual({ bytes: Buffer.byteLength(JSON.stringify(body)) })
		expect(JSON.stringify(lines)).not.toContain("Juan")
	})
})
