import { Injectable } from "@nestjs/common"

import { expenditureReportLineItems, expenditureReportRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class ExpenditureReportsService extends FinanceDomainService {
	constructor() {
		super({
			label: "Expenditure report",
			prefix: "ER",
			records: expenditureReportRecords,
			lineItems: expenditureReportLineItems,
			extraFieldKeys: ["linkedFundReleaseRef", "linkedPoNo"],
		})
	}
}
