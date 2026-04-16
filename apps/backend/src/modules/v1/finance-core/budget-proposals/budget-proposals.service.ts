import { Injectable } from "@nestjs/common"

import { budgetProposalLineItems, budgetProposalRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class BudgetProposalsService extends FinanceDomainService {
	constructor() {
		super({
			label: "Budget proposal",
			prefix: "BP",
			records: budgetProposalRecords,
			lineItems: budgetProposalLineItems,
		})
	}
}
