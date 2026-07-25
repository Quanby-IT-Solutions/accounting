import { expect, test } from "@playwright/test"

import { createBir1702QSeedRecords } from "../../../packages/db/src/seed-data/bir-1702q"

test("builds two complete BIR 1702Q records for generic BIR persistence", () => {
	const records = createBir1702QSeedRecords({
		companyId: "company-test",
		branchId: 1,
		userId: "user-test",
		now: new Date("2026-07-25T00:00:00+08:00"),
	})

	expect(records).toHaveLength(2)
	expect(records.map(record => record.formNumber)).toEqual([
		"BIR-1702Q-2027-0001",
		"BIR-1702Q-2026-0002",
	])
	for (const record of records) {
		expect(record.formType).toBe("1702Q")
		expect(record.formVersion).toBe("January 2018 ENCS")
		expect(record.templatePath).toBe("/bir-forms/1702Q-2018ENCS-final2.pdf")
		expect(record.formData.registeredName).toBe("QUANBY TECHNOLOGIES INC.")
		expect(record.formData.taxpayerTin).toBe("12345678900000")
		expect(record.formData.paymentRows).toHaveLength(4)
		expect(record.formData.schedule1Special.sales).not.toBe("")
		expect(record.formData.schedule2Regular.sales).not.toBe("")
		expect(record.formData.schedule4Credits.otherCreditADescription).toBe("INDUSTRY CREDIT")
	}
})
