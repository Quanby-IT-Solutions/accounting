import { Module } from "@nestjs/common"

import { SuperadminDashboardPageController } from "./superadmin-dashboard.controller"
import { SuperadminDashboardPageService } from "./superadmin-dashboard.service"

@Module({
	controllers: [SuperadminDashboardPageController],
	providers: [SuperadminDashboardPageService],
	exports: [SuperadminDashboardPageService],
})
export class SuperadminDashboardPageModule {}
