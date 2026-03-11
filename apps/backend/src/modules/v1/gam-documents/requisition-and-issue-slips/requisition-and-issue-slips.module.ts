import { Module } from "@nestjs/common"

import { RequisitionAndIssueSlipsController } from "./requisition-and-issue-slips.controller"
import { RequisitionAndIssueSlipsService } from "./requisition-and-issue-slips.service"

@Module({
	controllers: [RequisitionAndIssueSlipsController],
	providers: [RequisitionAndIssueSlipsService],
	exports: [RequisitionAndIssueSlipsService],
})
export class RequisitionAndIssueSlipsModule {}
