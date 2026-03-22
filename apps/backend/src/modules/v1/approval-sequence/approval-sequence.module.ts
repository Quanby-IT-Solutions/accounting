import { Module } from "@nestjs/common"

import { ApprovalSequenceController } from "./approval-sequence.controller"
import { ApprovalSequenceService } from "./approval-sequence.service"

@Module({
	controllers: [ApprovalSequenceController],
	providers: [ApprovalSequenceService],
	exports: [ApprovalSequenceService],
})
export class ApprovalSequenceModule {}
