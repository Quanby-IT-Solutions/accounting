import { Module } from "@nestjs/common"

import { WorkspaceDataController } from "./workspace-data.controller"

@Module({ controllers: [WorkspaceDataController] })
export class WorkspaceDataModule {}
