import { Module } from "@nestjs/common"

import { ReportsRisPageController } from "./reports-ris.controller"
import { ReportsRisPageService } from "./reports-ris.service"

@Module({
	controllers: [ReportsRisPageController],
	providers: [ReportsRisPageService],
	exports: [ReportsRisPageService],
})
export class ReportsRisPageModule {}
