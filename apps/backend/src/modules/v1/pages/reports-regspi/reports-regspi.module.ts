import { Module } from "@nestjs/common"

import { ReportsRegspiPageController } from "./reports-regspi.controller"
import { ReportsRegspiPageService } from "./reports-regspi.service"

@Module({
	controllers: [ReportsRegspiPageController],
	providers: [ReportsRegspiPageService],
	exports: [ReportsRegspiPageService],
})
export class ReportsRegspiPageModule {}
