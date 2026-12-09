import { Module } from "@nestjs/common"

import { ClientWorkspacesController } from "./client-workspaces.controller"
import { ClientWorkspacesService } from "./client-workspaces.service"
import { WorkspaceSwitchDenials } from "./workspace-switch-denials"

@Module({
	controllers: [ClientWorkspacesController],
	providers: [ClientWorkspacesService, WorkspaceSwitchDenials],
})
export class ClientWorkspacesModule {}
