import { Module } from "@nestjs/common"

import { DocumentArchiveModule } from "@/modules/document-archive/document-archive.module"
import { SalesInvoiceOfficialReceiptModule } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.module"

import { LooseleafBooksController } from "./looseleaf-books.controller"
import { LooseleafBooksService } from "./looseleaf-books.service"
import { SalesBookInvoiceController } from "./sales-book-invoice.controller"

@Module({
	imports: [DocumentArchiveModule, SalesInvoiceOfficialReceiptModule],
	controllers: [LooseleafBooksController, SalesBookInvoiceController],
	providers: [LooseleafBooksService],
	exports: [LooseleafBooksService],
})
export class LooseleafBooksModule {}
