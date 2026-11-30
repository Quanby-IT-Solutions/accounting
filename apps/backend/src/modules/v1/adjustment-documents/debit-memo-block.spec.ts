import { BadRequestException } from "@nestjs/common"

import { DEBIT_MEMO_INCREASE_MESSAGE } from "@repo/contracts/bir-functional"

import { createPostedAdjustmentDocument } from "./adjustment-document.factory"

describe("debit memo increases", () => {
	it("tells the user to issue a new sales invoice instead", async () => {
		await expect(
			createPostedAdjustmentDocument({} as never, { documentType: "debit_memo" } as never)
		).rejects.toBeInstanceOf(BadRequestException)
		await expect(
			createPostedAdjustmentDocument({} as never, { documentType: "debit_memo" } as never)
		).rejects.toThrow(DEBIT_MEMO_INCREASE_MESSAGE)
	})
})
