import { Controller, Header } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { AuditPageDenial } from "@/common/security/audit-page-denial"
import { withHttpErrors } from "@/common/security/orpc-http-error"
import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { InvoiceReportsService } from "./invoice-reports.service"

@Controller()
@RequireAnyPage("/accounting/sales-invoice")
// A refused report is audited (DSH-1, P15).
@AuditPageDenial({ module: "invoice-reports", entityName: "Invoice report" })
export class InvoiceReportsController {
	constructor(private readonly service: InvoiceReportsService) {}
	@Header("Cache-Control", "private, no-store")
	@Implement(v1.invoiceReports.overview)
	overview(@Session() session: UserSession) {
		return implement(v1.invoiceReports.overview).handler(({ input }) =>
			withHttpErrors(() => this.service.overview(input, session.user.id))
		)
	}
	@Header("Cache-Control", "private, no-store")
	@Implement(v1.invoiceReports.exportCsv)
	exportCsv(@Session() session: UserSession) {
		return implement(v1.invoiceReports.exportCsv).handler(({ input }) =>
			withHttpErrors(() => this.service.exportCsv(input, session.user.id))
		)
	}
}
