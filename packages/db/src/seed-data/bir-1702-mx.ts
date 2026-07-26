import { createBir1702RtSeedRecords } from "./bir-1702-rt.js"

type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

function amounts(exempt: string, special: string, regular: string) {
	return { exempt, special, regular }
}

function createBir1702MxSeedForm(context: SeedContext, year: string, amendedReturn: "yes" | "no") {
	const rt = createBir1702RtSeedRecords(context)[0]!.formData
	const base = {
		periodType: rt.periodType,
		yearEndedMonth: rt.yearEndedMonth,
		yearEndedYear: rt.yearEndedYear,
		amendedReturn: rt.amendedReturn,
		shortPeriodReturn: rt.shortPeriodReturn,
		taxpayerTin: rt.taxpayerTin,
		rdoCode: rt.rdoCode,
		registeredName: rt.registeredName,
		registeredAddress: rt.registeredAddress,
		zipCode: rt.zipCode,
		dateOfIncorporation: rt.dateOfIncorporation,
		contactNumber: rt.contactNumber,
		emailAddress: rt.emailAddress,
		deductionMethod: rt.deductionMethod,
		surcharge: rt.surcharge,
		interest: rt.interest,
		compromise: rt.compromise,
		overpaymentDisposition: rt.overpaymentDisposition,
		numberOfAttachments: rt.numberOfAttachments,
		president: rt.president,
		treasurer: rt.treasurer,
		paymentRows: rt.paymentRows,
		machineValidationDetails: rt.machineValidationDetails,
		receivingOfficeDetails: rt.receivingOfficeDetails,
		otherTaxCreditADescription: rt.otherTaxCreditADescription,
		otherTaxCreditBDescription: rt.otherTaxCreditBDescription,
		mcitRows: rt.mcitRows,
	}
	const ordinaryDeductions = Object.fromEntries(
		Object.entries(rt.ordinaryDeductions).map(([key, value]) => {
			const regular = Number(value)
			return [
				key,
				amounts(
					String(Math.max(1000, Math.round(regular * 0.15))),
					String(Math.max(1500, Math.round(regular * 0.25))),
					value
				),
			]
		})
	)
	const nolcoRegularRows = rt.nolcoRows
	return {
		...base,
		yearEndedYear: year,
		amendedReturn,
		paymentRows: base.paymentRows.map((row, index) => ({
			...row,
			number: `MX-${index + 1}-${year}`,
			date: `${Number(year) + 1}-04-15`,
			amount: String(30000 * (index + 1)),
		})),
		registeredName: "QUANBY TECHNOLOGIES INC.",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		numberOfAttachments: "18",
		machineValidationDetails: `REVENUE OFFICIAL RECEIPT ROR-1702MX-${year}-001`,
		receivingOfficeDetails: `RDO 045 RECEIVED 04/15/${Number(year) + 1}`,
		activityInstruction: "single",
		taxReliefBasis: {
			exempt: {
				agency: "BOARD OF INVESTMENTS",
				legalBasis: "EXECUTIVE ORDER 226",
				registeredActivity: "REGISTERED SOFTWARE EXPORT",
				specialTaxRate: "0",
				effectivityFrom: "2024-01-01",
				effectivityTo: "2030-12-31",
			},
			special: {
				agency: "PHILIPPINE ECONOMIC ZONE AUTHORITY",
				legalBasis: "REPUBLIC ACT 7916",
				registeredActivity: "IT EXPORT ENTERPRISE",
				specialTaxRate: "5",
				effectivityFrom: "2024-01-01",
				effectivityTo: "2030-12-31",
			},
			regular: {
				agency: "BUREAU OF INTERNAL REVENUE",
				legalBasis: "NATIONAL INTERNAL REVENUE CODE",
				registeredActivity: "DOMESTIC SOFTWARE SERVICES",
				specialTaxRate: "25",
				effectivityFrom: "2024-01-01",
				effectivityTo: "2030-12-31",
			},
		},
		sales: amounts("2500000", "3500000", "8500000"),
		salesReturns: amounts("50000", "100000", "250000"),
		costOfSales: amounts("800000", "1200000", "2800000"),
		otherTaxableIncome: amounts("100000", "200000", "450000"),
		ordinaryDeductions,
		specialDeductions: [
			{
				description: "TRAINING AND SCHOLARSHIP EXPENSE",
				legalBasis: "RA 7916",
				amounts: amounts("15000", "35000", "50000"),
			},
			{
				description: "POWER SUBSIDY EXPENSE",
				legalBasis: "EO 226",
				amounts: amounts("12000", "30000", "45000"),
			},
			{
				description: "EXPORT DEVELOPMENT EXPENSE",
				legalBasis: "RA 7844",
				amounts: amounts("10000", "25000", "40000"),
			},
			{
				description: "RESEARCH INCENTIVE EXPENSE",
				legalBasis: "RA 11534",
				amounts: amounts("8000", "20000", "35000"),
			},
		],
		nolcoRegularRows,
		nolcoSpecialRows: [
			{
				yearIncurred: "2024",
				amount: "150000",
				appliedPreviousYears: "30000",
				expired: "0",
				appliedCurrentYear: "25000",
			},
			{
				yearIncurred: "2025",
				amount: "130000",
				appliedPreviousYears: "20000",
				expired: "0",
				appliedCurrentYear: "20000",
			},
			{
				yearIncurred: "2026",
				amount: "110000",
				appliedPreviousYears: "10000",
				expired: "0",
				appliedCurrentYear: "15000",
			},
			{
				yearIncurred: year,
				amount: "90000",
				appliedPreviousYears: "0",
				expired: "0",
				appliedCurrentYear: "10000",
			},
		],
		incomeTaxRates: amounts("0", "5", "25"),
		shareOtherGovernmentAgency: amounts("0", "15000", "0"),
		taxCredits: [
			amounts("10000", "15000", "75000"),
			amounts("1000", "2000", "40000"),
			amounts("2000", "5000", "100000"),
			amounts("1000", "3000", "0"),
			amounts("5000", "10000", "120000"),
			amounts("4000", "8000", "80000"),
			amounts("2000", "5000", "30000"),
			amounts("1000", "3000", "10000"),
			amounts("2000", "50000", "5000"),
			amounts("5000", "25000", "10000"),
			amounts("1000", "2000", "20000"),
			amounts("1000", "1500", "15000"),
		],
		reconciliationNetIncome: amounts("250000", "450000", "1200000"),
		reconciliationAdditions: [
			{
				description: "NON-DEDUCTIBLE REPRESENTATION EXPENSE",
				amounts: amounts("10000", "15000", "50000"),
			},
			{
				description: "UNREALIZED FOREIGN EXCHANGE GAIN",
				amounts: amounts("8000", "12000", "40000"),
			},
		],
		reconciliationNonTaxable: [
			{
				description: "INCOME SUBJECT TO FINAL TAX",
				amounts: amounts("5000", "10000", "30000"),
			},
			{
				description: "NON-TAXABLE DIVIDEND INCOME",
				amounts: amounts("4000", "8000", "25000"),
			},
		],
		reconciliationSpecialDeductions: [
			{
				description: "REGULAR NOLCO",
				amounts: amounts("1000", "3000", "70000"),
			},
			{
				description: "SPECIAL NOLCO",
				amounts: amounts("1000", "65000", "5000"),
			},
		],
	}
}

export function createBir1702MxSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "1702-MX" as const,
		formVersion: "January 2018 ENCS Final with OSDv2",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		templatePath: "/bir-forms/1702-MX-Jan-2018-ENCS-Final-with-OSDv2.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-1702-MX-2027-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-12-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir1702MxSeedForm(context, "2027", "no"),
		},
		{
			...base,
			formNumber: "BIR-1702-MX-2026-0002",
			filingYear: 2026,
			periodStart: new Date("2026-01-01T00:00:00+08:00"),
			periodEnd: new Date("2026-12-31T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir1702MxSeedForm(context, "2026", "yes"),
			outputPath: "/exports/bir/2026/bir-form-1702-mx-12345678900000.pdf",
		},
	]
}
