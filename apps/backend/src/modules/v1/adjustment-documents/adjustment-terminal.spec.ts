import { chooseAdjustmentTerminal, storedAdjustmentTerminal } from "./adjustment-terminal"

const headOffice = { id: 1, code: "HO-POS-01", machineIdentificationNo: "MIN-HO-0001" }
const branchTerminal = { id: 4, code: "CEB-POS-01", machineIdentificationNo: "MIN-CEB-0001" }

describe("adjustment document terminal", () => {
	it("keeps the original invoice terminal ahead of the issuing terminal", () => {
		expect(
			chooseAdjustmentTerminal({
				invoiceTerminal: headOffice,
				branchTerminals: [branchTerminal],
				companyTerminals: [branchTerminal],
			})
		).toEqual(headOffice)
	})

	it("uses the branch terminal when the invoice has none, then the company terminal", () => {
		expect(
			chooseAdjustmentTerminal({
				invoiceTerminal: null,
				branchTerminals: [branchTerminal],
				companyTerminals: [headOffice],
			})
		).toEqual(branchTerminal)
		expect(
			chooseAdjustmentTerminal({
				invoiceTerminal: null,
				branchTerminals: [],
				companyTerminals: [headOffice, branchTerminal],
			})
		).toEqual(headOffice)
	})

	it("treats a blank stored terminal as missing and keeps a printed one", () => {
		expect(storedAdjustmentTerminal({ terminal: { code: null, machineIdentificationNo: null } })).toBeNull()
		expect(storedAdjustmentTerminal({ terminal: { code: "HO-POS-01", machineIdentificationNo: "" } })).toBeNull()
		expect(
			storedAdjustmentTerminal({
				terminal: { code: " HO-POS-01 ", machineIdentificationNo: " MIN-HO-0001 " },
			})
		).toEqual({ code: "HO-POS-01", machineIdentificationNo: "MIN-HO-0001" })
	})
})
