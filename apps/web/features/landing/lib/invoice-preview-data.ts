import {
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"

/** Demonstration values for the real system editor; never a company's saved data. */
export const landingInvoiceTemplate: ReceiptTemplateSettings = {
	...DEFAULT_RECEIPT_TEMPLATE,
	invoiceNumberDigits: 7,
	brandName: "Quanby Computerized Accounting System",
	brandSubtitle: "powered by Quanby Solutions Inc",
	logoUrl: "/QAS.jpeg",
	logoAlt: "Quanby Computerized Accounting System",
	sellerRegisteredName: "Sample company",
	sellerAddress: "Philippines · Sample business details",
	documentTitle: "Sales Invoice",
	footerHtml: "DEMONSTRATION ONLY · Not an issued tax document.",
}

export const landingInvoiceReceipt: ReceiptPreviewData = {
	documentNo: "5000001",
	documentLabel: "SALES INVOICE",
	isDraft: true,
	companyId: "",
	branchId: "",
	terminalId: "",
	sellerRegisteredName: landingInvoiceTemplate.sellerRegisteredName,
	sellerTradeName: landingInvoiceTemplate.brandName,
	sellerAddress: landingInvoiceTemplate.sellerAddress,
	sellerSoftwareVersion: "Quanby Computerized Accounting System v1.0.0",
	customerName: "Sample customer",
	customerAddress: "Philippines · Sample customer details",
	transactionDate: "2026-10-26",
	salesType: "credit",
	description: "Product / Service Line",
	quantity: 1,
	unitPrice: 1600,
	grossAmount: 1600,
	discountAmount: 0,
	vatableSales: 1428.57,
	outputVat: 171.43,
	netAmount: 1600,
}
