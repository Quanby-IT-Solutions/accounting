import { CanActivate, ExecutionContext, Injectable, UseGuards } from "@nestjs/common"

import { assertPlatformAdministrator } from "./actor-policy"

/** Legacy shared records have no provable company owner. Do not infer one from a role. */
@Injectable()
export class PlatformAdministrationGuard implements CanActivate {
	async canActivate(context: ExecutionContext): Promise<boolean> {
		const request = context.switchToHttp().getRequest()
		await assertPlatformAdministrator(request.session?.user?.id)
		return true
	}
}

export const PlatformAdministration = () => UseGuards(PlatformAdministrationGuard)
