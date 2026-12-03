import { Controller, Get, Header, UnauthorizedException } from "@nestjs/common"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { BranchWorkspacesService } from "./branch-workspaces.service"

@Controller({ path: "branch-workspaces", version: "1" })
export class BranchWorkspacesController {
	constructor(private readonly service: BranchWorkspacesService) {}
	@Get()
	@Header("Cache-Control", "private, no-store")
	directory(@Session() session: UserSession) {
		if (!session?.user?.id) throw new UnauthorizedException("An authenticated session is required.")
		return this.service.directory(session.user.id)
	}
}
