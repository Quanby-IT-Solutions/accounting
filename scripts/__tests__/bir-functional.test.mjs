import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, relative, resolve } from "node:path"
import test from "node:test"
import vm from "node:vm"

const root = resolve(import.meta.dirname, "../..")
const nodeRequire = createRequire(import.meta.url)
const ts = nodeRequire("typescript")

function load(file) {
	const filename = resolve(root, file)
	const module = { exports: {} }
	vm.runInNewContext(
		ts.transpileModule(readFileSync(filename, "utf8"), {
			compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
		}).outputText,
		{
			module,
			exports: module.exports,
			process,
			Buffer,
			require(name) {
				if (name.startsWith(".")) {
					const target = resolve(dirname(filename), name)
					const source = target.endsWith(".js") ? `${target.slice(0, -3)}.ts` : target
					return load(relative(root, source))
				}
				return nodeRequire(name)
			},
		}
	)
	return module.exports
}

const receipt = load("packages/contracts/src/receipt-template.ts")
const bir = load("packages/contracts/src/bir-functional.ts")
const buyerToken = load("packages/contracts/src/buyer-access-token.ts")

test("a blank seller branch prints as TIN-00000 and is not written back", () => {
	assert.equal(bir.normalizeSellerBranchCode(""), "00000")
	assert.equal(bir.normalizeSellerBranchCode("   "), "00000")
	assert.equal(bir.normalizeSellerBranchCode(null), "00000")
	assert.equal(bir.sellerTinWithBranch("123-456-789", ""), "123-456-789-00000")
	assert.equal(bir.sellerTinWithBranch("123-456-789-00000", ""), "123-456-789-00000")
	assert.equal(bir.normalizeSellerBranchCode("00012"), "00012")
	assert.equal(bir.normalizeSellerBranchCode("12"), null)
	const html = receipt.buildReceiptDocumentMarkup(
		{
			...baseReceipt(),
			sellerTin: "123-456-789",
			sellerBranchCode: "",
		},
		receipt.DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /123-456-789-00000/)
})

// Owner, 2026-12-17: the footer prints the loose-leaf permit, its date issued
// and the approved series only.
test("the e-invoice permit and the loose-leaf valid until are never printed", () => {
	const plain = receipt.buildReceiptDocumentMarkup(baseReceipt(), receipt.DEFAULT_RECEIPT_TEMPLATE)
	assert.doesNotMatch(plain, /PERMIT TO ISSUE E-INVOICE/)
	assert.doesNotMatch(plain, /VALID UNTIL: 12\/31\/2027/)
	const html = receipt.buildReceiptDocumentMarkup(
		{
			...baseReceipt(),
			eInvoicePermitNo: "EI-100",
			eInvoicePermitIssuedAt: "2026-01-02",
			eInvoicePermitValidUntil: "2027-12-31",
			atpValidUntil: "2027-06-30",
			looseLeafPermitValidUntil: "2027-03-01",
		},
		receipt.DEFAULT_RECEIPT_TEMPLATE
	)
	assert.doesNotMatch(html, /PERMIT TO ISSUE E-INVOICE|EI-100/)
	assert.doesNotMatch(html, /VALID UNTIL: 12\/31\/2027/)
	assert.match(html, /VALID UNTIL: 06\/30\/2027/)
	assert.doesNotMatch(html, /VALID UNTIL: 03\/01\/2027/)
})

test("group statutory discount uses the beneficiary share, not the whole bill", () => {
	const shared = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1120,
		vatRate: 0.12,
		headCount: 4,
		beneficiaries: [
			{ name: "Ana Cruz", idNo: "SC-1", classification: "senior_citizen", signature: "Ana" },
			{ name: "Ben Cruz", idNo: "PWD-2", tin: "111-222-333-000", classification: "pwd" },
		],
	})
	assert.equal("error" in shared, false)
	assert.equal(shared.allocation.allocations.length, 2)
	const [first, second] = shared.allocation.allocations
	assert.equal(first.shareInclusive, "280.00")
	assert.equal(first.vatExemptAmount, "250.00")
	assert.equal(first.discount, "50.00")
	assert.equal(second.classification, "pwd")
	assert.notEqual(shared.allocation.totalDiscount, "200.00")
	const exclusive = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1120,
		vatRate: 0.12,
		headCount: 4,
		beneficiaries: [
			{
				name: "Ana Cruz",
				idNo: "SC-1",
				classification: "senior_citizen",
				exclusiveShare: 224,
			},
		],
	})
	assert.equal(exclusive.allocation.allocations[0].shareInclusive, "224.00")
	assert.equal(exclusive.allocation.allocations[0].discount, "40.00")
	const mixed = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1120,
		vatRate: 0.12,
		headCount: 2,
		beneficiaries: [
			{ name: "Ana", idNo: "SC-1", classification: "senior_citizen", exclusiveShare: 100 },
			{ name: "Ben", idNo: "PWD-2", classification: "pwd" },
		],
	})
	assert.match(mixed.error, /exclusive shares/)
})

test("a shared P1,120 bill for 4 persons and 1 SC removes VAT then takes 20 percent", () => {
	const shared = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1120,
		vatRate: 0.12,
		headCount: 4,
		mode: "per_person",
		beneficiaries: [{ name: "Ana Cruz", idNo: "SC-1", classification: "senior_citizen" }],
	})
	const line = shared.allocation.allocations[0]
	assert.equal(line.shareInclusive, "280.00")
	assert.equal(line.vatExclusive, "250.00")
	assert.equal(line.vatExemption, "30.00")
	assert.equal(line.discount, "50.00")
	assert.equal(line.amountDue, "200.00")
	assert.equal(
		shared.allocation.remarks,
		"Group bill: 4 persons, 1 SC; discount allocated by number of persons (RMC 38-2012)"
	)
	const figures = bir.groupInvoiceFigures(shared.allocation, 1120)
	assert.equal(figures.vatableSales, "750.00")
	assert.equal(figures.outputVat, "90.00")
	assert.equal(figures.vatExemptSales, "250.00")
	assert.equal(figures.statutoryDiscount, "50.00")
	assert.equal(figures.lessVat, "120.00")
	assert.equal(figures.totalDue, "1040.00")
	const html = receipt.buildReceiptDocumentMarkup(
		{
			...baseReceipt(),
			grossAmount: 1120,
			totalSalesVatInclusive: 1120,
			lessVat: 120,
			amountNetOfVat: 1000,
			discountBase: 50,
			statutoryDiscountAmount: 50,
			outputVat: 90,
			vatableSales: 750,
			vatExemptSales: 250,
			totalAmountDue: 1040,
			netAmount: 1040,
			calculationComplete: true,
			taxTreatment: "mixed",
			groupDiscountAllocation: shared.allocation,
		},
		receipt.DEFAULT_RECEIPT_TEMPLATE
	)
	assert.match(html, /Group bill: 4 persons, 1 SC/)
	assert.match(
		html,
		/Less: Discount \(20%\)<br \/><small>\[SC\/PWD\/NAAC\/MOV\/SP\]<\/small><\/th><td>50\.00<\/td>/
	)
	assert.match(html, /TOTAL AMOUNT DUE<\/th><td>1,040\.00<\/td>/)
})

test("a P100 senior-citizen sale is 89.29 less 17.86, due 71.43", () => {
	const sale = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 100,
		vatRate: 0.12,
		headCount: 1,
		mode: "separate_invoice",
		beneficiaries: [{ name: "Ana Cruz", idNo: "SC-1", classification: "senior_citizen" }],
	})
	const line = sale.allocation.allocations[0]
	assert.equal(line.vatExclusive, "89.29")
	assert.equal(line.vatExemption, "10.71")
	assert.equal(line.discount, "17.86")
	assert.equal(line.amountDue, "71.43")
	const figures = bir.groupInvoiceFigures(sale.allocation, 100)
	assert.equal(figures.outputVat, "0.00")
	assert.equal(figures.totalDue, "71.43")
	assert.match(sale.allocation.remarks, /separate invoice per beneficiary/)
})

function foodLines(first = "pork") {
	const lines = [
		["Pork Sinigang (Family Size)", "420.00", "375.00", "45.00"],
		["Beef Kare-Kare", "520.00", "464.29", "55.71"],
		["Chicken Adobo with Rice", "370.00", "330.36", "39.64"],
		["Garlic Fried Rice", "180.00", "160.71", "19.29"],
		["Iced Tea (Bottomless)", "300.00", "267.86", "32.14"],
	]
	if (first === "kare-kare") {
		const [pork, beef] = lines
		lines[0] = beef
		lines[1] = pork
	}
	return lines.map(([description, gross, revenue, vat], index) => ({
		lineNo: index + 1,
		description,
		grossAmount: gross,
		discountAmount: "0.00",
		netAmount: gross,
		revenueAmount: revenue,
		vatAmount: vat,
		outputVatAmount: vat,
		vatInclusive: true,
		taxType: "vatable",
	}))
}

function foodAllocation(beneficiaries) {
	return bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1790,
		vatRate: 0.12,
		headCount: 4,
		mode: "per_person",
		beneficiaries,
	})
}

test("a shared 1,790 food bill posts the RMC 38-2012 result without using line 1", () => {
	const diners = {
		both: [
			{ name: "Test Senior", idNo: "TEST-SC-101", classification: "senior_citizen" },
			{ name: "Test PWD", idNo: "TEST-PWD-101", classification: "pwd" },
		],
		senior: [{ name: "Test Senior", idNo: "TEST-SC-101", classification: "senior_citizen" }],
	}
	const expected = {
		both: {
			vatableSales: "799.11",
			outputVat: "95.89",
			vatExemptSales: "799.10",
			statutoryDiscount: "159.82",
			totalDue: "1534.28",
			vatExemption: "95.90",
		},
		senior: {
			vatableSales: "1198.66",
			outputVat: "143.84",
			vatExemptSales: "399.55",
			statutoryDiscount: "79.91",
			totalDue: "1662.14",
			vatExemption: "47.95",
		},
	}
	for (const [name, beneficiaries] of Object.entries(diners)) {
		const shared = foodAllocation(beneficiaries)
		const figures = bir.groupInvoiceFigures(shared.allocation, 1790)
		const want = expected[name]
		assert.equal(figures.vatableSales, want.vatableSales)
		assert.equal(figures.outputVat, want.outputVat)
		assert.equal(figures.vatExemptSales, want.vatExemptSales)
		assert.equal(figures.statutoryDiscount, want.statutoryDiscount)
		assert.equal(figures.totalDue, want.totalDue)
		assert.equal(shared.allocation.totalVatExemption, want.vatExemption)
		const due = Math.round(Number(figures.totalDue) * 100)
		const discount = Math.round(Number(figures.statutoryDiscount) * 100)
		const sales =
			Math.round(Number(figures.vatableSales) * 100) +
			Math.round(Number(figures.vatExemptSales) * 100)
		const vat = Math.round(Number(figures.outputVat) * 100)
		assert.equal(due + discount, sales + vat)
		const lines = foodLines(name === "senior" ? "kare-kare" : "pork")
		const applied = bir.applyGroupDiscountToTotals({
			grossAmount: "1790.00",
			vatableAmount: "1598.22",
			vatExemptAmount: "0.00",
			zeroRatedAmount: "0.00",
			outputVatAmount: "191.78",
			netAmount: "1790.00",
			lines,
			allocation: shared.allocation,
			vatRate: 0.12,
		})
		assert.equal("error" in applied, false)
		assert.equal(applied.lines[0].netAmount, lines[0].netAmount)
		assert.equal(applied.lines[0].vatAmount, lines[0].vatAmount)
		assert.equal(applied.amounts.vatableAmount, want.vatableSales)
		assert.equal(applied.amounts.vatExemptAmount, want.vatExemptSales)
		assert.equal(applied.amounts.outputVatAmount, want.outputVat)
		assert.equal(applied.amounts.netAmount, want.totalDue)
		assert.equal(applied.amounts.statutoryDiscountAmount, want.statutoryDiscount)
		for (const line of applied.lines)
			assert.equal(
				Math.round(Number(line.grossAmount) * 100) - Math.round(Number(line.discountAmount) * 100),
				Math.round(Number(line.netAmount) * 100)
			)
		const squeezed = lines.map((line, index) =>
			index === 0
				? { ...line, netAmount: "1.00", outputVatAmount: "0.00", vatAmount: "0.00" }
				: line
		)
		const accepted = bir.acceptRecordedGroupInvoice({
			allocation: shared.allocation,
			grossAmount: "1790.00",
			discountAmount: "0.00",
			vatableAmount: want.vatableSales,
			vatExemptAmount: want.vatExemptSales,
			zeroRatedAmount: "0.00",
			outputVatAmount: want.outputVat,
			netAmount: want.totalDue,
			statutoryDiscount: want.statutoryDiscount,
			lines: squeezed,
		})
		assert.equal(accepted.lines[0].netAmount, lines[0].grossAmount)
		assert.equal(accepted.netAmount, want.totalDue)
		const html = receipt.buildReceiptDocumentMarkup(
			{
				...baseReceipt(),
				sellerVatRegistrationType: "vat",
				taxTreatment: "mixed",
				calculationComplete: true,
				grossAmount: 1790,
				totalSalesVatInclusive: 1790,
				vatableSales: Number(want.vatableSales),
				vatExemptSales: Number(want.vatExemptSales),
				outputVat: Number(want.outputVat),
				netAmount: Number(want.totalDue),
				totalAmountDue: Number(want.totalDue),
				statutoryDiscountAmount: Number(want.statutoryDiscount),
				groupDiscountAllocation: shared.allocation,
				lineItems: lines.map(line => ({
					description: line.description,
					quantity: 1,
					unitPrice: Number(line.grossAmount),
					amount: Number(line.grossAmount),
					taxType: "vatable",
				})),
			},
			{
				...receipt.DEFAULT_RECEIPT_TEMPLATE,
				sellerVatRegistrationType: "vat",
				showVatBreakdown: true,
			}
		)
		const shown = value =>
			Number(value)
				.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
				.replaceAll(".", "\\.")
		assert.match(html, /RMC 38-2012/)
		assert.match(html, new RegExp(`VATable Sales</th><td>${shown(want.vatableSales)}</td>`))
		assert.match(html, new RegExp(`VAT Amount</th><td>${shown(want.outputVat)}</td>`))
		assert.match(html, new RegExp(`VAT Exempt Sales</th><td>${shown(want.vatExemptSales)}</td>`))
		assert.match(html, /Less: VAT<\/th><td>191\.79<\/td>/)
		assert.match(html, /Amount : Net of VAT<\/th><td>1,598\.21<\/td>/)
		assert.match(html, new RegExp(`Less: Discount \\(20%\\).*${shown(want.statutoryDiscount)}`))
		assert.match(html, new RegExp(`VAT exemption: ${shown(want.vatExemption)}`))
		assert.match(html, new RegExp(`TOTAL AMOUNT DUE</th><td>${shown(want.totalDue)}</td>`))
	}
})

test("NAAC keeps VAT and Solo Parent takes 10 percent of the VAT-exclusive share", () => {
	const naac = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 1120,
		vatRate: 0.12,
		headCount: 4,
		mode: "per_person",
		beneficiaries: [
			{ name: "Coach Reyes", idNo: "NAAC-1", classification: "national_athlete_coach" },
		],
	})
	assert.equal(naac.allocation.allocations[0].discount, "50.00")
	assert.equal(naac.allocation.allocations[0].vatExemption, "0.00")
	assert.equal(naac.allocation.allocations[0].amountDue, "230.00")
	assert.equal(bir.groupInvoiceFigures(naac.allocation, 1120).totalDue, "1070.00")
	const solo = bir.allocateGroupStatutoryDiscount({
		grossVatInclusive: 100,
		vatRate: 0.12,
		headCount: 1,
		mode: "separate_invoice",
		beneficiaries: [{ name: "Liza Santos", idNo: "SP-1", classification: "solo_parent" }],
	})
	assert.equal(solo.allocation.allocations[0].vatExclusive, "89.29")
	assert.equal(solo.allocation.allocations[0].discount, "8.93")
	assert.equal(solo.allocation.allocations[0].amountDue, "80.36")
	assert.match(solo.allocation.remarks, /1 Solo Parent/)
})

test("offline blocks refuse gaps and duplicates and still recognize legacy OFF- refs", () => {
	const block = { startNo: 10, endNo: 12, nextNo: 10 }
	assert.equal(bir.claimReservedOfficialNumber(block, 10).number, 10)
	assert.match(bir.claimReservedOfficialNumber(block, 11).error, /next unused/)
	assert.match(bir.claimReservedOfficialNumber(block, 9).error, /not in the device/)
	assert.equal(
		bir.isLegacyOfflineReference("OFF-20261128-153045123-B8D1B910CCF741CD926F52A376388E11"),
		true
	)
	assert.equal(bir.isLegacyOfflineReference("000010"), false)
	const device = {
		id: 1,
		deviceId: "device-1",
		branchCode: "00000",
		documentType: "sales_invoice",
		startNo: 10,
		endNo: 12,
		nextNo: 10,
	}
	assert.equal(bir.officialNumbersRemaining(device), 3)
	assert.equal(bir.officialNumberNotice(6).low, false)
	assert.equal(bir.officialNumberNotice(3).low, true)
	assert.equal(bir.officialNumberNotice(5).low, true)
	assert.equal(bir.officialNumberNotice(0).exhausted, true)
	const first = bir.issueNextOfficialNumber(device)
	assert.equal(first.number, 10)
	assert.equal(first.block.nextNo, 11)
	const second = bir.issueNextOfficialNumber(first.block)
	const third = bir.issueNextOfficialNumber(second.block)
	const blocked = bir.issueNextOfficialNumber(third.block)
	assert.equal(third.number, 12)
	assert.match(blocked.error, /fully used/)
	assert.equal(bir.officialNumbersRemaining(third.block), 0)
})

test("manual downtime invoices require a serial, reason, and period", () => {
	assert.equal(bir.manualDowntimeInvoice({}), null)
	const saved = bir.manualDowntimeInvoice({
		manualSerial: "LL-100",
		downtimeReason: "Power outage",
		downtimeFrom: "2026-11-01",
		downtimeTo: "2026-11-01",
	})
	assert.equal(saved.serial, "LL-100")
	assert.match(
		bir.manualDowntimeInvoice({
			manualSerial: "LL-100",
			downtimeReason: "x",
			downtimeFrom: "2026-11-02",
			downtimeTo: "2026-11-01",
		}).error,
		/downtime/
	)
})

test("buyer links are hashed and expire", () => {
	const token = buyerToken.newBuyerAccessToken()
	const hash = buyerToken.hashBuyerAccessToken(token)
	assert.notEqual(hash, token)
	assert.match(hash, /^[a-f0-9]{64}$/)
	assert.equal(bir.buyerAccessExpired(new Date(Date.now() - 1000)), true)
	assert.equal(bir.buyerAccessExpired(new Date(Date.now() + 60_000)), false)
	assert.match(bir.buyerEmailError("not-an-email"), /valid buyer email/)
})

function baseReceipt() {
	return {
		documentNo: "000001",
		companyId: "company",
		sellerRegisteredName: "Demo Taxpayer",
		sellerTin: "123-456-789-00000",
		sellerAddress: "Pasig",
		branchId: "1",
		terminalId: "1",
		customerName: "Buyer",
		transactionDate: "2026-11-30",
		salesType: "cash",
		lineItems: [{ description: "Meal", quantity: 1, unitPrice: 100, amount: 100 }],
		grossAmount: 100,
		netAmount: 100,
		totalAmountDue: 100,
		atpNo: "ATP-1",
		atpIssuedAt: "2026-01-01",
		looseLeafPermitNo: "LL-1",
		looseLeafPermitIssuedAt: "2026-01-01",
		approvedInclusiveSeries: "000001 to 000100",
	}
}
