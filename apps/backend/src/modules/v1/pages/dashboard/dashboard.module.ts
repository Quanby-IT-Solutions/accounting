import { Module } from "@nestjs/common"

import { DashboardPageController } from "./dashboard.controller"
import { DashboardPageService } from "./dashboard.service"

@Module({
	controllers: [DashboardPageController],
	providers: [DashboardPageService],
	exports: [DashboardPageService],
})
export class DashboardPageModule {}
