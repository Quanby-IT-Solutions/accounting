import { Module } from "@nestjs/common"

import { QlegalAccessModule } from "@/common/qlegal/qlegal-access"
import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { PaymentsService } from "./payments.service"

@Module({
	imports: [DocumentArchiveModule, QlegalAccessModule, AccountingEngineModule],
	// Invoice settlement keeps its existing behavior without exposing a payments module.
	providers: [PaymentsService],
	exports: [PaymentsService],
})
export class PaymentsModule {}
