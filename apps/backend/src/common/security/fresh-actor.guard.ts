import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Injectable,
	UnauthorizedException,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import { fromNodeHeaders } from "better-auth/node"
import { and, eq, gt } from "drizzle-orm"

import { getAuth } from "@repo/auth"
import { createDBClient } from "@repo/db/client"
import { sessions } from "@repo/db/schema"

import { isPlatformAdministrator, requireCurrentActor } from "./actor-policy"

@Injectable()
export class FreshActorGuard implements CanActivate {
	constructor(private readonly reflector: Reflector) {}

	async canActivate(context: ExecutionContext) {
		if (context.getType() !== "http") return true
		if (this.reflector.getAllAndOverride("PUBLIC", [context.getHandler(), context.getClass()]))
			return true
		const request = context.switchToHttp().getRequest()
		const session =
			request.session === undefined
				? await getAuth().api.getSession({ headers: fromNodeHeaders(request.headers ?? {}) })
				: request.session
		// Authentication and explicit integration guards decide anonymous/optional access.
		if (!session?.user?.id) return true
		const actor = await requireCurrentActor(session.user.id, { allowPasswordChangeRequired: true })
		const [activeSession] = await createDBClient()
			.select({ id: sessions.id })
			.from(sessions)
			.where(
				and(
					eq(sessions.id, session.session.id),
					eq(sessions.userId, actor.id),
					gt(sessions.expiresAt, new Date())
				)
			)
			.limit(1)
		if (!activeSession) throw new UnauthorizedException("Your session has expired")
		const pathname = String(request.path ?? request.url ?? "")
			.split("?")[0]
			?.replace(/^\/api\/v[1-9]\d*/, "")
		const ownPath = `/users/${encodeURIComponent(actor.id)}`
		const isPasswordChange = request.method === "POST" && pathname === `${ownPath}/reset-password`
		const isOwnProfileRead = request.method === "GET" && pathname === ownPath
		if (actor.mustChangePassword && !isPasswordChange && !isOwnProfileRead) {
			throw new ForbiddenException("Change your password before continuing")
		}
		const isOwnAccountChange =
			isPasswordChange ||
			(request.method === "PATCH" && pathname === ownPath) ||
			(request.method === "POST" && pathname === `${ownPath}/esign`)
		if (
			!["GET", "HEAD", "OPTIONS"].includes(request.method) &&
			!actor.isAdmin &&
			!isPlatformAdministrator(actor.id) &&
			!isOwnAccountChange
		) {
			throw new ForbiddenException("This account has read-only company access")
		}
		request.session = { ...session, user: { ...session.user, ...actor } }
		request.user = request.session.user
		request.currentActor = actor
		return true
	}
}
