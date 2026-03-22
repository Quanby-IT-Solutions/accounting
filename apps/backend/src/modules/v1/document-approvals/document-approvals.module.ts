import { Module } from "@nestjs/common"

import { DocumentApprovalsController } from "./document-approvals.controller"
import { DocumentApprovalsService } from "./document-approvals.service"

@Module({
	controllers: [DocumentApprovalsController],
	providers: [DocumentApprovalsService],
	exports: [DocumentApprovalsService],
})
export class DocumentApprovalsModule {}
