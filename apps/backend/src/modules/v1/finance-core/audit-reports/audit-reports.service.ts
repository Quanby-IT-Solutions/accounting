import { Injectable } from "@nestjs/common"

import { auditReportLineItems, auditReportRecords } from "@repo/db/schema"

import { FinanceDomainService } from "../base/finance-domain.service"

@Injectable()
export class AuditReportsService extends FinanceDomainService {
	constructor() {
		super({
			label: "Audit report",
			prefix: "AR",
			records: auditReportRecords,
			lineItems: auditReportLineItems,
			extraFieldKeys: ["observationType", "linkedExpenditureRef", "resolutionStatus"],
		})
	}
}
