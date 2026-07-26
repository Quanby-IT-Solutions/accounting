import { createBir1702ExSeedRecords } from "./bir-1702-ex.js"

type SeedContext = {
	companyId: string
	branchId: number
	userId: string
	now: Date
}

function createBir1702RtSeedForm(context: SeedContext, year: string, amendedReturn: "yes" | "no") {
	const ex = createBir1702ExSeedRecords(context)[0]!.formData
	const {
		atc: _atc,
		legalBasisOfExemption: _legalBasis,
		investmentPromotionAgency: _agency,
		registeredActivity: _activity,
		reliefEffectivityFrom: _reliefFrom,
		reliefEffectivityTo: _reliefTo,
		compromisePenalty: _compromisePenalty,
		regularIncomeTaxRate: _regularIncomeTaxRate,
		otherIncome: _otherIncome,
		...base
	} = ex
	return {
		...base,
		yearEndedYear: year,
		amendedReturn,
		paymentRows: base.paymentRows.map((row, index) => ({
			...row,
			number: `RT-${index + 1}-${year}`,
			date: `${Number(year) + 1}-04-15`,
		})),
		registeredName: "QUANBY TECHNOLOGIES INC.",
		emailAddress: "ACCOUNTING@QUANBY.COM",
		surcharge: "10000",
		interest: "5000",
		compromise: "2500",
		applicableIncomeTaxRate: "25",
		sales: "8500000",
		salesReturns: "250000",
		costOfSales: "2800000",
		otherTaxableIncome: "450000",
		previousQuarterMcitPayments: "40000",
		previousQuarterRegularPayments: "100000",
		specialTaxCredits: "50000",
		nolcoRows: [
			{
				yearIncurred: "2024",
				amount: "200000",
				appliedPreviousYears: "50000",
				expired: "0",
				appliedCurrentYear: "50000",
			},
			{
				yearIncurred: "2025",
				amount: "180000",
				appliedPreviousYears: "30000",
				expired: "0",
				appliedCurrentYear: "40000",
			},
			{
				yearIncurred: "2026",
				amount: "150000",
				appliedPreviousYears: "0",
				expired: "0",
				appliedCurrentYear: "30000",
			},
			{
				yearIncurred: year,
				amount: "120000",
				appliedPreviousYears: "0",
				expired: "0",
				appliedCurrentYear: "20000",
			},
		],
		mcitRows: [
			{
				year: "2024",
				normalIncomeTax: "300000",
				mcit: "350000",
				appliedPreviousYears: "10000",
				expired: "0",
				appliedCurrentYear: "15000",
			},
			{
				year: "2025",
				normalIncomeTax: "320000",
				mcit: "360000",
				appliedPreviousYears: "5000",
				expired: "0",
				appliedCurrentYear: "10000",
			},
			{
				year: "2026",
				normalIncomeTax: "340000",
				mcit: "375000",
				appliedPreviousYears: "0",
				expired: "0",
				appliedCurrentYear: "5000",
			},
		],
	}
}

export function createBir1702RtSeedRecords(context: SeedContext) {
	const base = {
		companyId: context.companyId,
		branchId: context.branchId,
		formType: "1702-RT" as const,
		formVersion: "January 2018 ENCS Final v3",
		taxpayerTin: "12345678900000",
		taxpayerName: "QUANBY TECHNOLOGIES INC.",
		templatePath: "/bir-forms/1702-RT-Jan-2018-ENCS-Final-v3.pdf",
		createdById: context.userId,
		updatedById: context.userId,
		createdAt: context.now,
		updatedAt: context.now,
	}
	return [
		{
			...base,
			formNumber: "BIR-1702-RT-2027-0001",
			filingYear: 2027,
			periodStart: new Date("2027-01-01T00:00:00+08:00"),
			periodEnd: new Date("2027-12-31T23:59:59+08:00"),
			status: "draft" as const,
			formData: createBir1702RtSeedForm(context, "2027", "no"),
		},
		{
			...base,
			formNumber: "BIR-1702-RT-2026-0002",
			filingYear: 2026,
			periodStart: new Date("2026-01-01T00:00:00+08:00"),
			periodEnd: new Date("2026-12-31T23:59:59+08:00"),
			status: "generated" as const,
			formData: createBir1702RtSeedForm(context, "2026", "yes"),
			outputPath: "/exports/bir/2026/bir-form-1702-rt-12345678900000.pdf",
		},
	]
}
