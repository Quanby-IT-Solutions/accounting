import { randomUUID } from "node:crypto"
import type { IncomingMessage, ServerResponse } from "node:http"
import type { Options } from "pino-http"

import { logBody, redactHeaders, sanitizeLogUrl } from "@repo/observability"

/**
 * Opt-in structured logging (OBS-1). Adapted from the template's
 * `config/pino-logger.config.ts` (PRs #67, #38).
 *
 * `LOG_FORMAT` unset or `nest` (default): nothing here is registered. Logs and
 * response headers are exactly as before, with no `X-Request-Id`.
 *
 * `LOG_FORMAT=json`:
 *   - slot ③ pino-http middleware logs exactly one JSON line per request,
 *     including auth routes, with `requestId`, `method`, `route`, `status` and
 *     `durationMs`, and echoes `X-Request-Id`;
 *   - `LoggerModule` routes every existing `new Logger(...)` call through pino,
 *     with no change to those modules;
 *   - every value in a redaction class (`@repo/observability`) is logged as
 *     `[redacted]`, and invoice, credit and refund bodies only as a byte count.
 */
export type LogFormat = "nest" | "json"

export function resolveLogFormat(value: string | undefined): LogFormat {
	return value?.trim().toLowerCase() === "json" ? "json" : "nest"
}

const LOG_LEVELS = new Set(["fatal", "error", "warn", "info", "debug", "trace", "silent"])

export function resolveLogLevel(value: string | undefined): string {
	const level = value?.trim().toLowerCase()
	return level && LOG_LEVELS.has(level) ? level : "info"
}

/** Inbound `X-Request-Id` values reused only when they match this (DOMAIN-MODEL "Headers"). */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,128}$/

/** The inbound id when safe to log and echo, otherwise a new UUIDv4. */
export function resolveRequestId(inbound: string | string[] | undefined): string {
	const value = Array.isArray(inbound) ? inbound[0] : inbound
	return value && REQUEST_ID_PATTERN.test(value) ? value : randomUUID()
}

type RoutedRequest = IncomingMessage & {
	id?: unknown
	body?: unknown
	baseUrl?: string
	originalUrl?: string
	route?: { path?: string }
}

/** Express route template (`/api/v1/invoices/:id`) when matched, else the sanitized path. */
export function routeTemplate(req: RoutedRequest): string {
	if (typeof req.route?.path === "string") return `${req.baseUrl ?? ""}${req.route.path}`
	const url = req.originalUrl ?? req.url ?? ""
	return sanitizeLogUrl(url.split("?")[0]) ?? ""
}

function withoutRequestIdHeader(headers: Record<string, unknown> | undefined) {
	if (!headers) return headers
	const { "x-request-id": _ignored, ...rest } = headers
	return redactHeaders(rest)
}

export function buildPinoHttpOptions(options: { level: string; autoLogging?: boolean }): Options {
	return {
		level: options.level,
		autoLogging: options.autoLogging ?? true,
		customAttributeKeys: { responseTime: "durationMs" },
		genReqId: (req: IncomingMessage, res: ServerResponse) => {
			// Reuse an id an earlier pino-http instance already assigned to this request.
			const existing = (req as RoutedRequest).id
			const id = existing != null ? String(existing) : resolveRequestId(req.headers["x-request-id"])
			res.setHeader("X-Request-Id", id)
			return id
		},
		// Evaluated when the request completes, so the parsed body and final status exist.
		customProps: (req, res) => {
			const routed = req as RoutedRequest
			const body = logBody(routed.originalUrl ?? routed.url, routed.body)
			return {
				requestId: routed.id != null ? String(routed.id) : undefined,
				method: req.method,
				route: routeTemplate(routed),
				status: res.statusCode,
				...(body === undefined ? {} : { body }),
			}
		},
		serializers: {
			// Serialized when the request starts (before body parsing); the body is in customProps.
			req: (req: { method?: string; url?: string; headers?: Record<string, unknown> }) => ({
				method: req.method,
				url: sanitizeLogUrl(req.url),
				headers: withoutRequestIdHeader(req.headers),
			}),
			res: (res: { statusCode?: number; headers?: Record<string, unknown> }) => ({
				statusCode: res.statusCode,
				headers: redactHeaders(res.headers),
			}),
		},
		customSuccessMessage: (req, res) =>
			`${req.method} ${routeTemplate(req as RoutedRequest)} ${res.statusCode}`,
		customErrorMessage: (req, res) =>
			`${req.method} ${routeTemplate(req as RoutedRequest)} ${res.statusCode}`,
	}
}
