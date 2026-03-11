import { Module } from "@nestjs/common"

import { ReportsRpcspPageController } from "./reports-rpcsp.controller"
import { ReportsRpcspPageService } from "./reports-rpcsp.service"

@Module({
	controllers: [ReportsRpcspPageController],
	providers: [ReportsRpcspPageService],
	exports: [ReportsRpcspPageService],
})
export class ReportsRpcspPageModule {}
