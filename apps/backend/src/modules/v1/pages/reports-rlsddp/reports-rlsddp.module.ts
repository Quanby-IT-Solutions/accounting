import { Module } from "@nestjs/common"

import { ReportsRlsddpPageController } from "./reports-rlsddp.controller"
import { ReportsRlsddpPageService } from "./reports-rlsddp.service"

@Module({
	controllers: [ReportsRlsddpPageController],
	providers: [ReportsRlsddpPageService],
	exports: [ReportsRlsddpPageService],
})
export class ReportsRlsddpPageModule {}
