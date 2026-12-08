import type { ExecutionContext } from "@nestjs/common"
import type { ThrottlerModuleOptions } from "@nestjs/throttler"

/**
 * Opt-in global API throttler (API-4). Adapted from the template's
 * throttler block (commit `1b45ba9b`).
 *
 * `THROTTLE_ENABLED` unset (default): ThrottlerModule and its guard are not
 * registered, so no route can return a 429 it couldn't return before.
 *
 * Enabled, and only with `AUTH_CLIENT_ADDRESS_MODE=trusted` (otherwise every
 * browser request through the web proxy would share one key), two
 * throttlers keyed on `req.ip` run as the last Nest guard (slot ⑪):
 *   - `default`: `THROTTLE_LIMIT` per `THROTTLE_TTL` ms (600 / 60 s). Offline
 *     sync, OCR, upload and health are exempt.
 *   - `strict`: `THROTTLE_STRICT_LIMIT` per `THROTTLE_STRICT_TTL` ms (10 / 60 s),
 *     only on the public buyer link and its PDF.
 * Path rules instead of decorators, so no existing controller changes.
 * Better Auth routes are Express middleware and keep their own limiter.
 */
type Env = Readonly<Record<string, string | undefined>>

export type ThrottleSettings =
	| { enabled: false; warning?: string }
	| { enabled: true; ttl: number; limit: number; strictTtl: number; strictLimit: number }

function positiveInt(value: string | undefined, fallback: number): number {
	const parsed = Number(value?.trim())
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback
}

export function resolveThrottleSettings(env: Env): ThrottleSettings {
	if (env.THROTTLE_ENABLED?.trim().toLowerCase() !== "true") return { enabled: false }
	if (env.AUTH_CLIENT_ADDRESS_MODE?.trim().toLowerCase() !== "trusted") {
		return {
			enabled: false,
			warning:
				'THROTTLE_ENABLED=true is ignored: AUTH_CLIENT_ADDRESS_MODE is not "trusted", so every request through the web ' +
				"proxy would share one limit and buyers would be throttled together. Enable trusted client addresses first " +
				'(docs/onpremise.md, "Enabling trusted client address").',
		}
	}
	return {
		enabled: true,
		ttl: positiveInt(env.THROTTLE_TTL, 60_000),
		limit: positiveInt(env.THROTTLE_LIMIT, 600),
		strictTtl: positiveInt(env.THROTTLE_STRICT_TTL, 60_000),
		strictLimit: positiveInt(env.THROTTLE_STRICT_LIMIT, 10),
	}
}

const EXEMPT = [
	/^\/api\/v\d+\/einvoice\/offline-serial-sync(?:[/?]|$)/,
	/^\/api\/v\d+\/einvoice\/offline-blocks(?:[/?]|$)/,
	/^\/api\/v\d+\/ocr(?:[/?]|$)/,
	/^\/api\/v\d+\/upload(?:[/?]|$)/,
	/^\/api\/v\d+\/health(?:[/?]|$)/,
]
const BUYER = /^\/api\/v\d+\/einvoice\/buyer\/[^/?]+(?:\/pdf)?(?:\?|$)/

export function isThrottleExemptPath(path: string): boolean {
	return EXEMPT.some(rule => rule.test(path))
}

export function isBuyerLinkPath(path: string): boolean {
	return BUYER.test(path)
}

function pathOf(context: ExecutionContext): string {
	const req = context.switchToHttp().getRequest<{ originalUrl?: string; url?: string }>()
	return req.originalUrl ?? req.url ?? ""
}

export function buildThrottlerOptions(
	settings: Extract<ThrottleSettings, { enabled: true }>
): ThrottlerModuleOptions {
	return {
		throttlers: [
			{
				name: "default",
				ttl: settings.ttl,
				limit: settings.limit,
				skipIf: context => isThrottleExemptPath(pathOf(context)),
			},
			{
				name: "strict",
				ttl: settings.strictTtl,
				limit: settings.strictLimit,
				skipIf: context => !isBuyerLinkPath(pathOf(context)),
			},
		],
	}
}
