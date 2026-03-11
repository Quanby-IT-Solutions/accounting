import { Module } from "@nestjs/common"

import { ReportsRpciPageController } from "./reports-rpci.controller"
import { ReportsRpciPageService } from "./reports-rpci.service"

@Module({
	controllers: [ReportsRpciPageController],
	providers: [ReportsRpciPageService],
	exports: [ReportsRpciPageService],
})
export class ReportsRpciPageModule {}
