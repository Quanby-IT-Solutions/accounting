import { Module } from "@nestjs/common"

import { AdjustmentDocumentsController } from "./adjustment-documents.controller"
import { AdjustmentDocumentsService } from "./adjustment-documents.service"

@Module({
	controllers: [AdjustmentDocumentsController],
	providers: [AdjustmentDocumentsService],
	exports: [AdjustmentDocumentsService],
})
export class AdjustmentDocumentsModule {}
