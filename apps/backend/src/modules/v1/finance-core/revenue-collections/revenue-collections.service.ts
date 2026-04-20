import { Injectable } from "@nestjs/common"

import { revenueCollectionLineItems, revenueCollectionRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class RevenueCollectionsService extends FinanceDomainService {
	constructor() {
		super({
			label: "Revenue collection",
			prefix: "RC",
			records: revenueCollectionRecords,
			lineItems: revenueCollectionLineItems,
			extraFieldKeys: ["collectionSource", "accountableOffice"],
		})
	}
}
