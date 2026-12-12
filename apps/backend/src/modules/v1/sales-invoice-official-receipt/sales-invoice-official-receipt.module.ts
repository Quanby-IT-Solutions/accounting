import { Module } from "@nestjs/common"

import { QlegalAccessModule } from "@/common/qlegal/qlegal-access"
import { BirEisModule } from "@/modules/bir-eis/bir-eis.module"
import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { S3Module } from "@/modules/s3/s3.module"
import { AccountingEngineModule } from "@/modules/v1/accounting-engine/accounting-engine.module"
import { PaymentsModule } from "@/modules/v1/payments/payments.module"
import { UsersModule } from "@/modules/v1/users/users.module"

import { InvoiceAuditExportController } from "./invoice-audit-export.controller"
import { InvoiceAuditExportService } from "./invoice-audit-export.service"
import { InvoicePdfController } from "./invoice-pdf.controller"
import { QlegalServiceInvoicesService } from "./qlegal-service-invoices.service"
import { SalesInvoiceOfficialReceiptController } from "./sales-invoice-official-receipt.controller"
import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

@Module({
	imports: [
		BirEisModule,
		DocumentArchiveModule,
		QlegalAccessModule,
		AccountingEngineModule,
		PaymentsModule,
		S3Module,
		UsersModule,
	],
	controllers: [
		SalesInvoiceOfficialReceiptController,
		InvoicePdfController,
		InvoiceAuditExportController,
	],
	providers: [
		SalesInvoiceOfficialReceiptService,
		QlegalServiceInvoicesService,
		InvoiceAuditExportService,
	],
	exports: [SalesInvoiceOfficialReceiptService],
})
export class SalesInvoiceOfficialReceiptModule {}
