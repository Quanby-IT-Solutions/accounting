import { resolve } from "node:path"
import PDFDocument from "pdfkit"

import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import type { SavedPaperSource } from "./paper-registration-source"

const AUTHORITATIVE_NOTICE =
	"Paper original remains authoritative; source record copy, not a new invoice."

function currency(value: string) {
	const [whole = "0", fraction = "00"] = value.split(".")
	return `PHP ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`
}

/** Saved source facts only. No new issue date, invoice number, seller enrichment or financial effects. */
export async function renderPaperElectronicCopy(source: SavedPaperSource): Promise<Buffer> {
	const pdf = new PDFDocument({
		size: "A4",
		margins: { top: 42, right: 42, bottom: 60, left: 42 },
		bufferPages: true,
		info: {
			Title: `Non-posting source record copy ${source.id}`,
			Creator: PRODUCT_IDENTITY,
			Subject: AUTHORITATIVE_NOTICE,
		},
	})
	pdf.registerFont(
		"SourceRegular",
		resolve(__dirname, "../../../assets/fonts/LiberationSans-Regular.ttf")
	)
	pdf.registerFont(
		"SourceBold",
		resolve(__dirname, "../../../assets/fonts/LiberationSans-Bold.ttf")
	)
	const chunks: Buffer[] = []
	const result = new Promise<Buffer>((resolve, reject) => {
		pdf.on("data", chunk => chunks.push(Buffer.from(chunk)))
		pdf.on("end", () => resolve(Buffer.concat(chunks)))
		pdf.on("error", reject)
	})
	const width = pdf.page.width - 84
	const write = (value: string, bold = false, size = 10, color = "#263448") => {
		pdf
			.font(bold ? "SourceBold" : "SourceRegular")
			.fontSize(size)
			.fillColor(color)
		pdf.text(value, { width, lineGap: 2 })
	}
	const header = (continued = false) => {
		write(
			continued ? "NON-POSTING ELECTRONIC COPY - CONTINUED" : "NON-POSTING ELECTRONIC COPY",
			true,
			continued ? 15 : 21,
			"#123F4B"
		)
		write(`Saved paper source record #${source.id}`, false, 10, "#576574")
		pdf.moveDown(0.6)
		const y = pdf.y
		pdf.roundedRect(42, y, width, 58, 5).fill("#EAF4F4")
		pdf.font("SourceBold").fontSize(13).fillColor("#123F4B")
		pdf.text(AUTHORITATIVE_NOTICE, 54, y + 12, { width: width - 24, lineGap: 3 })
		pdf.x = 42
		pdf.y = y + 72
	}
	const room = (height: number) => {
		if (pdf.y + height > pdf.page.height - 60) pdf.addPage()
	}
	const section = (title: string) => {
		room(55)
		pdf.moveDown(0.5)
		write(title.toUpperCase(), true, 10, "#123F4B")
		pdf.moveDown(0.25)
	}
	const field = (label: string, value: string | null) => {
		pdf.font("SourceRegular").fontSize(10)
		room(pdf.heightOfString(`${label}: ${value || "Not recorded"}`, { width }) + 8)
		write(`${label}: ${value || "Not recorded"}`)
	}
	pdf.on("pageAdded", () => header(true))
	header()
	section("Paper original reference")
	field("Original booklet serial", source.bookletSerial)
	if (source.sourceDatePrecision === "date") {
		field("Paper original date (date only)", source.sourceIssueDate)
		write("Time of issue was not supplied for this date-only record.", false, 9, "#576574")
	} else if (source.sourceDatePrecision === "timestamp") {
		field("Paper original timestamp (UTC)", source.issuedAt)
		field("Recorded original Philippine calendar date", source.sourceIssueDate)
	} else {
		field("Recorded timestamp (UTC)", source.issuedAt)
		write(
			"Legacy record: original date/time precision was not captured. The recorded timestamp is not proof of the paper's printed date or time.",
			false,
			9,
			"#576574"
		)
	}
	section("Recorded buyer")
	field("Buyer name", source.customerName)
	field("Buyer TIN", source.customerTin)
	section("Recorded paper amounts")
	field("VATable amount", currency(source.vatable))
	field("VAT amount", currency(source.vat))
	field("VAT-exempt amount", currency(source.exempt))
	field("Zero-rated amount", currency(source.zeroRated))
	room(30)
	write(`Recorded paper total: ${currency(source.total)}`, true, 13)
	write(
		"These are saved paper-record amounts; this copy makes no payment or tax-posting assertion.",
		false,
		9,
		"#576574"
	)
	if (source.humanDetails) {
		section("Source notes")
		pdf.font("SourceRegular").fontSize(10)
		room(pdf.heightOfString(source.humanDetails, { width }) + 8)
		write(source.humanDetails)
	}
	section("Source record provenance")
	field("Source record ID", String(source.id))
	field(
		"Recorded by",
		source.recordedBy.userName
			? `${source.recordedBy.userName}${source.recordedBy.userId ? ` (${source.recordedBy.userId})` : ""}`
			: source.recordedBy.userId
	)
	field("Recorded in register at (UTC)", source.recordedAt)
	field(
		"Evidence",
		source.evidence === "verified_server_envelope"
			? "Verified saved registration envelope"
			: "Legacy saved record"
	)
	field("Recorded device", source.deviceId)
	if (source.sourceHash) field("Verified source facts SHA-256", source.sourceHash)
	section("Read this copy with the paper original")
	room(98)
	write(
		"Seller registration, TIN and address were not captured in this source record. Consult the paper original.",
		false,
		9
	)
	write(
		"Generated from the saved source record. This is not an uploaded scan of the paper invoice. Regeneration may change the PDF bytes.",
		false,
		9
	)
	write(
		"This copy does not create a new invoice, official number, journal, payment or stock movement.",
		false,
		9
	)
	const pages = pdf.bufferedPageRange()
	for (let index = pages.start; index < pages.start + pages.count; index++) {
		pdf.switchToPage(index)
		// Footer content is outside the body margin and must never trigger another page.
		const bottomMargin = pdf.page.margins.bottom
		pdf.page.margins.bottom = 0
		pdf.font("SourceRegular").fontSize(8).fillColor("#576574")
		pdf.text(`Generated by ${PRODUCT_IDENTITY}`, 42, pdf.page.height - 35, {
			lineBreak: false,
			width: width - 70,
		})
		pdf.text(`Page ${index + 1} of ${pages.count}`, pdf.page.width - 110, pdf.page.height - 35, {
			lineBreak: false,
			width: 68,
			align: "right",
		})
		pdf.page.margins.bottom = bottomMargin
	}
	pdf.end()
	return result
}
