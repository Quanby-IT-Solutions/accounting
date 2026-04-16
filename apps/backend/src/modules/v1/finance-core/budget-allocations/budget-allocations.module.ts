import { Module } from "@nestjs/common"

import { BudgetAllocationsController } from "./budget-allocations.controller"
import { BudgetAllocationsService } from "./budget-allocations.service"

@Module({
	controllers: [BudgetAllocationsController],
	providers: [BudgetAllocationsService],
	exports: [BudgetAllocationsService],
})
export class BudgetAllocationsModule {}
