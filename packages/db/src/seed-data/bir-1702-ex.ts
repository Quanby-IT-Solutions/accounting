type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

const ordinaryDeductionKeys = [
	"amortizations",
	"badDebts",
	"charitableContributions",
	"depletion",
	"depreciation",
	"entertainment",
	"fringeBenefits",
	"interest",
	"losses",
	"pensionTrusts",
	"rental",
	"researchDevelopment",
	"salariesWages",
	"contributions",
	"taxesLicenses",
	"transportationTravel",
	"janitorial",
	"professionalFees",
	"securityServices",
	"otherD",
	"otherE",
	"otherF",
	"otherG",
	"otherH",
	"otherI",
] as const

function createBir1702ExSeedForm(year: string, amendedReturn: "yes" | "no") {
	const paymentDate = `${Number(year) + 1}-04-15`
	const ordinaryDeductions = Object.fromEntries(
		ordinaryDeductionKeys.map((key, index) => [key, String(10000 + index * 5000)])
	)
	return {
		periodType: "calendar",
		yearEndedMonth: "12",
		yearEndedYear: year,
		amendedReturn,
		shortPeriodReturn: "no",
		atc: "IC011",
		taxpayerTin: "12345678900000",
		rdoCode: "045",
		registeredName: "QUANBY COMMUNITY FOUNDATION INC.",
		registeredAddress: "123 TEST STREET, MAKATI CITY, METRO MANILA",
		zipCode: "1200",
		dateOfIncorporation: "2018-01-15",
		contactNumber: "09171234567",
		emailAddress: "FOUNDATION@QUANBY.COM",
		deductionMethod: "itemized",
		legalBasisOfExemption: "SECTION 30(E), NATIONAL INTERNAL REVENUE CODE",
		investmentPromotionAgency: "BUREAU OF INTERNAL REVENUE",
		registeredActivity: "NON-STOCK NON-PROFIT EDUCATIONAL PROGRAM - REG-1702EX-001",
		reliefEffectivityFrom: `${year}-01-01`,
		reliefEffectivityTo: `${year}-12-31`,
		compromisePenalty: "0",
		overpaymentDisposition: "carryover",
		numberOfAttachments: "08",
		president: { name: "MARIA SANTOS", title: "PRESIDENT", tin: "11122233300000" },
		treasurer: { name: "JUAN DELA CRUZ", title: "TREASURER", tin: "44455566600000" },
		paymentRows: [
			{
				particulars: "CASH / BANK DEBIT MEMO",
				draweeBank: "QUANBY TEST BANK",
				number: "BDM-1702EX-001",
				date: paymentDate,
				amount: "10000",
			},
			{
				particulars: "CHECK",
				draweeBank: "QUANBY TEST BANK",
				number: "CHK-1702EX-002",
				date: paymentDate,
				amount: "15000",
			},
			{
				particulars: "TAX DEBIT MEMO",
				draweeBank: "BIR TAX DEBIT",
				number: "TDM-1702EX-003",
				date: paymentDate,
				amount: "5000",
			},
			{
				particulars: "OTHER ELECTRONIC PAYMENT",
				draweeBank: "AUTHORIZED AGENT BANK",
				number: "OTH-1702EX-004",
				date: paymentDate,
				amount: "2500",
			},
		],
		machineValidationDetails: `REVENUE OFFICIAL RECEIPT ROR-1702EX-${year}-001`,
		receivingOfficeDetails: `RDO 045 RECEIVED ${paymentDate}`,
		sales: "3500000",
		salesReturns: "100000",
		costOfSales: "900000",
		otherIncome: "250000",
		ordinaryDeductions,
		specialDeductions: [
			{
				description: "SCHOLARSHIP PROGRAM EXPENSE",
				legalBasis: "SECTION 30(E), NIRC",
				amount: "100000",
			},
			{
				description: "COMMUNITY LIVELIHOOD PROGRAM",
				legalBasis: "RA 8425",
				amount: "80000",
			},
			{ description: "DISASTER RELIEF PROGRAM", legalBasis: "RA 10121", amount: "60000" },
			{
				description: "EDUCATIONAL FACILITY SUPPORT",
				legalBasis: "RA 10963",
				amount: "40000",
			},
		],
		priorYearExcessCredits: "50000",
		previousQuarterPayments: "25000",
		previousQuarterWithheld: "30000",
		fourthQuarterWithheld: "20000",
		foreignTaxCredits: "10000",
		previouslyFiledPayment: "5000",
		otherTaxCreditADescription: "INPUT TAX ADJUSTMENT",
		otherTaxCreditAAmount: "15000",
		otherTaxCreditBDescription: "PRIOR PERIOD CREDIT",
		otherTaxCreditBAmount: "10000",
		regularIncomeTaxRate: "25",
		reconciliationNetIncome: "550000",
		reconciliationAdditions: [
			{ description: "NON-DEDUCTIBLE REPRESENTATION EXPENSE", amount: "45000" },
			{ description: "UNREALIZED FOREIGN EXCHANGE LOSS", amount: "30000" },
		],
		reconciliationNonTaxable: [
			{ description: "DONATION INCOME - RESTRICTED FUND", amount: "80000" },
			{ description: "INTEREST INCOME SUBJECT TO FINAL TAX", amount: "25000" },
		],
		reconciliationSpecialDeductions: [
			{ description: "SCHOLARSHIP PROGRAM DEDUCTION", amount: "40000" },
			{ description: "DISASTER RELIEF SPECIAL DEDUCTION", amount: "20000" },
		],
	}
}

export function createBir1702ExSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "1702-EX" as const,
		formVersion: "January 2018 ENCS v2",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY COMMUNITY FOUNDATION INC.",
		templatePath: "/bir-forms/1702-EX-Jan-2018-ENCS-v2.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-1702-EX-2027-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-12-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir1702ExSeedForm("2027", "no"),
		},
		{
			...base,
			formNumber: "BIR-1702-EX-2026-0002",
			filingYear: 2026,
			periodStart: new Date("2026-01-01T00:00:00+08:00"),
			periodEnd: new Date("2026-12-31T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir1702ExSeedForm("2026", "yes"),
			outputPath: "/exports/bir/2026/bir-form-1702-ex-12345678900000.pdf",
		},
	]
}
