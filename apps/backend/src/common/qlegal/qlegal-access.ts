import {
	applyDecorators,
	CanActivate,
	createParamDecorator,
	ExecutionContext,
	Injectable,
	Module,
	UnauthorizedException,
	UseGuards,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { createHash, timingSafeEqual } from "node:crypto"
import { OptionalAuth } from "@thallesp/nestjs-better-auth"
import { eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { clearWorkspaceActor } from "@/common/security/workspace-context"

@Injectable()
export class QlegalAccessGuard implements CanActivate {
	private readonly db = createDBClient()
	constructor(private readonly config: ConfigService) {}

	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest()
		const supplied = request.headers["x-qlegal-api-key"]
		// A supplied key must be valid even when a browser session is also present.
		if (supplied !== undefined) {
			const digest = this.config.get<string>("QLEGAL_API_KEY_SHA256") ?? ""
			const userId = this.config.get<string>("QLEGAL_USER_ID")
			const companyId = this.config.get<string>("QLEGAL_COMPANY_ID")
			if (
				typeof supplied !== "string" ||
				supplied.length < 32 ||
				supplied.length > 256 ||
				!/^[a-f0-9]{64}$/.test(digest) ||
				!userId ||
				!companyId
			) {
				throw new UnauthorizedException("Invalid QLegal API key")
			}
			const actual = createHash("sha256").update(supplied).digest()
			if (!timingSafeEqual(actual, Buffer.from(digest, "hex")))
				throw new UnauthorizedException("Invalid QLegal API key")
			const [actor] = await this.db
				.select({
					id: users.id,
					companyId: users.companyId,
					isSuspended: users.isSuspended,
					lockedAt: users.lockedAt,
				})
				.from(users)
				.where(eq(users.id, userId))
				.limit(1)
			if (!actor || actor.companyId !== companyId || actor.isSuspended || actor.lockedAt)
				throw new UnauthorizedException("QLegal integration account is unavailable")
			clearWorkspaceActor()
			request.qlegalActorId = actor.id
			return true
		}
		if (!request.session?.user?.id)
			throw new UnauthorizedException("A QLegal API key or authenticated session is required")
		request.qlegalActorId = request.session.user.id
		return true
	}
}

// Only explicitly decorated endpoints accept the integration key.
export const QlegalAccess = () => applyDecorators(OptionalAuth(), UseGuards(QlegalAccessGuard))
export const QlegalActor = createParamDecorator(
	(_data: unknown, context: ExecutionContext): string =>
		context.switchToHttp().getRequest().qlegalActorId
)

@Module({ providers: [QlegalAccessGuard], exports: [QlegalAccessGuard] })
export class QlegalAccessModule {}
