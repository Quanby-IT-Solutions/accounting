import { Module } from "@nestjs/common"

import { DashboardSnapshotController } from "./dashboard-snapshot.controller"
import { DashboardSnapshotService } from "./dashboard-snapshot.service"

@Module({
	controllers: [DashboardSnapshotController],
	providers: [DashboardSnapshotService],
	exports: [DashboardSnapshotService],
})
export class DashboardSnapshotModule {}
