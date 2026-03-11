import { Module } from "@nestjs/common"

import { ReportsRpcppePageController } from "./reports-rpcppe.controller"
import { ReportsRpcppePageService } from "./reports-rpcppe.service"

@Module({
	controllers: [ReportsRpcppePageController],
	providers: [ReportsRpcppePageService],
	exports: [ReportsRpcppePageService],
})
export class ReportsRpcppePageModule {}
