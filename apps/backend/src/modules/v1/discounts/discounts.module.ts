import { Module } from "@nestjs/common"

import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { DiscountsController } from "./discounts.controller"
import { DiscountsService } from "./discounts.service"

@Module({
	imports: [AccountingEngineModule],
	controllers: [DiscountsController],
	providers: [DiscountsService],
	exports: [DiscountsService],
})
export class DiscountsModule {}
