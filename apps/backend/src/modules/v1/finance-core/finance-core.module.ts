import { Module } from "@nestjs/common"

import { AuditReportsModule } from "./audit-reports/audit-reports.module"
import { BudgetAllocationsModule } from "./budget-allocations/budget-allocations.module"
import { BudgetProposalsModule } from "./budget-proposals/budget-proposals.module"
import { ExpenditureReportsModule } from "./expenditure-reports/expenditure-reports.module"
import { FundReleasesModule } from "./fund-releases/fund-releases.module"
import { RevenueCollectionsModule } from "./revenue-collections/revenue-collections.module"

@Module({
	imports: [
		BudgetProposalsModule,
		BudgetAllocationsModule,
		FundReleasesModule,
		RevenueCollectionsModule,
		ExpenditureReportsModule,
		AuditReportsModule,
	],
})
export class FinanceCoreModule {}
