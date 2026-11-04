import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { SalesReturnsController } from "./sales-returns.controller"
import { SalesReturnsService } from "./sales-returns.service"

@Module({
	imports: [AccountingEngineModule, DocumentArchiveModule],
	controllers: [SalesReturnsController],
	providers: [SalesReturnsService],
	exports: [SalesReturnsService],
})
export class SalesReturnsModule {}
