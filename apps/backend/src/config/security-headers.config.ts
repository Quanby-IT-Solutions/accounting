import { randomBytes } from "node:crypto"
import type { ServerResponse } from "node:http"
import type { NextFunction, Request, RequestHandler, Response } from "express"
import helmet, { type HelmetOptions } from "helmet"

import { SCALAR_BUNDLE } from "@/config/scalar-bundle"

/**
 * Opt-in strict security-header profile (API-1). Adapted from the template's
 * `config/security-headers.config.ts` (commit `995ad448`).
 *
 * `SECURITY_HEADERS_PROFILE` unset or `current` (default) registers nothing:
 * responses keep exactly today's four headers, set in `configureBodyParser`.
 *
 * `strict` registers this middleware at slot ④ (see the order block in
 * `bootstrap.ts`). It **adds** headers and never changes the existing four:
 *   - `Content-Security-Policy: default-src 'none'; frame-ancestors 'self'`
 *   - `Cross-Origin-Resource-Policy: same-site`
 *   - `Strict-Transport-Security` only when `ENABLE_HSTS=true`
 * Every other helmet header is off, so nothing else changes.
 *
 * PDFs get **no CSP**. Firefox's built-in viewer applies the response CSP, and
 * `default-src 'none'` stops the preview from rendering. The CSP is removed
 * just before the headers are written, once the content type is known.
 *
 * The docs page (`GET /api/<version>/docs`) gets its own CSP so the reference
 * UI can load. It allows only the pinned Scalar bundle (`SCALAR_BUNDLE`, with
 * SRI) and a per-response nonce.
 */
export type SecurityHeadersProfile = "current" | "strict"

export function resolveSecurityHeadersProfile(value: string | undefined): SecurityHeadersProfile {
	return value?.trim().toLowerCase() === "strict" ? "strict" : "current"
}

export function isHstsEnabled(value: string | undefined): boolean {
	return value?.trim().toLowerCase() === "true"
}

export const STRICT_API_CSP = "default-src 'none'; frame-ancestors 'self'"

const DOCS_PAGE_PATH = /^\/api\/[^/]+\/docs\/?$/

function baseOptions(hsts: boolean): HelmetOptions {
	return {
		// Added by the strict profile.
		crossOriginResourcePolicy: { policy: "same-site" },
		hsts: hsts ? { maxAge: 31_536_000, includeSubDomains: true, preload: false } : false,
		// Already set by today's middleware, or not applied, so they stay exactly as today.
		frameguard: false,
		noSniff: false,
		referrerPolicy: false,
		xssFilter: false,
		hidePoweredBy: false,
		crossOriginEmbedderPolicy: false,
		crossOriginOpenerPolicy: false,
		originAgentCluster: false,
		dnsPrefetchControl: false,
		ieNoOpen: false,
		permittedCrossDomainPolicies: false,
	}
}

/** CORP and HSTS from helmet; the API CSP is set verbatim as STRICT_API_CSP. */
export function buildStrictHelmetOptions(hsts: boolean): HelmetOptions {
	return { ...baseOptions(hsts), contentSecurityPolicy: false }
}

export function buildDocsHelmetOptions(hsts: boolean): HelmetOptions {
	return {
		...baseOptions(hsts),
		contentSecurityPolicy: {
			useDefaults: false,
			directives: {
				"default-src": ["'none'"],
				"script-src": [
					(_req, res) => `'nonce-${(res as Response).locals.cspNonce as string}'`,
					SCALAR_BUNDLE.url,
				],
				// Scalar injects style elements and attributes at runtime. Docs page only.
				"style-src": ["'unsafe-inline'"],
				"connect-src": ["'self'"],
				"img-src": ["'self'", "data:"],
				"font-src": ["'self'", "data:"],
				"frame-ancestors": ["'self'"],
				"base-uri": ["'none'"],
				"form-action": ["'none'"],
			},
		},
	}
}

export function isApiDocsPageRequest(req: { method?: string; path?: string }): boolean {
	return req.method === "GET" && DOCS_PAGE_PATH.test(req.path ?? "")
}

/** Drops the CSP from a PDF response just before its headers are written. */
export function exemptPdfFromCsp(res: ServerResponse): void {
	const writeHead = res.writeHead
	res.writeHead = function (
		this: ServerResponse,
		...args: Parameters<ServerResponse["writeHead"]>
	) {
		const type = String(this.getHeader("content-type") ?? "")
		const headerArg = args.find(arg => arg && typeof arg === "object" && !Array.isArray(arg)) as
			Record<string, unknown> | undefined
		const argType = String(
			Object.entries(headerArg ?? {}).find(([key]) => key.toLowerCase() === "content-type")?.[1] ??
				""
		)
		if (/^application\/pdf\b/i.test(type) || /^application\/pdf\b/i.test(argType)) {
			this.removeHeader("content-security-policy")
		}
		return writeHead.apply(this, args)
	} as ServerResponse["writeHead"]
}

/** Slot ④ middleware, registered only when the profile is `strict`. */
export function createStrictSecurityHeadersMiddleware(options: { hsts: boolean }): RequestHandler {
	const apiHeaders = helmet(buildStrictHelmetOptions(options.hsts))
	const docsHeaders = helmet(buildDocsHelmetOptions(options.hsts))
	return (req: Request, res: Response, next: NextFunction) => {
		exemptPdfFromCsp(res)
		if (isApiDocsPageRequest(req)) {
			res.locals.cspNonce = randomBytes(16).toString("base64")
			docsHeaders(req, res, next)
			return
		}
		res.setHeader("Content-Security-Policy", STRICT_API_CSP)
		apiHeaders(req, res, next)
	}
}
