import assert from "node:assert/strict"
import test from "node:test"

import { ppeDepreciationSchedule, propertyEquipmentSchema } from "../dist/property-equipment.js"

const asset = {
	id: "26030000-0000-4000-8000-000000000020",
	assetNo: "LRA-IT-001",
	name: "Scanner",
	acquiredOn: "2027-12-04",
	acquisitionReference: "AR-01",
	cost: "100.00",
	residual: "1.00",
	lifeMonths: 7,
	location: "Records Division",
	custodian: "Ana Demo Reyes",
	assetAccount: "1500",
	accumulatedAccount: "1590",
	expenseAccount: "5050",
	events: [],
}

test("straight-line depreciation reaches the exact residual without a month-end rounding drift", () => {
	const schedule = ppeDepreciationSchedule(asset)
	assert.equal(schedule[0].date, "2028-01-31")
	assert.equal(schedule[1].date, "2028-02-29")
	assert.equal(schedule.at(-1).accumulated, "99.00")
	assert.equal(schedule.at(-1).bookValue, "1.00")
	assert.deepEqual(
		schedule.map(row => row.amount),
		["14.14", "14.15", "14.14", "14.14", "14.14", "14.15", "14.14"]
	)
})

test("the ledger preserves posted entries and omits months after disposal", () => {
	const workspace = propertyEquipmentSchema.parse({
		assets: [
			{
				...asset,
				events: [
					{
						kind: "depreciation",
						operationId: "26030000-0000-4000-8000-000000000021",
						date: "2028-01-31",
						period: "2028-01",
						reference: "DEP-01",
						amount: "14.14",
						journalEntryId: 60,
					},
					{
						kind: "disposal",
						operationId: "26030000-0000-4000-8000-000000000022",
						date: "2028-02-15",
						reference: "DISP-01",
						method: "Donation",
						proceeds: "0.00",
						bookValue: "85.86",
						journalEntryId: 61,
					},
				],
			},
		],
	})
	const schedule = ppeDepreciationSchedule(workspace.assets[0])
	assert.equal(schedule.length, 1)
	assert.equal(schedule[0].posted.journalEntryId, 60)
})
