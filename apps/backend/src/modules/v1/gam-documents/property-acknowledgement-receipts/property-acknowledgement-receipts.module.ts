import { Module } from "@nestjs/common"

import { PropertyAcknowledgementReceiptsController } from "./property-acknowledgement-receipts.controller"
import { PropertyAcknowledgementReceiptsService } from "./property-acknowledgement-receipts.service"

@Module({
	controllers: [PropertyAcknowledgementReceiptsController],
	providers: [PropertyAcknowledgementReceiptsService],
	exports: [PropertyAcknowledgementReceiptsService],
})
export class PropertyAcknowledgementReceiptsModule {}
