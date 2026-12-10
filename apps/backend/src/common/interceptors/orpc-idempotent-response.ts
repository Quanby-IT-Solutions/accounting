import type { ORPCModuleConfig } from "@orpc/nest"

/**
 * INV-6 (AC3): lets the global IdempotencyInterceptor store the answer of an
 * oRPC route.
 *
 * An oRPC route (`@Implement`) writes its own response inside its route
 * interceptor, so the value the global interceptor sees is `undefined`, and an
 * oRPC refusal (400, 403, 404...) never reaches it as an error. Without this,
 * a keyed oRPC write is still run only once per key, but its receipt has no
 * answer: a replay gets 409 "already syncing" instead of the stored answer, and
 * a refused request keeps its key.
 *
 * The global interceptor marks a request that carries a valid
 * `Idempotency-Key` ({@link expectIdempotentResponse}); oRPC's send-response
 * hook then copies the status and body it is about to send onto that request
 * ({@link captureIdempotentResponse}). A request without the mark (no header)
 * is not touched, so it behaves exactly as before.
 */
export const IDEMPOTENT_RESPONSE = Symbol.for("quanby.idempotentResponse")

/** What an oRPC route sent: its HTTP status and its encoded JSON body. */
export type CapturedResponse = { status: number; body: unknown }

type Holder = { [IDEMPOTENT_RESPONSE]?: CapturedResponse | null }

/** Marks [request] so the oRPC answer to it is kept for its receipt. */
export function expectIdempotentResponse(request: object) {
	;(request as Holder)[IDEMPOTENT_RESPONSE] = null
}

/**
 * The oRPC answer kept for [request], if any, and clears the mark. `undefined`
 * for a non-oRPC route (its handler returned the value itself).
 */
export function takeIdempotentResponse(request: object): CapturedResponse | undefined {
	const holder = request as Holder
	if (!(IDEMPOTENT_RESPONSE in holder)) return undefined
	const captured = holder[IDEMPOTENT_RESPONSE] ?? undefined
	delete holder[IDEMPOTENT_RESPONSE]
	return captured
}

type SendResponseInterceptor = NonNullable<ORPCModuleConfig["sendResponseInterceptors"]>[number]

/** oRPC send-response hook: copies the answer onto a marked request only. */
export const captureIdempotentResponse: SendResponseInterceptor = options => {
	const request = options.request as Holder | undefined
	if (request && typeof request === "object" && IDEMPOTENT_RESPONSE in request) {
		request[IDEMPOTENT_RESPONSE] = {
			status: options.standardResponse.status,
			body: options.standardResponse.body,
		}
	}
	return options.next()
}
