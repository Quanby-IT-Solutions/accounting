import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { DiscountsController } from "./discounts.controller"
import { DiscountsService } from "./discounts.service"

@Module({
	imports: [AccountingEngineModule, DocumentArchiveModule],
	controllers: [DiscountsController],
	providers: [DiscountsService],
	exports: [DiscountsService],
})
export class DiscountsModule {}
