import { Module } from "@nestjs/common"

import { ReportsRrspPageController } from "./reports-rrsp.controller"
import { ReportsRrspPageService } from "./reports-rrsp.service"

@Module({
	controllers: [ReportsRrspPageController],
	providers: [ReportsRrspPageService],
	exports: [ReportsRrspPageService],
})
export class ReportsRrspPageModule {}
