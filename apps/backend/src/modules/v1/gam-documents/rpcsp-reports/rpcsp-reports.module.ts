import { Module } from "@nestjs/common"

import { RpcspReportsController } from "./rpcsp-reports.controller"
import { RpcspReportsService } from "./rpcsp-reports.service"

@Module({
	controllers: [RpcspReportsController],
	providers: [RpcspReportsService],
	exports: [RpcspReportsService],
})
export class RpcspReportsModule {}
