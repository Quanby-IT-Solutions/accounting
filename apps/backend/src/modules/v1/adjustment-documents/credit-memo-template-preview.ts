import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import { renderCreditMemoPdf } from "./adjustment-document-pdf"

export function renderCreditMemoTemplatePreview() {
	return renderCreditMemoPdf({
		documentNo: "TEMPLATE-CM-000001",
		documentType: "sales_return",
		originalDocumentNo: "TEMPLATE-SI-000042",
		issuedAt: "2026-12-07T02:30:00Z",
		originalSnapshot: {
			seller: {
				registeredName: "Example Trading Company",
				tin: "000-000-000-00000",
				address: "100 Example Avenue, Quezon City, Philippines",
			},
			customer: {
				name: "Example Retail Company",
				tin: "000-000-000-00000",
				address: "20 Example Street, Manila, Philippines",
			},
			transactionDate: "2026-12-04",
		},
		adjustmentSnapshot: {
			softwareIdentity: PRODUCT_IDENTITY,
			memoKind: "quantity_return",
			reason: "One item returned from the referenced invoice.",
			adjustmentAmount: "560.00",
			vatReversal: "60.00",
			resultingBalance: "560.00",
			taxBreakdown: { vatable: "500.00", vat: "60.00", exempt: "0.00", zeroRated: "0.00" },
			creditedLines: [
				{
					lineNo: 1,
					description: "Desktop power adapter, 65 W",
					quantity: "1",
					unit: "pc",
					unitPrice: "560.00",
					outputVatAmount: "60.00",
					netAmount: "560.00",
				},
			],
		},
	})
}
