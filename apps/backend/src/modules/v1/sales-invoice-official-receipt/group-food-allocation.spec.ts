import { SHARED_BILL_FOOD_REQUIRED } from "@repo/contracts/bir-functional"

import { SalesInvoiceOfficialReceiptService } from "./sales-invoice-official-receipt.service"

function line(productServiceId: number, gross: string) {
	return {
		lineNo: productServiceId,
		productServiceId,
		grossAmount: gross,
		discountAmount: "0.00",
		vatAmount: "12.00",
		vatInclusive: true,
		netAmount: gross,
		revenueAmount: gross,
		outputVatAmount: "12.00",
		taxType: "vatable" as const,
	}
}

describe("shared-bill food lines", () => {
	it("rejects a group allocation when the invoice has no food line", async () => {
		const service = Object.create(SalesInvoiceOfficialReceiptService.prototype) as {
			applyGroupAllocation: (...args: unknown[]) => Promise<unknown>
		}
		const tx = {
			execute: jest
				.fn()
				.mockResolvedValueOnce({ rows: [{ ok: 1 }] })
				.mockResolvedValueOnce({ rows: [] }),
		}
		await expect(
			service.applyGroupAllocation(
				tx,
				{
					companyId: "company-a",
					groupHeadCount: 2,
					groupDiscountMode: "per_person",
					groupBeneficiaries: [
						{ name: "Ana Cruz", idNo: "SC-1", classification: "senior_citizen" },
					],
				},
				{ lines: [line(8, "500.00")] },
				false
			)
		).rejects.toThrow(SHARED_BILL_FOOD_REQUIRED)
	})
})
