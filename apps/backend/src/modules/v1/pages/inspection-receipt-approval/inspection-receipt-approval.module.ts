import { Module } from "@nestjs/common"

import { InspectionReceiptApprovalPageController } from "./inspection-receipt-approval.controller"
import { InspectionReceiptApprovalPageService } from "./inspection-receipt-approval.service"

@Module({
	controllers: [InspectionReceiptApprovalPageController],
	providers: [InspectionReceiptApprovalPageService],
	exports: [InspectionReceiptApprovalPageService],
})
export class InspectionReceiptApprovalPageModule {}
