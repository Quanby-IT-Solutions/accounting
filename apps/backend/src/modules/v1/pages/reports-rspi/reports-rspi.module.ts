import { Module } from "@nestjs/common"

import { ReportsRspiPageController } from "./reports-rspi.controller"
import { ReportsRspiPageService } from "./reports-rspi.service"

@Module({
	controllers: [ReportsRspiPageController],
	providers: [ReportsRspiPageService],
	exports: [ReportsRspiPageService],
})
export class ReportsRspiPageModule {}
