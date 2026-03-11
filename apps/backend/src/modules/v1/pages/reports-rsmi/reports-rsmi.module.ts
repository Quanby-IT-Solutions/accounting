import { Module } from "@nestjs/common"

import { ReportsRsmiPageController } from "./reports-rsmi.controller"
import { ReportsRsmiPageService } from "./reports-rsmi.service"

@Module({
	controllers: [ReportsRsmiPageController],
	providers: [ReportsRsmiPageService],
	exports: [ReportsRsmiPageService],
})
export class ReportsRsmiPageModule {}
