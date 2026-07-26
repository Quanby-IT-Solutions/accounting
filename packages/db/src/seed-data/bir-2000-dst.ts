type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

function createBir2000DstSeedForm(year: string, amendedReturn: "yes" | "no") {
	return {
		monthOf: `${year}-01-31`,
		amendedReturn,
		numberOfSheets: "02",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		otherPartyType: "creditor",
		otherPartyName: "QUANBY SOFTWARE CLIENT INC.",
		otherPartyTin: "98765432100000",
		affixtureMode: "edst",
		balanceCarriedOver: "15000.00",
		surcharge: "2500.00",
		interest: "1250.00",
		compromise: "1000.00",
		individualSignatory: {
			name: "JUAN DELA CRUZ",
			title: "AUTHORIZED REPRESENTATIVE",
			tin: "11122233300000",
		},
		nonIndividualSignatory: {
			name: "MARIA SANTOS",
			title: "PRESIDENT",
			tin: "44455566600000",
		},
		taxAgentAccreditationNo: `BIR-AN-${year}-001`,
		accreditationDateIssued: "2025-01-15",
		accreditationDateExpiry: "2028-01-15",
		paymentRows: [
			{
				particulars: "CASH/BANK DEBIT MEMO",
				draweeBank: "BDO",
				number: `BDM-2000-${year}-001`,
				date: `${year}-02-05`,
				amount: "25000.00",
			},
			{
				particulars: "CHECK",
				draweeBank: "BPI",
				number: `CHK-2000-${year}-002`,
				date: `${year}-02-05`,
				amount: "20000.00",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "LANDBANK",
				number: `TDM-2000-${year}-003`,
				date: `${year}-02-05`,
				amount: "15000.00",
			},
			{
				particulars: "ONLINE BANK TRANSFER",
				draweeBank: "UNIONBANK",
				number: `EFT-2000-${year}-004`,
				date: `${year}-02-05`,
				amount: "10000.00",
			},
		],
		machineValidationDetails: `REVENUE OFFICIAL RECEIPT ROR-2000-DST-${year}-001`,
		receivingOfficeDetails: `RDO 045 RECEIVED 02/05/${year}`,
		taxDueRows: [
			{ atc: "DS 102", taxBase: "5000000.00", taxRate: "0.75", taxDue: "37500.00" },
			{ atc: "DS 105", taxBase: "2500000.00", taxRate: "0.50", taxDue: "12500.00" },
			{ atc: "DS 120", taxBase: "10000000.00", taxRate: "0.20", taxDue: "20000.00" },
		],
		constructiveAffixtureRows: [
			{ date: `${year}-01-05`, reference: "DST-CONSTRUCTIVE-001", amount: "5000.00" },
			{ date: `${year}-01-15`, reference: "DST-CONSTRUCTIVE-002", amount: "7500.00" },
			{ date: `${year}-01-25`, reference: "DST-CONSTRUCTIVE-003", amount: "2500.00" },
		],
		dstPaymentRows: [
			{ date: `${year}-01-08`, reference: "DST-EFPS-001", amount: "10000.00" },
			{ date: `${year}-01-18`, reference: "DST-EFPS-002", amount: "5000.00" },
			{ date: `${year}-01-28`, reference: "DST-EFPS-003", amount: "5000.00" },
		],
		looseStampRows: [
			{
				rcoCode: "RCO-045",
				remittanceDate: `${year}-01-10`,
				authorizedAgentBank: "BDO",
				amountRemitted: "3000.00",
				inclusiveFrom: "0001001",
				inclusiveTo: "0001100",
			},
			{
				rcoCode: "RCO-045",
				remittanceDate: `${year}-01-20`,
				authorizedAgentBank: "BPI",
				amountRemitted: "4500.00",
				inclusiveFrom: "0001101",
				inclusiveTo: "0001200",
			},
			{
				rcoCode: "RCO-045",
				remittanceDate: `${year}-01-30`,
				authorizedAgentBank: "LANDBANK",
				amountRemitted: "2500.00",
				inclusiveFrom: "0001201",
				inclusiveTo: "0001300",
			},
		],
	}
}

export function createBir2000DstSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "2000-DST",
		formVersion: "January 2018 ENCS",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		templatePath: "/bir-forms/2000-DST-Jan-2018-final.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-2000-DST-2027-01-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-01-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir2000DstSeedForm("2027", "no"),
		},
		{
			...base,
			formNumber: "BIR-2000-DST-2026-01-0002",
			filingYear: 2026,
			periodStart: new Date("2026-01-01T00:00:00+08:00"),
			periodEnd: new Date("2026-01-31T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir2000DstSeedForm("2026", "yes"),
			outputPath: "/exports/bir/2026/bir-form-2000-dst-12345678900000.pdf",
		},
	]
}
