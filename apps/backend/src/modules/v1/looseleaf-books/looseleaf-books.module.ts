import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { S3Module } from "@/modules/s3/s3.module"
import { StorageAccessService } from "@/modules/upload/storage-access.service"
import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { CashDisbursementProofController } from "./cash-disbursement-proof.controller"
import { LooseleafBooksController } from "./looseleaf-books.controller"
import { LooseleafBooksService } from "./looseleaf-books.service"
import { PurchasesBookInvoiceController } from "./purchases-book-invoice.controller"
import { SalesBookInvoiceController } from "./sales-book-invoice.controller"

@Module({
	imports: [DocumentArchiveModule, SalesInvoiceOfficialReceiptModule, S3Module],
	controllers: [
		LooseleafBooksController,
		SalesBookInvoiceController,
		PurchasesBookInvoiceController,
		CashDisbursementProofController,
	],
	providers: [LooseleafBooksService, StorageAccessService],
	exports: [LooseleafBooksService],
})
export class LooseleafBooksModule {}
