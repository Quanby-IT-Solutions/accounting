type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

function createBir2551QSeedForm(year: string, amendedReturn: "yes" | "no") {
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: year,
		quarter: "first",
		amendedReturn,
		numberOfSheets: "02",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "PERCENTAGE-TAX@QUANBY.COM",
		taxRelief: "yes",
		taxReliefDetails: "CREATE LAW - SMALL BUSINESS TAX RELIEF",
		incomeTaxRate: "graduated",
		creditablePercentageTaxWithheld: "15000.00",
		taxPaidPreviously: "5000.00",
		otherTaxCreditDescription: "QUARTERLY PERCENTAGE TAX CREDIT",
		otherTaxCreditAmount: "2500.00",
		surcharge: "1000.00",
		interest: "500.00",
		compromise: "250.00",
		overpaymentOption: "taxCreditCertificate",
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
		taxAgentAccreditationNo: `BIR-AN-${year}-2551Q`,
		accreditationDateIssued: "2025-01-15",
		accreditationDateExpiry: "2028-01-15",
		paymentRows: [
			{
				particulars: "CASH/BANK DEBIT MEMO",
				draweeBank: "BDO",
				number: `BDA-2551Q-${year}-001`,
				date: `${year}-04-25`,
				amount: "25000.00",
			},
			{
				particulars: "CHECK",
				draweeBank: "BPI",
				number: `CHK-2551Q-${year}-002`,
				date: `${year}-04-25`,
				amount: "20000.00",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "LANDBANK",
				number: `TDM-2551Q-${year}-003`,
				date: `${year}-04-25`,
				amount: "15000.00",
			},
			{
				particulars: "ONLINE BANK TRANSFER",
				draweeBank: "UNIONBANK",
				number: `EFT-2551Q-${year}-004`,
				date: `${year}-04-25`,
				amount: "10000.00",
			},
		],
		machineValidationDetails: `REVENUE OFFICIAL RECEIPT ROR-2551Q-${year}-001`,
		receivingOfficeDetails: `RDO 045 RECEIVED 04/25/${year}`,
		scheduleRows: [
			{ atc: "PT 010", taxableAmount: "500000.00", taxRate: "3", taxDue: "15000.00" },
			{ atc: "PT 040", taxableAmount: "300000.00", taxRate: "3", taxDue: "9000.00" },
			{ atc: "PT 060", taxableAmount: "200000.00", taxRate: "2", taxDue: "4000.00" },
			{ atc: "PT 090", taxableAmount: "100000.00", taxRate: "10", taxDue: "10000.00" },
			{ atc: "PT 140", taxableAmount: "50000.00", taxRate: "18", taxDue: "9000.00" },
			{ atc: "PT 160", taxableAmount: "25000.00", taxRate: "10", taxDue: "2500.00" },
		],
	}
}

export function createBir2551QSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "2551Q",
		formVersion: "January 2018 ENCS",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		templatePath: "/bir-forms/2551Q-Jan-2018-ENCS-final-rev-3.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-2551Q-2027-Q1-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-03-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir2551QSeedForm("2027", "no"),
		},
		{
			...base,
			formNumber: "BIR-2551Q-2026-Q1-0002",
			filingYear: 2026,
			periodStart: new Date("2026-01-01T00:00:00+08:00"),
			periodEnd: new Date("2026-03-31T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir2551QSeedForm("2026", "yes"),
			outputPath: "/exports/bir/2026/bir-form-2551q-12345678900000.pdf",
		},
	]
}
