import {
	CallHandler,
	ConflictException,
	ExecutionContext,
	Injectable,
	NestInterceptor,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { from, Observable, of, throwError } from "rxjs"
import { catchError, switchMap, tap } from "rxjs/operators"

import { createDBClient } from "@repo/db/client"
import { gamPageCollections } from "@repo/db/schema"

import { expectIdempotentResponse, takeIdempotentResponse } from "./orpc-idempotent-response"

const MODULE_KEY = "idempotency-receipts"

type Actor = { id?: string; companyId?: string | null }

// SET-9: routes that take credentials or answer with a token or sign-in link.
// They never get a receipt, whatever header is sent: a receipt keeps the
// request hash and the whole response. Matched as Express routes them.
const NEVER_RECEIPTED = [
	/^\/api\/v\d+\/auth(?:\/|$)/i,
	/^\/api\/v\d+\/users\/forgot-password(?:\/|$)/i,
	/^\/api\/v\d+\/users\/[^/]+\/reset-password(?:\/|$)/i,
	/^\/api\/v\d+\/einvoice\/buyer(?:-link)?(?:\/|$)/i,
	/^\/api\/v\d+\/accounting-audit-entries\/search\/?$/i,
]

function neverReceipted(url: string) {
	const path = url.split("?")[0]!
	return NEVER_RECEIPTED.some(route => route.test(path))
}

// A key that names a password value, such as password, newPassword,
// currentPassword, temporaryPassword or passwordConfirmation. Flags like
// mustChangePassword are booleans and stay in the hash.
const PASSWORD_KEY = /(?:password|passwd|passphrase|pwd)(?:_?confirm(?:ation)?)?$/i

/**
 * SET-9: no password enters the hash input, on any route and at any depth, so a
 * receipt holds nothing derived from one. Two requests that differ only in a
 * password are the same intent. Every other field is hashed as sent.
 */
function withoutPasswords(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(withoutPasswords)
	if (!value || typeof value !== "object") return value
	const prototype = Object.getPrototypeOf(value)
	if (prototype !== Object.prototype && prototype !== null) return value
	return Object.fromEntries(
		Object.entries(value)
			.filter(
				([key, field]) =>
					!(PASSWORD_KEY.test(key) && (typeof field === "string" || typeof field === "number"))
			)
			.map(([key, field]) => [key, withoutPasswords(field)])
	)
}

function requestHash(method: string, url: string, body: unknown) {
	return createHash("sha256")
		.update(JSON.stringify({ method, url, body: withoutPasswords(body ?? null) }))
		.digest("hex")
}

function receiptKey(userId: string, companyId: string, key: string) {
	return createHash("sha256").update(`${userId}:${companyId}:${key}`).digest("hex")
}

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
	private readonly db = createDBClient()

	intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
		if (context.getType() !== "http") return next.handle()
		const request = context.switchToHttp().getRequest<{
			method: string
			originalUrl: string
			body?: unknown
			headers: Record<string, string | string[] | undefined>
			user?: Actor
			currentActor?: Actor
		}>()
		const header = request.headers["idempotency-key"]
		const key = Array.isArray(header) ? header[0] : header
		if (!key || !/^[0-9a-f-]{36}$/i.test(key)) return next.handle()
		if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next.handle()
		if (neverReceipted(request.originalUrl)) return next.handle()
		const actor = request.user?.id ? request.user : request.currentActor
		const userId = actor?.id
		const companyId = actor?.companyId
		if (!userId || !companyId) return next.handle()
		const hash = requestHash(request.method, request.originalUrl, request.body ?? null)
		const collectionKey = receiptKey(userId, companyId, key)
		return from(this.find(collectionKey)).pipe(
			switchMap(existing => {
				if (existing) {
					if (existing.requestHash !== hash)
						throw new ConflictException(
							"This offline operation was already used with different details."
						)
					if (existing.body !== undefined) return of(existing.body)
					throw new ConflictException("This change is already syncing. Retry it.")
				}
				return from(this.reserve(collectionKey, userId, hash)).pipe(
					switchMap(reserved => {
						if (!reserved) return from(this.replay(collectionKey, hash))
						// INV-6 (AC3): an oRPC route sends its own answer, so the value seen
						// here is undefined; its send-response hook keeps the answer instead.
						expectIdempotentResponse(request)
						return next.handle().pipe(
							tap(body => {
								const sent = takeIdempotentResponse(request)
								if (sent && sent.status >= 400) {
									// A refused oRPC write took no effect: free the key, as a thrown error does.
									void this.release(collectionKey).catch(() => undefined)
									return
								}
								void this.complete(collectionKey, hash, sent ? sent.body : body).catch(
									() => undefined
								)
							}),
							catchError(error => {
								takeIdempotentResponse(request)
								void this.release(collectionKey).catch(() => undefined)
								return throwError(() => error)
							})
						)
					})
				)
			})
		)
	}

	private async find(collectionKey: string) {
		const [row] = await this.db
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, MODULE_KEY),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
			.limit(1)
		if (!row || !row.payload || typeof row.payload !== "object") return null
		return row.payload as { requestHash?: string; body?: unknown }
	}

	private async reserve(collectionKey: string, userId: string, hash: string) {
		try {
			await this.db.insert(gamPageCollections).values({
				moduleKey: MODULE_KEY,
				collectionKey,
				payload: { requestHash: hash },
				updatedBy: userId,
			})
			return true
		} catch {
			return false
		}
	}

	private async replay(collectionKey: string, hash: string) {
		const existing = await this.find(collectionKey)
		if (!existing) throw new ConflictException("This change is already syncing. Retry it.")
		if (existing.requestHash !== hash)
			throw new ConflictException("This offline operation was already used with different details.")
		if (existing.body === undefined)
			throw new ConflictException("This change is already syncing. Retry it.")
		return existing.body
	}

	private async complete(collectionKey: string, hash: string, body: unknown) {
		await this.db
			.update(gamPageCollections)
			.set({ payload: { requestHash: hash, body }, updatedAt: new Date() })
			.where(
				and(
					eq(gamPageCollections.moduleKey, MODULE_KEY),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
	}

	private async release(collectionKey: string) {
		await this.db
			.delete(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, MODULE_KEY),
					eq(gamPageCollections.collectionKey, collectionKey)
				)
			)
	}
}
