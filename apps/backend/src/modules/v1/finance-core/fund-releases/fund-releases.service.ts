import { Injectable } from "@nestjs/common"

import { fundReleaseLineItems, fundReleaseRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class FundReleasesService extends FinanceDomainService {
	constructor() {
		super({
			label: "Fund release",
			prefix: "FR",
			records: fundReleaseRecords,
			lineItems: fundReleaseLineItems,
			extraFieldKeys: ["sourceAllocationRef", "linkedPrNo"],
		})
	}
}
