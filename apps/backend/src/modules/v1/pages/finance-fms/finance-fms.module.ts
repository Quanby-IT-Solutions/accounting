import { Module } from "@nestjs/common"

import { FinanceFmsPageController } from "./finance-fms.controller"
import { FinanceFmsPageService } from "./finance-fms.service"

@Module({
	controllers: [FinanceFmsPageController],
	providers: [FinanceFmsPageService],
	exports: [FinanceFmsPageService],
})
export class FinanceFmsPageModule {}
