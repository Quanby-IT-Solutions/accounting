import { cents, centsMoney, type BirTaxComponents } from "./bir-compliance.rules"

type InvoiceLine = {
	netAmount: string
	outputVatAmount: string
	vatInclusive: boolean
	taxType: string | null
}

/** Uses the amounts frozen when the invoice was posted, including line rounding. */
export function invoiceTaxComponents(lines: InvoiceLine[], postedGross: string): BirTaxComponents {
	if (!lines.length) throw new Error("The posted invoice has no verifiable tax-detail lines.")
	let vatableNet = 0n,
		exempt = 0n,
		zeroRated = 0n,
		vat = 0n,
		percentageTaxable = 0n
	let outOfScope = 0n
	for (const line of lines) {
		const net = cents(line.netAmount)
		const tax = cents(line.outputVatAmount)
		const base = line.vatInclusive ? net - tax : net
		const gross = line.vatInclusive ? net : net + tax
		if (net < 0n || tax < 0n || base < 0n)
			throw new Error("The posted invoice contains invalid negative source amounts.")
		if (line.taxType === "vatable") {
			vatableNet += base
			vat += tax
		} else {
			if (tax !== 0n)
				throw new Error("The source tax classification conflicts with its posted VAT amount.")
			if (line.taxType === "zero_rated") zeroRated += gross
			else if (line.taxType === "out_of_scope") outOfScope += gross
			else if (["vat_exempt", "non_vat"].includes(line.taxType ?? "")) {
				exempt += gross
				if (line.taxType === "non_vat") percentageTaxable += gross
			} else throw new Error("The posted invoice's tax classification is missing or unavailable.")
		}
	}
	if (vatableNet + exempt + zeroRated + vat + outOfScope !== cents(postedGross))
		throw new Error(
			"The invoice tax-detail amounts do not reconcile with the posted Sales Book. Review the source invoice before automatic generation."
		)
	return {
		...(outOfScope !== 0n ? { outOfScope: centsMoney(outOfScope) } : {}),
		vatableNet: centsMoney(vatableNet),
		exempt: centsMoney(exempt),
		zeroRated: centsMoney(zeroRated),
		vat: centsMoney(vat),
		percentageTaxable: centsMoney(percentageTaxable),
	}
}

export function purchaseTaxComponents(
	base: string,
	tax: string,
	total: string,
	lines?: Array<{ lineTotal: string; taxAmount: string }>
): BirTaxComponents {
	const net = cents(base),
		vat = cents(tax),
		gross = cents(total)
	if (net < 0n || vat < 0n || net + vat !== gross)
		throw new Error("The supplier invoice's tax amounts do not reconcile with its posted total.")
	if (lines) {
		if (!lines.length)
			throw new Error("The posted supplier invoice has no verifiable tax-detail lines.")
		let lineVat = 0n,
			lineGross = 0n,
			taxable = 0n,
			noInput = 0n
		for (const line of lines) {
			const amount = cents(line.lineTotal),
				tax = cents(line.taxAmount)
			if (tax < 0n || amount < tax)
				throw new Error("The purchase line contains invalid tax amounts.")
			lineVat += tax
			lineGross += amount
			if (tax) taxable += amount - tax
			else noInput += amount
		}
		if (lineVat !== vat || lineGross !== gross)
			throw new Error(
				"The purchase line tax amounts do not reconcile with the posted supplier invoice."
			)
		return {
			vatableNet: centsMoney(taxable),
			exempt: centsMoney(noInput),
			zeroRated: "0.00",
			vat: centsMoney(vat),
			percentageTaxable: "0.00",
		}
	}
	return {
		vatableNet: vat ? centsMoney(net) : "0.00",
		exempt: vat ? "0.00" : centsMoney(net),
		zeroRated: "0.00",
		vat: centsMoney(vat),
		percentageTaxable: "0.00",
	}
}

export function reverseTaxComponents(original: BirTaxComponents): BirTaxComponents {
	return Object.fromEntries(
		Object.entries(original).map(([key, value]) => [key, centsMoney(-cents(value))])
	) as BirTaxComponents
}
