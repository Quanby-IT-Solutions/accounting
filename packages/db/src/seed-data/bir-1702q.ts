type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

type Quarter = "first" | "second" | "third"

function createBir1702QSeedForm(year: string, quarter: Quarter, amendedReturn: "yes" | "no") {
	const paymentDate =
		quarter === "first" ? `${year}-05-29` : quarter === "second" ? `${year}-08-29` : `${year}-11-29`
	return {
		periodType: "fiscal",
		yearEndedMonth: "09",
		yearEndedYear: year,
		quarter,
		amendedReturn,
		atc: "IC010 - DOMESTIC CORPORATION IN GENERAL",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		registeredName: "QUANBY TECHNOLOGIES INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		contactNumber: "09171234567",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		deductionMethod: "osd",
		availingTaxRelief: "yes",
		taxReliefBasis: "CREATE LAW INCENTIVE",
		unexpiredPriorYearMcit: "30000",
		surcharge: "10000",
		interest: "5000",
		compromise: "2500",
		numberOfAttachments: "08",
		president: {
			name: "AUTHORIZED PRESIDENT",
			title: "PRESIDENT",
			tin: "11122233300000",
		},
		treasurer: {
			name: "AUTHORIZED TREASURER",
			title: "TREASURER",
			tin: "44455566600000",
		},
		paymentRows: [
			{
				particulars: "CASH / BANK DEBIT MEMO",
				draweeBank: "QUANBY TEST BANK",
				number: "BDM-1702Q-001",
				date: paymentDate,
				amount: "100000",
			},
			{
				particulars: "CHECK",
				draweeBank: "QUANBY TEST BANK",
				number: "CHK-1702Q-002",
				date: paymentDate,
				amount: "50000",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "BIR TAX DEBIT",
				number: "TDM-1702Q-003",
				date: paymentDate,
				amount: "25000",
			},
			{
				particulars: "OTHER ELECTRONIC PAYMENT",
				draweeBank: "AUTHORIZED AGENT BANK",
				number: "OTH-1702Q-004",
				date: paymentDate,
				amount: "19500",
			},
		],
		machineValidationDetails: `REVENUE OFFICIAL RECEIPT ROR-1702Q-${year}-001`,
		receivingOfficeDetails: `MAKATI RDO RECEIVED ${paymentDate}`,
		schedule1Exempt: {
			sales: "200000",
			costOfSales: "50000",
			nonOperatingIncome: "10000",
			deductions: "40000",
			previousQuarterTaxableIncome: "50000",
			applicableRate: "0",
			shareOtherAgencies: "0",
		},
		schedule1Special: {
			sales: "600000",
			costOfSales: "100000",
			nonOperatingIncome: "50000",
			deductions: "150000",
			previousQuarterTaxableIncome: "200000",
			applicableRate: "5",
			shareOtherAgencies: "5000",
		},
		schedule2Regular: {
			sales: "3000000",
			costOfSales: "800000",
			nonOperatingIncome: "200000",
			itemizedDeductions: "700000",
			previousQuarterTaxableIncome: "500000",
			applicableRate: "30",
		},
		schedule3Mcit: {
			firstQuarterGrossIncome: "1200000",
			secondQuarterGrossIncome: "1500000",
			thirdQuarterGrossIncome: "2400000",
			rate: "2",
		},
		schedule4Credits: {
			priorYearExcessCredits: "50000",
			previousQuarterTaxPayments: "100000",
			previousQuarterMcitPayments: "20000",
			previousQuarterWithheld: "80000",
			currentQuarterWithheld: "120000",
			previouslyFiledPayment: "10000",
			otherCreditADescription: "INDUSTRY CREDIT",
			otherCreditAAmount: "15000",
			otherCreditBDescription: "FOREIGN TAX CREDIT",
			otherCreditBAmount: "5000",
		},
	}
}

export function createBir1702QSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "1702Q" as const,
		formVersion: "January 2018 ENCS",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		templatePath: "/bir-forms/1702Q-2018ENCS-final2.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-1702Q-2027-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-03-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir1702QSeedForm("2027", "first", "no"),
		},
		{
			...base,
			formNumber: "BIR-1702Q-2026-0002",
			filingYear: 2026,
			periodStart: new Date("2026-04-01T00:00:00+08:00"),
			periodEnd: new Date("2026-06-30T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir1702QSeedForm("2026", "second", "yes"),
			outputPath: "/exports/bir/2026/bir-form-1702q-12345678900000.pdf",
		},
	]
}
