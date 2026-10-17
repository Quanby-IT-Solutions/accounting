import {
	PDFCheckBox,
	PDFDocument,
	PDFName,
	PDFTextField,
	rgb,
	StandardFonts,
	TextAlignment,
	type PDFForm,
} from "pdf-lib"

import { normalizeBirContactNumber } from "@/features/bir-compliance/lib/contact-number"
import { assertValidBirAmounts } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	amountValue,
	calculateAggregatePayable,
	calculateParty,
	formatWhole,
	type Bir1701MsFormData,
	type ComputedParty,
	type Party,
} from "./1701-ms-model"

export const BIR_1701_MS_TEMPLATE_URL = "/bir-forms/1701-MS-August-2024-Fillable-01.pdf"

function clean(value: string) {
	return value
		.replace(/[–—]/g, "-")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, " ")
		.trim()
		.toUpperCase()
}

function dateText(value: string) {
	const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
	return match ? `${match[2]}/${match[3]}/${match[1]}` : value
}

function whole(value: number | string) {
	return formatWhole(typeof value === "string" ? amountValue(value) : value)
}

function text(form: PDFForm, name: string, value: string, size = 7) {
	const field = form.getFieldMaybe(name)
	if (!(field instanceof PDFTextField)) return
	const normalized = clean(value)
	const maxLength = field.getMaxLength()
	field.setText(maxLength ? normalized.slice(0, maxLength) : normalized)
	try {
		field.setFontSize(size)
	} catch {
		// Some fields in the supplied AcroForm have no default appearance entry.
	}
}

function check(form: PDFForm, name: string, selected: boolean) {
	const field = form.getFieldMaybe(name)
	if (!(field instanceof PDFCheckBox)) return
	if (selected) field.check()
	else field.uncheck()
}

function fillPartyInformation(form: PDFForm, data: Bir1701MsFormData, party: Party) {
	const info = data[party]
	const taxpayer = party === "taxpayer"
	const prefix = taxpayer ? "A TaxpayerFiler" : "B Spouse"

	text(form, `${prefix}6 Taxpayer Identification Number TIN`, info.tin)
	text(form, `${prefix}7 RDO Code`, info.rdoCode)
	text(
		form,
		`${prefix}8 Taxpayers Name Last Name First Name Suffix Middle Name ESTATE OF First Name Middle Name Last Name TRUST FAO First Name Middle Name Last Name`,
		info.name,
		6.5
	)
	text(form, `${prefix}9 Email Address`, info.emailAddress, 6.5)
	const contactName = `${prefix}10 Contact Number LandlineCellphone No`
	const contactField = form.getFieldMaybe(contactName)
	text(
		form,
		contactName,
		normalizeBirContactNumber(
			info.contactNumber,
			contactField instanceof PDFTextField ? (contactField.getMaxLength() ?? 15) : 15,
			taxpayer ? "Contact number" : "Spouse contact number"
		)
	)

	const sourceFields = taxpayer
		? {
				business: "Income from Business",
				profession: "undefined",
				mixed: "Mixed Income",
				compensation: "",
			}
		: {
				business: "Income from Business_2",
				profession: "professional",
				mixed: "MIXED INCOME",
				compensation: "Compensation",
			}
	for (const [value, field] of Object.entries(sourceFields)) {
		if (field) check(form, field, info.sourceOfIncome === value)
	}

	const rateFields = taxpayer
		? {
				"graduated": "Graduated",
				"eight-percent": "8% TP",
				"exempt": "Exempt TP",
				"special": "SPECIAL TP",
			}
		: {
				"graduated": "Graduated Income Tax Rates",
				"eight-percent": "8% SP",
				"exempt": "Exempt from Income Tax IT_2",
				"special": "SpecialPreferential Rate_2",
			}
	for (const [value, field] of Object.entries(rateFields)) {
		check(form, field, info.taxRate === value)
	}

	text(
		form,
		taxpayer
			? "13 Legal Basis of Tax ReliefExemption Specify"
			: "13B Legal Basis of Tax ReliefExemption Specify",
		info.legalBasis,
		6
	)
	text(
		form,
		taxpayer
			? "14 Investment Promotion Agency IPA Government Agency Specify"
			: "14B Investment Promotion Agency IPA Government Agency Specify",
		info.agency,
		6
	)
	text(
		form,
		taxpayer
			? "15 Registered ActivityProgram Registration Number"
			: "15B Registered ActivityProgram Registration Number",
		info.registeredActivity,
		6
	)
	text(
		form,
		taxpayer ? "16A Effectivity Date" : "16B Effectivity Date",
		dateText(info.effectivityFrom)
	)
	text(
		form,
		taxpayer ? "16A Effectivity Date TO" : "16B Effectivity Date TO",
		dateText(info.effectivityTo)
	)
	check(
		form,
		taxpayer ? "Itemized Deduction Sec 34AJ NIRC" : "Itemized Deduction Sec 34AJ NIRC_2",
		info.deductionMethod === "itemized"
	)
	check(
		form,
		taxpayer ? "Optional Standard Deduction OSD" : "Optional Standard Deduction OSD_2",
		info.deductionMethod === "osd"
	)
	text(form, taxpayer ? "ATC" : "ATC SP", info.atc)
	text(form, taxpayer ? "ATC DESC" : "ATC DESC SP", info.atcDescription, 5.5)
}

function fillPartTwo(
	form: PDFForm,
	data: Bir1701MsFormData,
	party: Party,
	computed: ComputedParty
) {
	const taxpayer = party === "taxpayer"
	const payable = taxpayer ? data.taxpayerPayable : data.spousePayable
	const suffix = taxpayer ? "" : "B"
	const names = taxpayer
		? {
				special: "19A INCOME TAX DUE",
				agency: "20 SGA",
				netSpecial: "21A NI",
				regular: "22A ITD",
				totalDue: "23 TOTAL ITD",
				credits: "24A TC",
				payable: "25A PAYABLE",
				installment: "26A 2ND INSTALL",
				afterInstallment: "27A TAX PAYABLE",
				surcharge: "28A SUR",
				interest: "28B INT",
				compromise: "28C COMPRO",
				totalPenalties: "28D TOTAL PEN",
				total: "29 TOTAL",
			}
		: {
				special: "19B INCOME TAX DUE",
				agency: "20B SGA",
				netSpecial: "21B NI",
				regular: "22B ITD",
				totalDue: "23B TOTAL ITD",
				credits: "24B TC",
				payable: "25B PAYABLE",
				installment: "26B 2ND INSTALL",
				afterInstallment: "27B TAX PAYABLE",
				surcharge: "28B SUR",
				interest: "28B INT SP",
				compromise: "28C COMPRO SP",
				totalPenalties: "28D TOTAL PEN SP",
				total: "29B TOTAL",
			}
	const values: Record<keyof typeof names, number> = {
		special: computed.specialAndCompensationTaxDue,
		agency: amountValue(payable.otherAgencyShare),
		netSpecial: computed.netSpecialTaxDue,
		regular: computed.selectedRegularTaxDue,
		totalDue: computed.totalTaxDue,
		credits: computed.totalCredits,
		payable: computed.taxPayable,
		installment: amountValue(payable.secondInstallment),
		afterInstallment: computed.amountAfterInstallment,
		surcharge: amountValue(payable.surcharge),
		interest: amountValue(payable.interest),
		compromise: amountValue(payable.compromise),
		totalPenalties: computed.totalPenalties,
		total: computed.totalAmountPayable,
	}
	for (const key of Object.keys(names) as (keyof typeof names)[]) {
		text(form, names[key], whole(values[key]), 7)
	}
	void suffix
}

function fillPageTwoParty(
	form: PDFForm,
	data: Bir1701MsFormData,
	party: Party,
	computed: ComputedParty
) {
	const taxpayer = party === "taxpayer"
	const compensation = taxpayer ? data.taxpayerCompensation : data.spouseCompensation
	const business = taxpayer ? data.taxpayerBusiness : data.spouseBusiness
	const eight = taxpayer ? data.taxpayerEightPercent : data.spouseEightPercent
	const credits = taxpayer ? data.taxpayerCredits : data.spouseCredits
	const suffix = taxpayer ? "" : "B"
	const field = (base: string) => `${base}${suffix}`
	const grossCompensationField = taxpayer ? "A TaxpayerFiler_P2" : "A TaxpayerFiler_2"
	const values: Record<string, number> = {
		[grossCompensationField]: amountValue(compensation.grossIncome),
		[field("P2 2")]: amountValue(compensation.nonTaxableIncome),
		[field("P2 3")]: computed.taxableCompensation,
		[field("P2 4")]: computed.compensationTaxDue,
		[field("P2 5")]: amountValue(business.sales),
		[field("P2 6")]: amountValue(business.returns),
		[field("P2 7")]: computed.netSales,
		[field("P2 8")]:
			data[party].deductionMethod === "itemized" ? amountValue(business.costOfSales) : 0,
		[field("P2 9")]: computed.grossIncome,
		[field("P2 10A")]: amountValue(business.ordinaryDeductions),
		[field("P2 10B")]: amountValue(business.specialDeductions),
		[field("P2 10C")]: amountValue(business.nolco),
		[field("P2 10D")]: computed.totalItemizedDeductions,
		[field("P2 11")]: computed.osd,
		[field("P2 12")]: computed.netIncome,
		[field("P2 13")]: amountValue(business.otherIncome),
		[field("P2 14")]: computed.taxableBusinessIncome,
		[field("P2 15")]: computed.totalTaxableIncome,
		[field("P2 17")]: computed.specialTaxDue,
		[field("P2 18A")]: computed.compensationTaxDue + computed.specialTaxDue,
		[field("P2 18B")]: computed.regularTaxDue,
		[field("P2 19")]: amountValue(eight.sales),
		[field("P2 20")]: amountValue(eight.otherIncome),
		[field("P2 21")]: computed.eightPercentTotalIncome,
		[field("P2 22")]: computed.eightPercentReduction,
		[field("P2 23")]: computed.eightPercentTaxableIncome,
		[field("P2 24")]: computed.eightPercentTaxDue,
		[field("P2 25")]: computed.compensationTaxDue + computed.eightPercentTaxDue,
		[field("P2 V1")]: amountValue(credits.priorYearExcess),
		[field("P2 V2")]: amountValue(credits.firstThreeQuarterPayments),
		[field("P2 V3")]: amountValue(credits.firstThreeQuarterWithheld),
		[field("P2 V4")]: amountValue(credits.fourthQuarterWithheld),
		[field("P2 V5")]: amountValue(credits.form2316Withheld),
		[field("P2 V6")]: amountValue(credits.previouslyFiled),
		[field("P2 V7")]: amountValue(credits.foreignTaxCredits),
		[field("P2 V8")]: amountValue(credits.specialTaxCredits),
		[field("P2 V9")]: amountValue(credits.otherAmount),
		[field("P2 V10")]: computed.totalCredits,
	}
	for (const [name, value] of Object.entries(values)) text(form, name, whole(value), 7)

	text(form, taxpayer ? "16A RATE" : "16B RATE", business.specialRate)
	text(form, taxpayer ? "16A DEC" : "16B DEC", "%")
}

export async function buildFilledBir1701Ms(
	data: Bir1701MsFormData,
	templateBytes?: Uint8Array | ArrayBuffer
) {
	assertValidBirAmounts(data, true)
	const bytes =
		templateBytes ?? new Uint8Array(await (await fetch(BIR_1701_MS_TEMPLATE_URL)).arrayBuffer())
	const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true })
	const form = pdf.getForm()

	for (const field of form.getFields()) {
		if (field instanceof PDFTextField) {
			const maxLength = field.getMaxLength()
			field.setText(maxLength && maxLength < 3 ? "0".repeat(maxLength) : "N/A")
			try {
				field.setFontSize(6.5)
			} catch {
				// The final appearance pass below supplies the missing default appearance.
			}
		} else if (field instanceof PDFCheckBox) {
			field.uncheck()
		}
	}

	text(form, "YEAR MM", data.filingMonth)
	text(form, "YEAR YY", data.year)
	text(form, "Civil Status", data.civilStatus.replace("-", " "))
	check(form, "AMENDED Y", data.amendedReturn === "yes")
	check(form, "AMENDED N", data.amendedReturn === "no")
	check(form, "SHORT RETURN Y", data.shortPeriodReturn === "yes")
	check(form, "SHORT RETURN N", data.shortPeriodReturn === "no")
	check(form, "JOINT", data.filingStatus === "joint")
	check(form, "SEPARATELY", data.filingStatus === "separate")
	check(form, "N/A", data.filingStatus === "not-applicable")

	fillPartyInformation(form, data, "taxpayer")
	fillPartyInformation(form, data, "spouse")
	const taxpayer = calculateParty(data, "taxpayer")
	const spouse = calculateParty(data, "spouse")
	fillPartTwo(form, data, "taxpayer", taxpayer)
	fillPartTwo(form, data, "spouse", spouse)

	text(form, "30 AGGREGATE", whole(calculateAggregatePayable(data)))
	check(form, "TO BE REFUNDED", data.overpaymentChoice === "refund")
	check(form, "TCC", data.overpaymentChoice === "tcc")
	check(form, "CARRIED OVER", data.overpaymentChoice === "carryover")
	text(form, "31 REFUND", whole(data.refundAmount))
	text(form, "31 TCC", whole(data.tccAmount))
	text(form, "31 CARRIED OVER", whole(data.carryoverAmount))
	check(form, "Agree", data.agreed)
	text(form, "33 NAME", data.signatoryName)
	text(form, "34 TIN", data.authorizedRepresentativeTin)
	text(form, "35 Number of Attachments", data.numberOfAttachments)

	const rows = data.paymentRows
	text(form, "Drawee BankAgency", rows[0]?.draweeBank ?? "")
	text(form, "Number", rows[0]?.number ?? "")
	text(form, "36 DATE", dateText(rows[0]?.date ?? ""))
	text(form, "36 cash", whole(rows[0]?.amount ?? "0"))
	text(form, "undefined_30", rows[1]?.draweeBank ?? "")
	text(form, "undefined_31", rows[1]?.number ?? "")
	text(form, "37 DATE", dateText(rows[1]?.date ?? ""))
	text(form, "37 check", whole(rows[1]?.amount ?? "0"))
	text(form, "undefined_33", rows[2]?.number ?? "")
	text(form, "38 DATE", dateText(rows[2]?.date ?? ""))
	text(form, "38 tax debit memo", whole(rows[2]?.amount ?? "0"))
	text(
		form,
		"Machine ValidationRevenue Official Receipt Details if not filed with an Authorized Agent Bank",
		rows[3]?.particulars ?? "",
		5.5
	)
	text(form, "undefined_35", rows[3]?.draweeBank ?? "", 5.5)
	text(form, "undefined_36", rows[3]?.number ?? "", 5.5)
	text(form, "undefined_37", dateText(rows[3]?.date ?? ""), 5.5)
	text(form, "39", whole(rows[3]?.amount ?? "0"))

	text(form, "TIN P2", data.taxpayer.tin)
	text(form, "P2 TP NAME", data.taxpayer.name)
	fillPageTwoParty(form, data, "taxpayer", taxpayer)
	fillPageTwoParty(form, data, "spouse", spouse)
	text(
		form,
		"7 Foreign Tax Credits specify Foreign Tax Number if applicable",
		data.taxpayerCredits.foreignTaxNumber,
		5.5
	)
	text(form, "9 Other Tax CreditsPayments specify", data.taxpayerCredits.otherDescription, 5.5)
	text(
		form,
		"PART VI  Tax Relief Availment For Taxpayers with SpecialPreferential or Exempt from Income Tax Only For BIR Use Only",
		whole(data.taxpayerTaxRelief)
	)
	text(form, "SP TAX RELIEF", whole(data.spouseTaxRelief))

	const pages = pdf.getPages()
	const pageIndexByRef = new Map(pages.map((page, index) => [page.ref.toString(), index]))
	const textOverlays = form.getFields().flatMap(field => {
		if (!(field instanceof PDFTextField) || field.getName() === "undefined_37") return []
		const value = field.getText()
		if (!value) return []
		return field.acroField.getWidgets().map(widget => {
			const pageRef = widget.P()
			const fallbackPage = /^(P2|TIN P2|16[AB]|SP TAX|PART VI|7 Foreign|9 Other)/.test(
				field.getName()
			)
				? 1
				: 0
			return {
				pageIndex: pageRef
					? (pageIndexByRef.get(pageRef.toString()) ?? fallbackPage)
					: fallbackPage,
				rect: widget.getRectangle(),
				value,
				alignment: field.getAlignment(),
				combed: field.isCombed(),
				maxLength: field.getMaxLength(),
			}
		})
	})
	const checkboxOverlays = form.getFields().flatMap(field => {
		if (!(field instanceof PDFCheckBox)) return []
		return field.acroField.getWidgets().map(widget => {
			const pageRef = widget.P()
			return {
				pageIndex: pageRef ? (pageIndexByRef.get(pageRef.toString()) ?? 0) : 0,
				rect: widget.getRectangle(),
				checked: field.isChecked(),
			}
		})
	})

	// The supplied 1701-MS AcroForm contains malformed Helvetica appearance
	// resources. Flattening those widgets makes any subsequently drawn text
	// invisible in several PDF renderers. Keep the printed page artwork, remove
	// every widget annotation, and redraw text/check marks in a clean document.
	for (const page of pdf.getPages()) page.node.delete(PDFName.of("Annots"))

	const output = await PDFDocument.create()
	const completedPages = await output.copyPages(pdf, [0, 1])
	for (const page of completedPages) output.addPage(page)
	const overlayFont = await output.embedFont(StandardFonts.Helvetica)

	for (const overlay of checkboxOverlays) {
		const page = completedPages[overlay.pageIndex]
		if (!page) continue
		const { x, y, width, height } = overlay.rect
		page.drawRectangle({
			x,
			y,
			width,
			height,
			color: rgb(1, 1, 1),
			borderColor: rgb(0, 0, 0),
			borderWidth: 0.65,
		})
		if (!overlay.checked) continue
		const inset = Math.max(1.4, Math.min(width, height) * 0.2)
		page.drawLine({
			start: { x: x + inset, y: y + inset },
			end: { x: x + width - inset, y: y + height - inset },
			color: rgb(0, 0, 0),
			thickness: 0.8,
		})
		page.drawLine({
			start: { x: x + inset, y: y + height - inset },
			end: { x: x + width - inset, y: y + inset },
			color: rgb(0, 0, 0),
			thickness: 0.8,
		})
	}

	for (const overlay of textOverlays) {
		const page = completedPages[overlay.pageIndex]
		if (!page) continue
		const { x, y, width, height } = overlay.rect
		let size = Math.min(7.25, Math.max(5, height * 0.56))
		if (overlay.combed && overlay.maxLength) {
			const value = overlay.value.slice(0, overlay.maxLength)
			const cellWidth = width / overlay.maxLength
			const offset =
				overlay.alignment === TextAlignment.Right
					? overlay.maxLength - value.length
					: overlay.alignment === TextAlignment.Center
						? Math.floor((overlay.maxLength - value.length) / 2)
						: 0
			for (const [index, character] of [...value].entries()) {
				if (character === " ") continue
				const characterWidth = overlayFont.widthOfTextAtSize(character, size)
				page.drawText(character, {
					x: x + cellWidth * (index + offset) + (cellWidth - characterWidth) / 2,
					y: y + Math.max(2, (height - size) / 2),
					size,
					font: overlayFont,
					color: rgb(0, 0, 0),
				})
			}
			continue
		}
		while (size > 4 && overlayFont.widthOfTextAtSize(overlay.value, size) > width - 4) size -= 0.25
		let value = overlay.value
		while (value.length > 1 && overlayFont.widthOfTextAtSize(value, size) > width - 4) {
			value = value.slice(0, -1)
		}
		const textWidth = overlayFont.widthOfTextAtSize(value, size)
		const drawX =
			overlay.alignment === TextAlignment.Right
				? x + width - textWidth - 2
				: overlay.alignment === TextAlignment.Center
					? x + (width - textWidth) / 2
					: x + 2
		page.drawText(value, {
			x: drawX,
			y: y + Math.max(2, (height - size) / 2),
			size,
			font: overlayFont,
			color: rgb(0, 0, 0),
		})
	}

	const otherPaymentDate = dateText(rows[3]?.date ?? "")
	if (otherPaymentDate) {
		const page = completedPages[0]
		const size = 5.5
		const left = 342.4
		const width = 118.17
		const value = otherPaymentDate.slice(0, 10)
		const cellWidth = width / 10
		for (const [index, character] of [...value].entries()) {
			const characterWidth = overlayFont.widthOfTextAtSize(character, size)
			page?.drawText(character, {
				x: left + cellWidth * index + (cellWidth - characterWidth) / 2,
				y: 94,
				size,
				font: overlayFont,
				color: rgb(0, 0, 0),
			})
		}
	}

	output.setTitle("BIR Form No. 1701-MS - Annual Income Tax Return")
	output.setSubject("Completed BIR Form No. 1701-MS")
	output.setCreator("Quanby POS + Accounting")
	output.setProducer("Quanby POS + Accounting")
	return output.save({ useObjectStreams: false })
}

export function pdf1701MsBlobFromBytes(bytes: Uint8Array) {
	return new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
}

export function pdf1701MsDataUrlFromBytes(bytes: Uint8Array) {
	let binary = ""
	const chunkSize = 0x8000
	for (let offset = 0; offset < bytes.length; offset += chunkSize) {
		binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
	}
	return `data:application/pdf;base64,${btoa(binary)}`
}
