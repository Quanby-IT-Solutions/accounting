import { Module } from "@nestjs/common"

import { ReportsRlsddspPageController } from "./reports-rlsddsp.controller"
import { ReportsRlsddspPageService } from "./reports-rlsddsp.service"

@Module({
	controllers: [ReportsRlsddspPageController],
	providers: [ReportsRlsddspPageService],
	exports: [ReportsRlsddspPageService],
})
export class ReportsRlsddspPageModule {}
