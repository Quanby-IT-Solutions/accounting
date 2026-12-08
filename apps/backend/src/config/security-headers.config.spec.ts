import express from "express"
import request from "supertest"

import { renderStrictDocsHtml, SCALAR_BUNDLE } from "@/config/scalar-bundle"
import {
	createStrictSecurityHeadersMiddleware,
	isApiDocsPageRequest,
	isHstsEnabled,
	resolveSecurityHeadersProfile,
	STRICT_API_CSP,
} from "@/config/security-headers.config"

/** Today's four headers, as configureBodyParser sets them (slot ⑤). */
function todaysHeaders(_req: express.Request, res: express.Response, next: express.NextFunction) {
	res.setHeader("X-Content-Type-Options", "nosniff")
	res.setHeader("X-Frame-Options", "SAMEORIGIN")
	res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin")
	res.setHeader("Cache-Control", "private, no-store")
	next()
}

function buildApp(strict: { hsts: boolean } | null) {
	const app = express()
	if (strict) app.use(createStrictSecurityHeadersMiddleware(strict))
	app.use(todaysHeaders)
	app.get("/api/v1/health", (_req, res) => res.json({ status: "ok" }))
	app.get("/api/v1/missing", (_req, res) => res.status(404).json({ message: "Not found" }))
	app.get("/api/v1/boom", (_req, res) => res.status(500).json({ message: "Internal" }))
	app.post("/api/v1/auth/sign-in/email", (_req, res) =>
		res.status(401).json({ code: "INVALID_EMAIL_OR_PASSWORD" })
	)
	app.get("/api/v1/pdf/send", (_req, res) =>
		res.type("application/pdf").send(Buffer.from("%PDF-1.7"))
	)
	app.get("/api/v1/pdf/write-head", (_req, res) => {
		res.writeHead(200, { "Content-Type": "application/pdf" })
		res.end("%PDF-1.7")
	})
	app.get("/api/v1/pdf/stream", (_req, res) => {
		res.setHeader("Content-Type", "application/pdf; charset=binary")
		res.write("%PDF-")
		res.end("1.7")
	})
	app.get("/api/v1/docs", (_req, res) => {
		res.type("html").send(
			renderStrictDocsHtml({
				specUrl: "/api/v1/spec.json",
				nonce: res.locals.cspNonce,
				title: "Docs",
			})
		)
	})
	return app
}

const TODAYS = {
	"x-content-type-options": "nosniff",
	"x-frame-options": "SAMEORIGIN",
	"referrer-policy": "strict-origin-when-cross-origin",
	"cache-control": "private, no-store",
}

describe("strict security-header profile (API-1)", () => {
	it("defaults to current, and only exactly strict/true switch it on", () => {
		expect(resolveSecurityHeadersProfile(undefined)).toBe("current")
		expect(resolveSecurityHeadersProfile("current")).toBe("current")
		expect(resolveSecurityHeadersProfile("yes")).toBe("current")
		expect(resolveSecurityHeadersProfile(" STRICT ")).toBe("strict")
		expect(isHstsEnabled(undefined)).toBe(false)
		expect(isHstsEnabled("1")).toBe(false)
		expect(isHstsEnabled("true")).toBe(true)
	})

	it("current: responses carry exactly today's headers", async () => {
		const res = await request(buildApp(null)).get("/api/v1/health")
		expect(res.headers).toMatchObject(TODAYS)
		expect(res.headers["content-security-policy"]).toBeUndefined()
		expect(res.headers["cross-origin-resource-policy"]).toBeUndefined()
		expect(res.headers["strict-transport-security"]).toBeUndefined()
	})

	it.each(["/api/v1/health", "/api/v1/missing", "/api/v1/boom"])(
		"strict: %s adds CSP and CORP and keeps today's four",
		async path => {
			const res = await request(buildApp({ hsts: false })).get(path)
			expect(res.headers).toMatchObject(TODAYS)
			expect(res.headers["content-security-policy"]).toBe(STRICT_API_CSP)
			expect(res.headers["cross-origin-resource-policy"]).toBe("same-site")
			expect(res.headers["strict-transport-security"]).toBeUndefined()
			expect(res.headers["x-powered-by"]).toBe("Express")
		}
	)

	it("strict: Better Auth responses get the same headers", async () => {
		const res = await request(buildApp({ hsts: false })).post("/api/v1/auth/sign-in/email")
		expect(res.status).toBe(401)
		expect(res.headers["content-security-policy"]).toBe(STRICT_API_CSP)
	})

	it.each(["/api/v1/pdf/send", "/api/v1/pdf/write-head", "/api/v1/pdf/stream"])(
		"strict: PDF %s has no CSP",
		async path => {
			const res = await request(buildApp({ hsts: false })).get(path)
			expect(res.headers["content-type"]).toMatch(/^application\/pdf/)
			expect(res.headers["content-security-policy"]).toBeUndefined()
			expect(res.headers["cross-origin-resource-policy"]).toBe("same-site")
			expect(res.headers).toMatchObject(TODAYS)
		}
	)

	it("strict + ENABLE_HSTS adds HSTS", async () => {
		const res = await request(buildApp({ hsts: true })).get("/api/v1/health")
		expect(res.headers["strict-transport-security"]).toBe("max-age=31536000; includeSubDomains")
	})

	it("strict: the docs page allows only the pinned bundle and its nonce", async () => {
		const res = await request(buildApp({ hsts: false })).get("/api/v1/docs")
		const csp = res.headers["content-security-policy"] as string
		const nonce = /'nonce-([^']+)'/.exec(csp)?.[1]
		expect(nonce).toBeTruthy()
		expect(csp).toContain(`script-src 'nonce-${nonce}' ${SCALAR_BUNDLE.url}`)
		expect(csp).toContain("default-src 'none'")
		expect(csp).not.toContain("unsafe-eval")
		expect(res.text).toContain(`integrity="${SCALAR_BUNDLE.integrity}"`)
		expect(
			res.text.match(new RegExp(`nonce="${nonce!.replace(/[+/=]/g, "\\$&")}"`, "g"))
		).toHaveLength(2)
		const second = await request(buildApp({ hsts: false })).get("/api/v1/docs")
		expect(second.headers["content-security-policy"]).not.toBe(csp)
	})

	it("matches only GET on the docs page path", () => {
		expect(isApiDocsPageRequest({ method: "GET", path: "/api/v1/docs" })).toBe(true)
		expect(isApiDocsPageRequest({ method: "GET", path: "/api/v1/docs/" })).toBe(true)
		expect(isApiDocsPageRequest({ method: "POST", path: "/api/v1/docs" })).toBe(false)
		expect(isApiDocsPageRequest({ method: "GET", path: "/api/v1/spec.json" })).toBe(false)
	})

	it("pins version, URL and integrity together", () => {
		expect(SCALAR_BUNDLE.url).toContain(`@scalar/api-reference@${SCALAR_BUNDLE.version}/`)
		expect(SCALAR_BUNDLE.integrity).toMatch(/^sha384-[A-Za-z0-9+/]{64}$/)
	})
})
