import { Injectable } from "@nestjs/common"

import { budgetAllocationLineItems, budgetAllocationRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class BudgetAllocationsService extends FinanceDomainService {
	constructor() {
		super({
			label: "Budget allocation",
			prefix: "BA",
			records: budgetAllocationRecords,
			lineItems: budgetAllocationLineItems,
			extraFieldKeys: ["sourceProposalRef"],
		})
	}
}
