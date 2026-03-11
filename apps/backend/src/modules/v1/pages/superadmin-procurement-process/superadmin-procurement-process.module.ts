import { Module } from "@nestjs/common"

import { SuperadminProcurementProcessPageController } from "./superadmin-procurement-process.controller"
import { SuperadminProcurementProcessPageService } from "./superadmin-procurement-process.service"

@Module({
	controllers: [SuperadminProcurementProcessPageController],
	providers: [SuperadminProcurementProcessPageService],
	exports: [SuperadminProcurementProcessPageService],
})
export class SuperadminProcurementProcessPageModule {}
