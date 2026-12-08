import express from "express"
import request from "supertest"

import {
	createAuthBodyLimit,
	isAuthBodyRequest,
	resolveAuthBodyLimit,
	type PayloadTooLargeLog,
} from "@/common/auth-body-limit"

function buildApp(limit: number) {
	const logs: PayloadTooLargeLog[] = []
	const reached: { path: string; body: unknown }[] = []
	const app = express()
	app.use(createAuthBodyLimit(limit, entry => logs.push(entry)))
	app.use(express.json({ limit: "2mb" }))
	// Stand-in for Better Auth's node handler and a normal API route.
	app.use((req, res) => {
		reached.push({ path: req.path, body: req.body })
		res.json({ ok: true })
	})
	return { app, logs, reached }
}

describe("auth request body cap (AUTH-3)", () => {
	it("is off unless a positive byte count is set", () => {
		expect(resolveAuthBodyLimit(undefined)).toBeUndefined()
		expect(resolveAuthBodyLimit("")).toBeUndefined()
		expect(resolveAuthBodyLimit("0")).toBeUndefined()
		expect(resolveAuthBodyLimit("100kb")).toBeUndefined()
		expect(resolveAuthBodyLimit(" 102400 ")).toBe(102400)
	})

	it("applies only to bodies on versioned auth paths", () => {
		const req = (method: string, url: string, headers: Record<string, string> = {}) =>
			({ method, url, headers }) as never
		expect(isAuthBodyRequest(req("POST", "/api/v1/auth/sign-in/email"))).toBe(true)
		expect(isAuthBodyRequest(req("POST", "/api/v2/auth"))).toBe(true)
		expect(isAuthBodyRequest(req("GET", "/api/v1/auth/get-session"))).toBe(false)
		expect(isAuthBodyRequest(req("POST", "/api/v1/authorizations"))).toBe(false)
		expect(isAuthBodyRequest(req("POST", "/api/v1/customers"))).toBe(false)
		expect(isAuthBodyRequest(req("POST", "/api/v1/auth/sign-out", { "content-length": "0" }))).toBe(
			false
		)
	})

	it("passes normal sign-in, two-factor and password-change bodies through", async () => {
		const { app, reached, logs } = buildApp(102_400)
		for (const [path, body] of [
			[
				"/api/v1/auth/sign-in/email",
				{ email: "a@b.test", password: "p".repeat(64), rememberMe: true },
			],
			["/api/v1/auth/two-factor/verify-totp", { code: "123456" }],
			[
				"/api/v1/auth/change-password",
				{ currentPassword: "x".repeat(40), newPassword: "y".repeat(40) },
			],
		] as const) {
			const res = await request(app).post(path).send(body)
			expect(res.status).toBe(200)
			// JSON is parsed exactly as express.json does today.
			expect(reached.at(-1)!.body).toEqual(body)
		}
		const form = await request(app)
			.post("/api/v1/auth/sign-in/email")
			.type("form")
			.send("email=a%40b.test&password=p")
		expect(form.status).toBe(200)
		expect(reached.at(-1)!.body).toBe("email=a%40b.test&password=p")
		expect(logs).toEqual([])
	})

	it("returns 413 for a declared oversize body of any content type, without reaching the handler", async () => {
		const { app, reached, logs } = buildApp(1024)
		for (const type of [
			"application/json",
			"application/x-www-form-urlencoded",
			"text/plain",
			"multipart/form-data; boundary=x",
		]) {
			const res = await request(app)
				.post("/api/v1/auth/sign-in/email")
				.set("Content-Type", type)
				.send("x".repeat(4096))
			expect(res.status).toBe(413)
		}
		expect(reached).toEqual([])
		expect(logs).toHaveLength(4)
		expect(logs[0]).toEqual({ requestId: undefined, status: 413, type: "entity.too.large" })
		// Malformed JSON keeps today's body-parser path.
		const malformed = await request(app)
			.post("/api/v1/auth/sign-in/email")
			.set("Content-Type", "application/json")
			.send('{"email": ')
		expect(malformed.status).toBe(400)
		expect(JSON.stringify(logs)).not.toContain("xxxx")
	})

	it("returns 413 for an oversize body sent without Content-Length", async () => {
		const { app, reached } = buildApp(1024)
		const server = app.listen(0)
		try {
			const { port } = server.address() as { port: number }
			const status = await new Promise<number>((resolve, reject) => {
				const req = require("node:http").request(
					{
						port,
						method: "POST",
						path: "/api/v1/auth/sign-in/email",
						headers: { "Content-Type": "text/plain", "Transfer-Encoding": "chunked" },
					},
					(res: { statusCode: number; resume: () => void }) => {
						res.resume()
						resolve(res.statusCode)
					}
				)
				req.on("error", (error: NodeJS.ErrnoException) =>
					error.code === "ECONNRESET" || error.code === "EPIPE" ? undefined : reject(error)
				)
				for (let i = 0; i < 8; i++) req.write("y".repeat(512))
				req.end()
			})
			expect(status).toBe(413)
			expect(reached).toEqual([])
		} finally {
			server.close()
		}
	})

	it("leaves other routes and the 2 MB JSON limit alone", async () => {
		const { app, reached } = buildApp(1024)
		const res = await request(app)
			.post("/api/v1/customers")
			.send({ note: "z".repeat(50_000) })
		expect(res.status).toBe(200)
		expect((reached[0]!.body as { note: string }).note).toHaveLength(50_000)
	})
})
