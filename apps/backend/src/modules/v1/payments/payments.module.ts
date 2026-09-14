import { Module } from "@nestjs/common"

import { QlegalAccessModule } from "@/common/qlegal/qlegal-access"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { PaymentsController } from "./payments.controller"
import { PaymentsService } from "./payments.service"

@Module({
	imports: [QlegalAccessModule, AccountingEngineModule],
	controllers: [PaymentsController],
	providers: [PaymentsService],
	exports: [PaymentsService],
})
export class PaymentsModule {}
