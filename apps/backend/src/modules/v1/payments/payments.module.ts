import { Module } from "@nestjs/common"

import { QlegalAccessModule } from "@/common/qlegal/qlegal-access"
import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"

import { PaymentsController } from "./payments.controller"
import { PaymentsService } from "./payments.service"

@Module({
	imports: [DocumentArchiveModule, QlegalAccessModule, AccountingEngineModule],
	// Invoice settlement keeps its existing behavior. COL-1 mounts only
	// payments.create (PaymentsController); the other routes stay gated.
	controllers: [PaymentsController],
	providers: [PaymentsService],
	exports: [PaymentsService],
})
export class PaymentsModule {}
