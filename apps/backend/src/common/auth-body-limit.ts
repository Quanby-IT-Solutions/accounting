import type { IncomingMessage, ServerResponse } from "node:http"
import * as express from "express"

/**
 * Opt-in auth request body cap (AUTH-3). Adapted from the template's
 * `common/auth-body-limit.ts`.
 *
 * `AUTH_BODY_LIMIT_BYTES` unset (default): not registered; nothing changes.
 * Set: registered at slot ⑥ (after the origin check, before the body
 * parsers). A POST, PUT, PATCH or DELETE to `/api/v<n>/auth/*` with a body over
 * the limit, of any content type, gets 413 and never reaches Better Auth:
 *   - JSON bodies go through `express.json` with the auth limit, so malformed
 *     and oversized JSON take exactly today's error path and envelope;
 *   - other content types are read up to the limit and handed on as a string
 *     (body-parser's `_body` flag stops the 2 MB parser from re-reading the
 *     stream). Over the limit, a body-parser-style `entity.too.large` error is
 *     passed to `next`, so the response is today's 413 envelope too.
 * Every other route, including the 2 MB API JSON limit and uploads, is untouched.
 */
const AUTH_PATH = /^\/api\/v\d+\/auth(?:\/|\?|$)/
const BODYLESS_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

export type PayloadTooLargeLog = {
	requestId: string | undefined
	status: 413
	type: "entity.too.large"
}

type CappedRequest = IncomingMessage & {
	body?: unknown
	_body?: boolean
	id?: unknown
	originalUrl?: string
}

/** Unset, empty, non-numeric or non-positive → undefined (not registered). */
export function resolveAuthBodyLimit(value: string | undefined): number | undefined {
	const trimmed = value?.trim()
	if (!trimmed || !/^\d+$/.test(trimmed)) return undefined
	const limit = Number(trimmed)
	return Number.isSafeInteger(limit) && limit > 0 ? limit : undefined
}

export function isAuthBodyRequest(req: IncomingMessage): boolean {
	const method = (req.method ?? "").toUpperCase()
	if (!method || BODYLESS_METHODS.has(method)) return false
	const path = (req as CappedRequest).originalUrl ?? req.url ?? ""
	if (!AUTH_PATH.test(path)) return false
	return req.headers["content-length"] !== "0"
}

function declaredLength(req: IncomingMessage): number | undefined {
	const value = req.headers["content-length"]?.trim()
	return value && /^\d+$/.test(value) ? Number(value) : undefined
}

/** The error body-parser raises, so the existing exception filter renders today's 413 envelope. */
export function payloadTooLargeError(limit: number): Error & { status: number; type: string } {
	return Object.assign(new Error("request entity too large"), {
		status: 413,
		statusCode: 413,
		expose: true,
		type: "entity.too.large",
		limit,
	})
}

function requestIdOf(req: CappedRequest): string | undefined {
	return req.id !== undefined && req.id !== null ? String(req.id) : undefined
}

/** Slot ⑥ middleware. */
export function createAuthBodyLimit(limit: number, log: (entry: PayloadTooLargeLog) => void) {
	const jsonParser = express.json({ limit })
	const tooLarge = (req: CappedRequest, res: ServerResponse, next: (error?: unknown) => void) => {
		log({ requestId: requestIdOf(req), status: 413, type: "entity.too.large" })
		// Don't read the unread remainder once the 413 has been sent.
		const drop = () => {
			req.on("error", () => {})
			if (!req.destroyed) req.destroy()
		}
		res.once("finish", drop)
		res.once("close", drop)
		next(payloadTooLargeError(limit))
	}

	return (req: CappedRequest, res: ServerResponse, next: (error?: unknown) => void): void => {
		if (!isAuthBodyRequest(req)) return next()

		const contentType = req.headers["content-type"] ?? ""
		if (/^application\/([\w.+-]+\+)?json\b/i.test(contentType)) {
			jsonParser(req as never, res as never, (error?: unknown) => {
				if ((error as { type?: string } | undefined)?.type === "entity.too.large")
					log({ requestId: requestIdOf(req), status: 413, type: "entity.too.large" })
				next(error)
			})
			return
		}

		const declared = declaredLength(req)
		if (declared !== undefined && declared > limit) return tooLarge(req, res, next)

		const chunks: Buffer[] = []
		let received = 0
		let settled = false
		const cleanup = () => {
			req.removeListener("data", onData)
			req.removeListener("end", onEnd)
			req.removeListener("error", onError)
		}
		const onData = (chunk: Buffer | string) => {
			if (settled) return
			const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk
			received += buffer.length
			if (received > limit) {
				settled = true
				cleanup()
				req.pause()
				tooLarge(req, res, next)
				return
			}
			chunks.push(buffer)
		}
		const onEnd = () => {
			if (settled) return
			settled = true
			cleanup()
			req.body = Buffer.concat(chunks).toString("utf8")
			req._body = true
			next()
		}
		const onError = (error: unknown) => {
			if (settled) return
			settled = true
			cleanup()
			next(error)
		}
		req.on("data", onData)
		req.on("end", onEnd)
		req.on("error", onError)
	}
}
