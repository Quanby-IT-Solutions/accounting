import { eq } from "drizzle-orm"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"
import { createDBClient } from "@repo/db/client"
import { companies } from "@repo/db/schema"

import { getWorkspaceActor } from "@/common/security/workspace-context"

import { renderCreditMemoPdf } from "./adjustment-document-pdf"

const exampleSeller = {
	registeredName: "Example Trading Company",
	tin: "000-000-000-00000",
	address: "100 Example Avenue, Quezon City, Philippines",
}

/** The signed-in workspace's own letterhead, so the preview shows the document it will issue. */
async function workspaceSeller(companyId: string) {
	const [company] = await createDBClient()
		.select({
			registeredName: companies.legalName,
			tradeName: companies.tradeName,
			tin: companies.tin,
			address: companies.businessAddress,
		})
		.from(companies)
		.where(eq(companies.id, companyId))
		.limit(1)
	return company?.registeredName ? company : exampleSeller
}

export async function renderCreditMemoTemplatePreview(actorId?: string) {
	const companyId = getWorkspaceActor(actorId)?.companyId
	return renderCreditMemoPdf({
		companyId,
		documentNo: "TEMPLATE-CM-000001",
		documentType: "sales_return",
		originalDocumentNo: "TEMPLATE-SI-000042",
		issuedAt: "2026-12-07T02:30:00Z",
		originalSnapshot: {
			seller: companyId ? await workspaceSeller(companyId) : exampleSeller,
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
