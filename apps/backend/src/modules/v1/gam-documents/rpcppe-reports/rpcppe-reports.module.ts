import { Module } from "@nestjs/common"

import { RpcppeReportsController } from "./rpcppe-reports.controller"
import { RpcppeReportsService } from "./rpcppe-reports.service"

@Module({
	controllers: [RpcppeReportsController],
	providers: [RpcppeReportsService],
	exports: [RpcppeReportsService],
})
export class RpcppeReportsModule {}
