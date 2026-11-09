import { Module } from "@nestjs/common"

import { ClientWorkspacesController } from "./client-workspaces.controller"
import { ClientWorkspacesService } from "./client-workspaces.service"

@Module({ controllers: [ClientWorkspacesController], providers: [ClientWorkspacesService] })
export class ClientWorkspacesModule {}
