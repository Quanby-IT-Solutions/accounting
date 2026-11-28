import type { OcrField, OcrTable, SourceDocumentOcrType } from "./ocr.types"
import type { PaddleOcrLine, PaddleOcrResponse, ParsedPaddleOcrResult } from "./paddleocr.types"

type PositionedLine = PaddleOcrLine & {
	left: number
	right: number
	top: number
	bottom: number
	cx: number
	cy: number
	height: number
}
type TextRow = { lines: PositionedLine[]; top: number; bottom: number; cy: number }
type Party = "customer" | "vendor"
type PartyAnchor = { party: Party; line: PositionedLine; inlineName: string }
type Definition = { key: string; labels: string[] }
type Candidate = { value: string; confidence: number; priority: number }

const invoiceDefinitions: Definition[] = [
	{ key: "invoice_document_type", labels: [] },
	{ key: "payment_method", labels: ["payment method", "payment type"] },
	{
		key: "invoice_number",
		labels: [
			"supplier invoice number",
			"supplier invoice no",
			"sales invoice number",
			"sales invoice no",
			"purchase invoice number",
			"purchase invoice no",
			"service invoice number",
			"service invoice no",
			"invoice number",
			"invoice no",
			"invoice id",
			"si no",
		],
	},
	{
		key: "document_date",
		labels: ["supplier invoice date", "invoice date", "document date", "date of issue", "date"],
	},
	{ key: "due_date", labels: ["payment due date", "payment due", "due date"] },
	{
		key: "customer_name",
		labels: [
			"customer name",
			"buyer name",
			"registered name",
			"sold to",
			"bill to",
			"billed to",
			"customer",
			"buyer",
		],
	},
	{
		key: "customer_tin",
		labels: ["customer tin", "buyer tin", "sold to tin", "customer tax id", "buyer tax id"],
	},
	{
		key: "customer_address",
		labels: [
			"customer address",
			"buyer address",
			"billing address",
			"bill to address",
			"sold to address",
			"business address",
		],
	},
	{
		key: "vendor_name",
		labels: [
			"supplier name",
			"vendor name",
			"seller name",
			"sold by",
			"supplier",
			"vendor",
			"seller",
		],
	},
	{
		key: "vendor_tin",
		labels: [
			"supplier tin",
			"vendor tin",
			"seller tin",
			"supplier tax id",
			"vendor tax id",
			"seller tax id",
		],
	},
	{ key: "vendor_address", labels: ["supplier address", "vendor address", "seller address"] },
	{ key: "business_style", labels: ["business style"] },
	{ key: "terms", labels: ["payment terms", "terms"] },
	{
		key: "osca_pwd_id_no",
		labels: ["osca pwd id no", "osca id no", "pwd id no", "osca pwd id", "senior citizen id no"],
	},
	{ key: "cardholder_signature", labels: ["cardholder signature", "cardholder name"] },
	{
		key: "description",
		labels: [
			"invoice description",
			"transaction description",
			"nature of service",
			"nature of services",
			"description of service",
			"description of services",
		],
	},
	{
		key: "subtotal",
		labels: [
			"subtotal vat exclusive",
			"vat exclusive subtotal",
			"subtotal",
			"sub total",
			"vat exclusive amount",
		],
	},
	{ key: "vatable_sales", labels: ["vatable sales", "vatable amount"] },
	{ key: "vat_exempt_sales", labels: ["vat exempt sales", "vat exempt amount"] },
	{ key: "vat_zero_rated_sales", labels: ["vat zero rated sales", "zero rated sales"] },
	{ key: "vat_amount", labels: ["vat amount", "value added tax", "vat", "tax amount"] },
	{ key: "total_amount", labels: ["grand total", "total amount", "total sales", "total"] },
	{
		key: "total_sales_vat_inclusive",
		labels: ["total sales vat inclusive", "total vat inclusive", "vat inclusive sales"],
	},
	{ key: "less_vat", labels: ["less vat"] },
	{ key: "amount_net_of_vat", labels: ["amount net of vat", "net of vat"] },
	{
		key: "sc_pwd_discount",
		labels: ["less sc pwd discount", "sc pwd discount", "senior citizen discount", "pwd discount"],
	},
	{
		key: "withholding_tax",
		labels: [
			"less creditable withholding tax",
			"creditable withholding tax",
			"less withholding tax",
			"withholding tax",
			"tax withheld",
		],
	},
	{ key: "discount_amount", labels: ["less discount", "discount"] },
	{ key: "amount_due", labels: ["amount due"] },
	{ key: "additional_vat", labels: ["add vat", "additional vat"] },
	{
		key: "total_amount_due",
		labels: ["total amount due", "total due", "balance due", "amount payable"],
	},
]

const otherDefinitions: Record<
	Exclude<SourceDocumentOcrType, "invoices" | "purchase-invoices">,
	Definition[]
> = {
	"receipts": [
		{
			key: "receipt_number",
			labels: [
				"official receipt number",
				"official receipt no",
				"receipt number",
				"receipt no",
				"or no",
			],
		},
		{ key: "document_date", labels: ["receipt date", "date"] },
		{ key: "customer_name", labels: ["received from", "customer name", "customer", "buyer name"] },
		{ key: "customer_tin", labels: ["customer tin", "buyer tin"] },
		{ key: "customer_address", labels: ["customer address", "buyer address"] },
		{
			key: "amount",
			labels: ["amount paid", "amount received", "total paid", "total amount", "total", "amount"],
		},
		{ key: "vat_amount", labels: ["vat amount", "vat", "tax amount"] },
	],
	"bank-statements": [
		{ key: "bank_name", labels: ["bank name", "bank"] },
		{ key: "account_number", labels: ["account number", "account no"] },
		{ key: "statement_period", labels: ["statement period", "period covered"] },
		{ key: "transaction_date", labels: ["transaction date"] },
		{ key: "reference_number", labels: ["reference number", "reference no"] },
		{ key: "description", labels: ["transaction description", "description"] },
		{ key: "debit", labels: ["debit"] },
		{ key: "credit", labels: ["credit"] },
		{ key: "balance", labels: ["closing balance", "ending balance", "balance"] },
	],
	"time-sheets": [
		{ key: "employee_name", labels: ["employee name", "employee"] },
		{ key: "pay_period", labels: ["pay period", "period covered"] },
		{ key: "regular_hours", labels: ["regular hours"] },
		{ key: "overtime_hours", labels: ["overtime hours", "ot hours"] },
		{ key: "date", labels: ["work date", "date"] },
	],
}

function normalized(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function labelText(value: string) {
	return normalized(
		value
			.replace(/\([^)]*\)/g, "")
			.replace(
				/^(vat(?:\s+amount)?|value\s+added\s+tax|tax\s+amount)\s*\d+(?:\.\d+)?\s*%\s*$/i,
				"$1"
			)
	)
}

function uprightLayout(raw: PaddleOcrResponse) {
	const votes = [0, 0, 0, 0]
	let reliable = 0
	for (const line of raw.lines) {
		if (!line.text.trim() || line.confidence < 0.8) continue
		const [first, second, third] = line.box
		const dx = second[0] - first[0]
		const dy = second[1] - first[1]
		const length = Math.hypot(dx, dy)
		const height = Math.hypot(third[0] - second[0], third[1] - second[1])
		// Single glyphs and nearly square boxes provide little directional evidence.
		if (height <= 0 || length < height * 1.5) continue
		reliable++
		const angle = Math.atan2(dy, dx)
		const quarterTurns = Math.round(angle / (Math.PI / 2))
		if (Math.abs(angle - quarterTurns * (Math.PI / 2)) > Math.PI / 18) continue
		votes[((quarterTurns % 4) + 4) % 4]!++
	}
	const strongest = Math.max(...votes)
	const turns = votes.indexOf(strongest)
	// Preserve uncertain or mixed layouts. A vertical heading must not rotate a page.
	if (!turns || strongest < 2 || strongest / reliable < 0.8) return raw
	return {
		...raw,
		width: turns % 2 ? raw.height : raw.width,
		height: turns % 2 ? raw.width : raw.height,
		lines: raw.lines.map(line => ({
			...line,
			// Retry polygons retain the ordered text edge even after the worker maps
			// them back to the original image. Normalize only this parser's layout copy.
			box: line.box.map(([x, y]) =>
				turns === 1
					? [y, raw.width - x]
					: turns === 2
						? [raw.width - x, raw.height - y]
						: [raw.height - y, x]
			) as PaddleOcrLine["box"],
		})),
	}
}

function positioned(line: PaddleOcrLine): PositionedLine {
	const xs = line.box.map(point => point[0])
	const ys = line.box.map(point => point[1])
	const left = Math.min(...xs),
		right = Math.max(...xs),
		top = Math.min(...ys),
		bottom = Math.max(...ys)
	return {
		...line,
		text: line.text.trim(),
		left,
		right,
		top,
		bottom,
		cx: (left + right) / 2,
		cy: (top + bottom) / 2,
		height: Math.max(1, bottom - top),
	}
}

function layoutRows(lines: PositionedLine[]): TextRow[] {
	const rows: TextRow[] = []
	for (const line of [...lines].sort((a, b) => a.cy - b.cy || a.left - b.left)) {
		const row = rows.find(
			candidate =>
				Math.abs(candidate.cy - line.cy) <=
				Math.max(3, Math.min(line.height, candidate.bottom - candidate.top) * 0.65)
		)
		if (row) {
			row.lines.push(line)
			row.top = Math.min(row.top, line.top)
			row.bottom = Math.max(row.bottom, line.bottom)
			row.cy = row.lines.reduce((sum, item) => sum + item.cy, 0) / row.lines.length
		} else {
			rows.push({ lines: [line], top: line.top, bottom: line.bottom, cy: line.cy })
		}
	}
	return rows
		.sort((a, b) => a.cy - b.cy)
		.map(row => ({ ...row, lines: row.lines.sort((a, b) => a.left - b.left) }))
}

/** Embedded PDF text may consist of individual words; preserve the gaps between columns. */
function joinPdfWords(lines: PositionedLine[]) {
	return layoutRows(lines).flatMap(row => {
		const runs: PositionedLine[] = []
		for (const word of row.lines) {
			const previous = runs.at(-1)
			if (
				previous &&
				!/^[:#x✓✔☑]$/i.test(word.text) &&
				!/^[:#x✓✔☑]$/i.test(previous.text) &&
				word.left - previous.right <= Math.max(2, Math.max(previous.height, word.height) * 0.85)
			) {
				previous.text += ` ${word.text}`
				previous.right = word.right
				previous.top = Math.min(previous.top, word.top)
				previous.bottom = Math.max(previous.bottom, word.bottom)
				previous.height = previous.bottom - previous.top
				previous.cx = (previous.left + previous.right) / 2
				previous.cy = (previous.top + previous.bottom) / 2
				previous.confidence = Math.min(previous.confidence, word.confidence)
			} else runs.push({ ...word })
		}
		return runs
	})
}

function escape(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

const prefixPatterns = new Map<string, string>()
const inlinePatterns = new Map<string, RegExp>()
const boundaryPatterns = new Map<string, RegExp>()

function invoiceLabelPattern(label: string) {
	// Printed titles can lose only the space between their fixed invoice words.
	// Keep the remaining label separators and the start-of-line anchor explicit.
	const financialPrefix = /^(less|add|amount) (.+)$/.exec(label)
	if (financialPrefix)
		return `${financialPrefix[1]}[\\s._:/-]+${escape(financialPrefix[2]!).replace(/ /g, "[\\s._/-]+")}`
	return escape(label)
		.replace(/^(sales|service|purchase) invoice(?= |$)/, "$1[\\s._/-]*invoice")
		.replace(/ /g, "[\\s._/-]+")
}

function prefixPattern(label: string) {
	const cached = prefixPatterns.get(label)
	if (cached) return cached
	const pattern = invoiceLabelPattern(label)
	// Invoice forms use both "Invoice No." and "Invoice #", including no space
	// between the hash and the printed identifier.
	const number = /^(.*\binvoice|si) (?:number|no)$/.exec(label)
	const result = number ? `(?:${pattern}|${invoiceLabelPattern(number[1]!)}\\s*#)` : pattern
	prefixPatterns.set(label, result)
	return result
}

function matchesLabel(value: string, label: string) {
	return (
		labelText(value) === label ||
		(value.includes("#") &&
			new RegExp(`^${prefixPattern(label)}\\.?\\s*[:#]?\\s*$`, "i").test(value))
	)
}

function inlineValue(line: string, label: string) {
	if (matchesLabel(line, label)) return ""
	const rate = /^(?:vat(?: amount)?|value added tax|tax amount)$/.test(label)
		? "(?:\\s*\\(?\\d+(?:\\.\\d+)?\\s*%\\)?)?"
		: ""
	// A business name can itself contain "Buyer" or "Supplier"; only treat these bare words
	// as inline labels when the document explicitly separates the label and its value.
	const separator = /^(?:customer|buyer|vendor|seller|supplier)$/.test(label)
		? "(?::|#)"
		: "(?::|#|\\s|(?<=#))"
	const pattern =
		inlinePatterns.get(label) ??
		new RegExp(
			`^${prefixPattern(label)}\\.?(?:\\s*\\([^)]*\\))?${rate}\\s*${separator}\\s*(\\S.*)$`,
			"i"
		)
	inlinePatterns.set(label, pattern)
	const value = pattern.exec(line)?.[1]?.trim() ?? ""
	if (/^(?:vat|total)$/.test(label) && value && !isAmount(value)) return ""
	return /^\([^)]*\)$/.test(value) ? "" : value
}

function cleanValue(value: string, labels: string[]) {
	let result = value.replace(/^[\s:#]+/, "").trim()
	// A Paddle line can contain several metadata fields. Do not copy the next label into this value.
	for (const label of labels) {
		const pattern =
			boundaryPatterns.get(label) ?? new RegExp(`\\s+(?:${prefixPattern(label)})\\s*[:#]`, "i")
		boundaryPatterns.set(label, pattern)
		const boundary = pattern.exec(result)
		if (boundary?.index !== undefined) result = result.slice(0, boundary.index).trim()
	}
	return result
}

function isAmount(value: string) {
	// Keep uncertain OCR glyphs for review, but never accept a date, TIN, or a sentence
	// merely because it starts with a digit (or an I/O mistaken for a digit).
	const number = value.trim().replace(/^(?:PHP|USD|₱|\$)\s*/i, "")
	// Two neighboring amounts are sometimes returned in one box. Spaces are
	// allowed only as complete thousands groups, never stripped to join cells.
	if (
		/\S\s+\S/.test(number) &&
		!/^[-(]?[0-9OIl?]{1,3}(?:\s+[0-9OIl?]{3})+(?:[.,][0-9OIl?]{1,4})?\)?$/.test(number)
	)
		return false
	return (
		/\d/.test(value) &&
		/^(?:(?:PHP|USD|₱|\$)\s*)?[-(]?[0-9OIl?][0-9OIl?,.\s]*\)?$/i.test(value.trim())
	)
}

function isAddress(value: string) {
	return /(?:^\d+[\s,]+|\b(?:street|st\.?|avenue|ave\.?|road|rd\.?|city|philippines|barangay|brgy|building|floor|metro|province)\b)/i.test(
		value
	)
}

function isDate(value: string) {
	const number = "[0-9OIl?]"
	const month =
		"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?"
	return (
		/\d/.test(value) &&
		new RegExp(
			`^(?:${number}{1,4}\\s*[/.-]\\s*${number}{1,2}\\s*[/.-]\\s*${number}{1,4}|${month}[\\s-]+${number}{1,2},?[\\s-]+${number}{2,4}|${number}{1,2}[\\s-]+${month}[\\s-]+${number}{2,4})$`,
			"i"
		).test(value)
	)
}

function isTin(value: string) {
	return /\d/.test(value) && /^[0-9OIl?][0-9OIl?\s-]{7,24}$/i.test(value)
}

const partyDetail =
	/^(?:(?:(?:non[ -]?)?vat\s+(?:reg(?:istered)?\.?\s*)?)?(?:tin(?:\s+(?:no\.?|number))?|tax identification (?:number|no\.?)|tax id)|address)(?=\s|[:#]|$)\s*[:#]?\s*(.*)$/i

function sliceLine(line: PositionedLine, text: string, start: number, end: number): PositionedLine {
	const left = line.left + ((line.right - line.left) * start) / line.text.length
	const right = line.left + ((line.right - line.left) * end) / line.text.length
	return { ...line, text: text.trim(), left, right, cx: (left + right) / 2 }
}

function splitMetadata(line: PositionedLine, labels: string[]) {
	const pattern = new RegExp(
		`(?:^|\\s)(?:${labels.map(prefixPattern).join("|")})\\.?(?:\\s*\\([^)]*\\))?\\s*[:#]`,
		"gi"
	)
	const matches = [...line.text.matchAll(pattern)]
	const starts = matches.map(match => match.index! + (match[0].startsWith(" ") ? 1 : 0))
	// The leading field may use whitespace instead of punctuation. Later fields
	// still need an explicit delimiter so ordinary words in a value remain intact.
	if (starts[0] !== 0 && labels.some(label => inlineValue(line.text, label))) starts.unshift(0)
	if (starts.length < 2 || starts[0] !== 0) return [line]
	return starts.map((start, index) => {
		const end = starts[index + 1] ?? line.text.length
		return sliceLine(line, line.text.slice(start, end), start, end)
	})
}

function findAnchors(lines: PositionedLine[]): PartyAnchor[] {
	const anchors: PartyAnchor[] = []
	for (const line of lines) {
		for (const [party, labels] of [
			["customer", ["bill to", "billed to", "sold to", "customer name", "buyer name"]],
			[
				"vendor",
				["sold by", "supplier name", "vendor name", "seller name", "supplier", "vendor", "seller"],
			],
		] as const) {
			for (const label of labels) {
				const exact = matchesLabel(line.text, label)
				const value = inlineValue(line.text, label)
				if (exact || value) {
					anchors.push({ party, line, inlineName: value })
					break
				}
			}
		}
	}
	return anchors
}

function owner(line: PositionedLine, anchors: PartyAnchor[], width: number, height: number) {
	const candidates = anchors
		.filter(
			anchor =>
				line.cy >= anchor.line.cy - anchor.line.height * 0.5 &&
				line.top - anchor.line.bottom < height * 0.3 &&
				line.left >= anchor.line.left - width * 0.03
		)
		.map(anchor => ({
			anchor,
			distance:
				Math.max(0, line.cy - anchor.line.cy) + Math.abs(line.left - anchor.line.left) * 0.35,
		}))
		.sort((a, b) => a.distance - b.distance)
	if (!candidates.length) return undefined
	if (
		candidates[1] &&
		candidates[1].anchor.party !== candidates[0]!.anchor.party &&
		Math.abs(candidates[1].distance - candidates[0]!.distance) <
			Math.max(line.height, width * 0.015)
	)
		return undefined
	return candidates[0]!.anchor
}

function confidence(lines: PositionedLine[]) {
	return Math.round(Math.min(...lines.map(line => line.confidence)) * 10000) / 100
}

const headerAliases: Record<string, string[]> = {
	"Description": [
		"description",
		"item description",
		"description of goods",
		"description of articles",
		"description of service",
		"description of services",
		"nature of service",
		"nature of services",
		"articles nature of service",
		"articles nature of services",
		"description of articles nature of service",
		"description of goods services",
		"description of goods and services",
		"articles description",
		"desc",
		"particulars",
		"item",
		"product",
		"service",
		"articles",
	],
	"Quantity": ["qty", "quantity", "qty ordered"],
	"Unit": ["unit", "units", "uom", "u m", "u o m", "unit of measure"],
	"Unit price": [
		"unit price",
		"unit cost",
		"unit cost price",
		"unitcost price",
		"unit costprice",
		"unitcostprice",
		"unitprice",
		"unit selling price",
		"selling price",
		"price per unit",
		"price",
		"rate",
		"cost",
	],
	"Amount": ["amount", "line amount", "line total", "total amount", "total"],
	"VAT": ["vat", "tax", "vat amount", "tax amount"],
	"Discount amount": ["discount", "disc", "discount amount", "disc amount"],
	"Discount rate": [
		"discount rate",
		"discount percent",
		"disc rate",
		"disc pct",
		"discount %",
		"disc %",
		"discount (%)",
		"disc (%)",
	],
	"Tax rate": [
		"tax rate",
		"vat rate",
		"tax percent",
		"vat percent",
		"tax %",
		"vat %",
		"tax (%)",
		"vat (%)",
	],
	"Tax treatment": ["tax treatment", "tax classification", "vat classification"],
	"Date": ["date", "transaction date", "work date"],
	"Reference": ["reference", "reference no", "reference number", "ref", "ref no"],
	"Debit": ["debit", "withdrawal", "withdrawals"],
	"Credit": ["credit", "deposit", "deposits"],
	"Balance": ["balance", "running balance"],
	"Hours": ["hours", "regular hours", "overtime hours"],
}

function headerName(text: string) {
	if (/^(?:discount|disc)\s*\(?\s*%\s*\)?$/i.test(text.trim())) return "Discount rate"
	if (/^(?:vat|tax)\s*\(?\s*%\s*\)?$/i.test(text.trim())) return "Tax rate"
	return Object.entries(headerAliases).find(([, names]) => names.includes(labelText(text)))?.[0]
}

function tableHeaders(row: TextRow) {
	const cells: Array<{ name: string; line: PositionedLine }> = []
	for (let index = 0; index < row.lines.length; index++) {
		let line = row.lines[index]!
		let phrase = line.text
		let previous = line
		let matchedThrough = index
		for (
			let nextIndex = index + 1;
			nextIndex < Math.min(row.lines.length, index + 6);
			nextIndex++
		) {
			const next = row.lines[nextIndex]!
			if (next.left - previous.right > Math.max(20, line.height * 1.5)) break
			// Complete neighboring headings are columns unless the gap is small
			// enough to be a word space (e.g. "Unit" + "Price"). Otherwise a
			// real "Discount" column can incorrectly swallow the "Amount" column.
			if (
				headerName(phrase) &&
				headerName(next.text) &&
				next.left - previous.right > Math.max(8, Math.min(previous.height, next.height) * 0.75)
			)
				break
			phrase += ` ${next.text}`
			if (headerName(phrase)) {
				line = {
					...line,
					text: phrase,
					right: next.right,
					cx: (line.left + next.right) / 2,
					confidence: Math.min(line.confidence, next.confidence),
				}
				matchedThrough = nextIndex
			}
			previous = next
		}
		index = matchedThrough
		const name = headerName(line.text)
		if (name) {
			cells.push({ name, line })
			continue
		}
		// Some recognizers return the complete heading row in one box. Only split when
		// every word is a known column heading; ordinary invoice text is not a header.
		const aliases = Object.values(headerAliases)
			.flat()
			.sort((a, b) => b.length - a.length)
		const pattern = new RegExp(`(?:${aliases.map(prefixPattern).join("|")})(?=$|[\\s|:/])`, "gi")
		const matches = [...line.text.matchAll(pattern)]
		let end = 0
		const complete = matches.every(match => {
			const gap = line.text.slice(end, match.index)
			end = match.index! + match[0].length
			return /^[\s|:/-]*$/.test(gap)
		})
		if (matches.length < 2 || !complete || !/^[\s|:/-]*$/.test(line.text.slice(end))) continue
		for (const match of matches) {
			cells.push({
				name: headerName(match[0])!,
				line: sliceLine(line, match[0], match.index!, match.index! + match[0].length),
			})
		}
	}
	return cells
}

function stackedHeader(row: TextRow, next?: TextRow) {
	if (!next || next.top - row.bottom > Math.max(12, (row.bottom - row.top) * 1.25)) return undefined
	const merged = [...row.lines]
	let combinations = 0
	for (const lower of next.lines) {
		const index = merged.findIndex(upper => {
			const tolerance = Math.max(upper.height, lower.height) * 1.5
			const aligned =
				Math.abs(upper.left - lower.left) <= tolerance || Math.abs(upper.cx - lower.cx) <= tolerance
			return aligned && headerName(`${upper.text} ${lower.text}`)
		})
		if (index < 0) return undefined
		const upper = merged[index]!
		merged[index] = {
			...upper,
			text: `${upper.text} ${lower.text}`,
			left: Math.min(upper.left, lower.left),
			right: Math.max(upper.right, lower.right),
			cx: (Math.min(upper.left, lower.left) + Math.max(upper.right, lower.right)) / 2,
			confidence: Math.min(upper.confidence, lower.confidence),
		}
		combinations++
	}
	return combinations ? { ...row, lines: merged, bottom: next.bottom } : undefined
}

function tableFooter(row: TextRow) {
	const financial = invoiceDefinitions.filter(definition =>
		/amount|sales|vat|subtotal|discount|withholding/.test(definition.key)
	)
	return row.lines.some(line => {
		if (
			/^(?:payment terms|terms|received by|prepared by|approved by|signature|thank you)(?:\s*[:.]|$)/i.test(
				line.text
			)
		)
			return true
		return financial.some(definition =>
			definition.labels.some(
				label => labelText(line.text) === label || isAmount(inlineValue(line.text, label))
			)
		)
	})
}

type TableHeader = Array<{ name: string; line: PositionedLine }>
const numericTableHeaders = new Set([
	"Quantity",
	"Unit price",
	"Amount",
	"VAT",
	"Discount amount",
	"Discount rate",
	"Tax rate",
	"Debit",
	"Credit",
	"Balance",
	"Hours",
])
// Preserve the recognized string, including uncertain O/0 characters, for review.
const tableNumber = "(?:(?:PHP|USD|₱|\\$)\\s*)?[-(]?[0-9OIl?][0-9OIl?,.]*\\)?%?"

function mergedTableRow(row: TextRow, header: TableHeader) {
	if (row.lines.length !== 1 || header.length < 3) return undefined
	const line = row.lines[0]!
	if (
		line.left > header[0]!.line.cx + line.height ||
		line.right < header.at(-1)!.line.cx - line.height
	)
		return undefined
	// Explicit separators supply cell boundaries without estimating character widths.
	const delimited = line.text.split(/\s*[|\t]\s*/)
	if (
		delimited.length === header.length &&
		header.every(
			(cell, index) =>
				!numericTableHeaders.has(cell.name) ||
				!delimited[index]!.trim() ||
				isAmount(delimited[index]!)
		)
	)
		return delimited
	if (
		!header.some(cell => cell.name === "Description") ||
		header.filter(cell => numericTableHeaders.has(cell.name)).length < 2 ||
		header.some(
			cell => !numericTableHeaders.has(cell.name) && !["Description", "Unit"].includes(cell.name)
		)
	)
		return undefined
	const pattern = header.map(cell => {
		if (cell.name === "Description") return "(.+?\\S|\\S)"
		if (cell.name === "Unit") return "([a-z][a-z.\\/-]{0,20})"
		return `(${tableNumber})`
	})
	const match = new RegExp(`^${pattern.join("\\s+")}$`, "i").exec(line.text.trim())
	return match?.slice(1)
}

function splitNumericCells(line: PositionedLine, header: TableHeader) {
	// A complete grouped amount such as "1 771 113" cannot safely become
	// three separate quantity/price/amount cells merely because its box is wide.
	if (isAmount(line.text)) return undefined
	const matches = [...line.text.matchAll(new RegExp(tableNumber, "gi"))]
	if (matches.length < 2) return undefined
	let end = 0
	for (const match of matches) {
		if (!/^[\s|;]*$/.test(line.text.slice(end, match.index))) return undefined
		end = match.index! + match[0].length
	}
	if (!/^[\s|;]*$/.test(line.text.slice(end))) return undefined
	const covered = header
		.map((cell, index) => ({ ...cell, index }))
		.filter(
			cell => cell.line.cx >= line.left - line.height && cell.line.cx <= line.right + line.height
		)
	if (
		covered.length !== matches.length ||
		covered.some(cell => !numericTableHeaders.has(cell.name))
	)
		return undefined
	return covered.map((cell, index) => ({ column: cell.index, text: matches[index]![0].trim() }))
}

function ambiguousNumericCell(line: PositionedLine, header: TableHeader) {
	return (
		isAmount(line.text) &&
		header.filter(
			cell =>
				numericTableHeaders.has(cell.name) &&
				cell.line.cx >= line.left &&
				cell.line.cx <= line.right
		).length > 1
	)
}

function tableCells(row: TextRow, header: TableHeader, warnings?: Set<string>) {
	const merged = mergedTableRow(row, header)
	if (merged) return merged
	const boundaries = header
		.slice(1)
		.map((cell, index) => (cell.line.cx + header[index]!.line.cx) / 2)
	const values = Array.from({ length: header.length }, () => [] as string[])
	for (const line of row.lines) {
		const split = splitNumericCells(line, header)
		if (split) {
			for (const cell of split) values[cell.column]!.push(cell.text)
			continue
		}
		if (ambiguousNumericCell(line, header)) {
			warnings?.add(
				"A recognized number spans multiple line-item columns. Review the original quantities, unit prices, and amounts; the ambiguous cells were left empty."
			)
			continue
		}
		// Descriptions commonly extend across most of the table. Their left edge belongs
		// to the description column even when the box centre falls under a numeric header.
		const position = isAmount(line.text)
			? line.cx
			: line.left + Math.min(line.height, (line.right - line.left) / 2)
		const column = boundaries.findIndex(boundary => position < boundary)
		values[column < 0 ? header.length - 1 : column]!.push(line.text)
	}
	return values.map(value => value.join(" "))
}

function reviewTableAmounts(table: OcrTable, warnings: Set<string>) {
	const index = (name: string) => table.headers.indexOf(name)
	const quantity = index("Quantity"),
		price = index("Unit price"),
		amount = index("Amount")
	const number = (text: string | undefined) => {
		const match = /^(?:(?:PHP|USD|₱|\$)\s*)?(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?)$/i.exec(
			text?.trim() ?? ""
		)
		return match ? Number(match[1]!.replace(/,/g, "")) : null
	}
	for (const row of table.rows) {
		if ([quantity, price, amount].some(column => column >= 0 && !row[column]?.trim()))
			warnings.add(
				"Some line-item cells are incomplete. Review quantities, unit prices, and amounts against the original before using these values."
			)
		for (const [column, cell] of row.entries()) {
			if (
				numericTableHeaders.has(table.headers[column]!) &&
				/[OIl?]/.test(cell.replace(/PHP|USD/gi, ""))
			)
				warnings.add(
					"Some numeric line-item cells contain ambiguous characters. Verify quantities, prices, discounts, taxes, and amounts against the original."
				)
			if (["VAT", "Discount amount"].includes(table.headers[column]!) && /%\s*$/.test(cell))
				warnings.add(
					"A line-item percentage was recognized under an amount column. Confirm its rate or amount before using these values."
				)
		}
		if (quantity < 0 || price < 0 || amount < 0) continue
		const qty = number(row[quantity]),
			unitPrice = number(row[price]),
			lineAmount = number(row[amount])
		if (qty === null || unitPrice === null || lineAmount === null) continue
		// A tax/discount column can change the meaning of the printed amount.
		// Do not choose an inclusive/exclusive basis or invent a missing rate.
		if (
			table.headers.some(name =>
				["VAT", "Tax rate", "Tax treatment", "Discount amount", "Discount rate"].includes(name)
			)
		)
			continue
		if (
			qty > 0 &&
			unitPrice >= 0 &&
			lineAmount >= 0 &&
			Math.abs(qty * unitPrice - lineAmount) > 0.02
		)
			warnings.add(
				"The line-item amount does not match its recognized quantity and unit price. Review the original before using these values."
			)
	}
}

function invoiceHeadingKind(text: string) {
	return /^(sales|service)[\s._/-]*invoice(?:$|\s*(?:(?:no\.?|number)(?=\s|[:#.]|$)|#))/i
		.exec(text.trim())?.[1]
		?.toLowerCase()
}

function parseTables(
	rows: TextRow[],
	documentType: SourceDocumentOcrType,
	warnings: Set<string>,
	pdfWords = false
) {
	const tables: OcrTable[] = []
	const consumed = new Set<PositionedLine>()
	for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
		let headerRow = rows[rowIndex]!
		let headerEnd = rowIndex
		for (let count = 0; count < 2; count++) {
			const stacked = stackedHeader(headerRow, rows[headerEnd + 1])
			if (!stacked) break
			headerRow = stacked
			headerEnd++
		}
		const header = tableHeaders(headerRow)
		if (pdfWords && header.length) {
			for (let index = headerEnd + 1; index <= rowIndex + 3 && rows[index]; index++) {
				const next = rows[index]!
				if (next.top - rows[headerEnd]!.bottom > Math.max(12, (next.bottom - next.top) * 1.5)) break
				const cells = tableHeaders(next)
				if (!cells.length) break
				for (const cell of cells) {
					const duplicate = header.find(
						existing =>
							existing.name === cell.name &&
							Math.abs(existing.line.cx - cell.line.cx) <
								Math.max(existing.line.height, cell.line.height) * 2
					)
					if (!duplicate) header.push(cell)
				}
				headerEnd = index
			}
			header.sort((a, b) => a.line.left - b.line.left)
		}
		const names = header.map(cell => cell.name)
		const invoiceTable =
			names.includes("Description") &&
			names.some(name => ["Quantity", "Unit price", "Amount"].includes(name))
		const bankTable =
			documentType === "bank-statements" &&
			names.includes("Date") &&
			names.some(name => ["Debit", "Credit", "Balance"].includes(name))
		const timeTable =
			documentType === "time-sheets" && names.includes("Date") && names.includes("Hours")
		if (
			header.length < 2 ||
			(!invoiceTable && !bankTable && !timeTable) ||
			new Set(names).size !== names.length
		)
			continue
		for (let index = rowIndex; index <= headerEnd; index++)
			rows[index]!.lines.forEach(line => consumed.add(line))
		rowIndex = headerEnd
		const table: OcrTable = { headers: names, rows: [] }
		let previousBottom = headerRow.bottom
		let pendingDescription = ""
		for (let index = rowIndex + 1; index < rows.length && table.rows.length < 200; index++) {
			const row = rows[index]!
			if (tableFooter(row)) break
			if (row.top - previousBottom > Math.max(80, (row.bottom - row.top) * 8)) break
			// An item named "Service" and its UOM "unit" are legitimate data.
			// A repeated heading must not contain the row's numeric values.
			if (tableHeaders(row).length >= 2 && !row.lines.some(line => isAmount(line.text))) break
			const cells = tableCells(row, header, warnings)
			for (const line of row.lines) {
				consumed.add(line)
				if (line.confidence < 0.8)
					warnings.add(
						"Some line-item text has low recognition confidence. Verify descriptions, quantities, unit prices, and amounts against the original."
					)
			}
			const description = names.indexOf("Description")
			if (
				description >= 0 &&
				cells[description] &&
				row.lines.some(line => ambiguousNumericCell(line, header))
			) {
				if (pendingDescription) cells[description] = `${pendingDescription} ${cells[description]}`
				pendingDescription = ""
				table.rows.push(cells)
				previousBottom = row.bottom
				continue
			}
			if (cells.filter(Boolean).length < 2) {
				if (description >= 0 && cells[description]) {
					const next = rows[index + 1]
					const nextCells = next && !tableFooter(next) ? tableCells(next, header) : undefined
					const precedesValues =
						next &&
						next.top - row.bottom < (row.bottom - row.top) * 2 &&
						!nextCells?.[description] &&
						nextCells?.some((value, column) => column !== description && isAmount(value))
					if (precedesValues || !table.rows.length) {
						pendingDescription = [pendingDescription, cells[description]].filter(Boolean).join(" ")
					} else if (row.top - previousBottom < (row.bottom - row.top) * 2) {
						table.rows.at(-1)![description] += ` ${cells[description]}`
					} else break
					previousBottom = row.bottom
					continue
				}
				if (!pendingDescription) break
			}
			if (pendingDescription && description >= 0) {
				cells[description] = [pendingDescription, cells[description]].filter(Boolean).join(" ")
				pendingDescription = ""
			}
			table.rows.push(cells)
			previousBottom = row.bottom
		}
		if (table.rows.length) {
			if (invoiceTable) reviewTableAmounts(table, warnings)
			tables.push(table)
		}
	}
	// Keep an unlabelled grid available for review, without assigning invoice semantics to its columns.
	if (!tables.length) {
		const plausible = rows.filter(
			row =>
				row.lines.length >= 3 &&
				row.lines.filter(line => /^(?:(?:PHP|USD|₱|\$)\s*)?-?\d[\d,.]*$/i.test(line.text)).length >=
					2 &&
				row.lines.some(line => /[a-z]/i.test(line.text)) &&
				!row.lines.some(line => /[:#]/.test(line.text))
		)
		for (let index = 0; index < plausible.length; index++) {
			const first = plausible[index]!
			const matching = [first]
			for (let next = index + 1; next < plausible.length; next++) {
				const row = plausible[next]!
				if (
					row.lines.length !== first.lines.length ||
					row.top - matching.at(-1)!.bottom > Math.max(80, (row.bottom - row.top) * 8) ||
					row.lines.some(
						(line, column) =>
							Math.abs(line.cx - first.lines[column]!.cx) > Math.max(25, line.height * 2)
					)
				)
					break
				matching.push(row)
			}
			if (matching.length >= 2) {
				tables.push({
					headers: first.lines.map((_, column) => `Column ${column + 1}`),
					rows: matching.map(row => row.lines.map(line => line.text)),
				})
				matching.forEach(row => row.lines.forEach(line => consumed.add(line)))
				warnings.add(
					"An unlabelled table was retained for review. Column meanings and line items must be entered manually."
				)
				break
			}
		}
	}
	return { tables, consumed }
}

/** Convert recognized text and its measured layout into reviewable, non-inferred invoice fields. */
export function parsePaddleOcrResult(
	raw: PaddleOcrResponse,
	documentType: SourceDocumentOcrType
): ParsedPaddleOcrResult {
	const layout = uprightLayout(raw)
	const originalLines = layout.lines.filter(line => line.text.trim()).map(positioned)
	const recognizedLines =
		raw.extractionMethod === "pdf-text" ? joinPdfWords(originalLines) : originalLines
	const warnings = new Set(raw.warnings)
	const definitions =
		documentType === "invoices" || documentType === "purchase-invoices"
			? invoiceDefinitions
			: otherDefinitions[documentType]
	const labels = definitions
		.flatMap(definition => definition.labels)
		.sort((a, b) => b.length - a.length)
	const metadataLabels = [...labels, "vat reg tin", "tin", "address"]
	const lines = recognizedLines.flatMap(line => splitMetadata(line, metadataLabels))
	const rows = layoutRows(lines)
	const isLabel = (value: string) =>
		labels.some(label => matchesLabel(value, label)) ||
		/^(?:tin|tax identification (?:number|no)|tax id|address|sold by|bill to|sold to)$/i.test(
			labelText(value)
		)
	const lowerValueLines = (first: PositionedLine) => {
		const row = rows.find(item => item.lines.includes(first))!
		const result = [first]
		for (const sibling of row.lines.slice(row.lines.indexOf(first) + 1)) {
			const previous = result.at(-1)!
			if (
				sibling.left - previous.right > Math.max(previous.height, sibling.height) * 1.5 ||
				isLabel(sibling.text) ||
				labels.some(known => inlineValue(sibling.text, known))
			)
				break
			result.push(sibling)
		}
		return result
	}
	const { tables, consumed } = parseTables(
		rows,
		documentType,
		warnings,
		raw.extractionMethod === "pdf-text"
	)
	const longestLabels = new Map(
		lines.map(line => [
			line,
			labels.find(label => matchesLabel(line.text, label) || inlineValue(line.text, label)),
		])
	)
	const financialAnchors = lines.filter(line => {
		const label = longestLabels.get(line)
		return (
			!consumed.has(line) &&
			label &&
			definitions.some(
				definition =>
					/amount|sales|vat|subtotal|discount|withholding/.test(definition.key) &&
					definition.labels.includes(label)
			)
		)
	})
	const financialAnnotation = (value: string) =>
		/^(?:\(?\s*vat\s+(?:inclusive|exclusive)\s*\)?|\[[^\]]*\]|\([^)]*\))$/i.test(value.trim())
	const ownsFinancialValue = (label: PositionedLine, value: PositionedLine, below = false) => {
		const adjacent = financialAnchors
			.filter(
				anchor =>
					value.left >= anchor.right - 2 &&
					Math.abs(value.cy - anchor.cy) <= Math.max(value.height, anchor.height) * 0.8
			)
			.sort((a, b) => Math.abs(value.cy - a.cy) - Math.abs(value.cy - b.cy))
		if (adjacent.length) {
			const closest = adjacent[0]!
			if (
				lines.some(
					other =>
						other !== closest &&
						other !== value &&
						!consumed.has(other) &&
						!isAmount(other.text) &&
						!financialAnnotation(other.text) &&
						other.left >= closest.left - closest.height &&
						other.right <= value.left + value.height &&
						Math.abs(other.cy - value.cy) + Math.min(other.height, closest.height) * 0.25 <
							Math.abs(closest.cy - value.cy)
				)
			) {
				warnings.add(
					"A financial amount is beside unreadable or unrecognized text. Review the source before using that amount."
				)
				return false
			}
			const contenders = adjacent.filter(
				anchor =>
					Math.abs(value.cy - anchor.cy) - Math.abs(value.cy - closest.cy) <=
					Math.min(value.height, anchor.height, closest.height) * 0.25
			)
			if (
				contenders.some(
					anchor => Math.abs(anchor.cy - closest.cy) > Math.min(anchor.height, closest.height) * 0.6
				)
			) {
				warnings.add(
					"Multiple values or labels could match a financial summary amount. Review the source; ambiguous amounts were left empty."
				)
				return false
			}
			// On the same baseline, a preceding label in another summary column
			// cannot borrow a value past the closer label to its right.
			return contenders.sort((a, b) => b.right - a.right)[0] === label
		}
		if (!below) return false
		if (
			lines.some(
				other =>
					other !== label &&
					other !== value &&
					!consumed.has(other) &&
					other.top >= label.bottom - 2 &&
					other.bottom <= value.top + 2 &&
					other.right >= Math.min(label.left, value.left) &&
					other.left <= Math.max(label.right, value.right) &&
					!isAmount(other.text) &&
					!financialAnnotation(other.text)
			)
		)
			return false
		const above = financialAnchors
			.filter(
				anchor =>
					anchor.bottom <= value.top + 2 &&
					value.left >= anchor.left - anchor.height &&
					value.top - anchor.bottom <= Math.max(anchor.height * 2.5, layout.height * 0.035)
			)
			.sort((a, b) => b.top - a.top || b.right - a.right)
		return above[0] === label
	}
	const candidates = new Map<string, Candidate[]>()
	const add = (key: string, value: string, sources: PositionedLine[], priority: number) => {
		const clean = cleanValue(value, metadataLabels)
		if (!clean || isLabel(clean)) return
		const money =
			key.includes("amount") ||
			key.includes("sales") ||
			key.includes("hours") ||
			[
				"subtotal",
				"less_vat",
				"sc_pwd_discount",
				"withholding_tax",
				"additional_vat",
				"debit",
				"credit",
				"balance",
			].includes(key)
		if (money && !isAmount(clean)) {
			warnings.add(
				`The value beside ${key.replace(/_/g, " ")} could not be identified as an amount. Enter it during review.`
			)
			return
		}
		if (key.endsWith("_name") && (!/[a-z]/i.test(clean) || isAddress(clean))) return
		if (["document_date", "due_date"].includes(key) && !isDate(clean)) return
		if (key.endsWith("_tin") && !isTin(clean)) return
		const items = candidates.get(key) ?? []
		items.push({ value: clean, confidence: confidence(sources), priority })
		candidates.set(key, items)
	}
	const anchors = findAnchors(lines)
	if (documentType === "invoices" || documentType === "purchase-invoices") {
		const headings = lines.filter(
			line =>
				/^(?:(?:sales|service|purchase|commercial|vat|non vat)\s+)?invoice$/.test(
					labelText(line.text)
				) || Boolean(invoiceHeadingKind(line.text))
		)
		for (const title of lines.filter(line => /^(sales|service)$/.test(labelText(line.text)))) {
			const invoice = headings.find(
				line =>
					labelText(line.text) === "invoice" &&
					line.top >= title.bottom - 2 &&
					line.top - title.bottom < Math.max(title.height, line.height) * 1.5 &&
					title.left < line.right &&
					title.right > line.left
			)
			if (invoice)
				headings.push({
					...invoice,
					text: `${title.text} INVOICE`,
					top: title.top,
					height: invoice.bottom - title.top,
					confidence: Math.min(title.confidence, invoice.confidence),
				})
		}
		for (const heading of headings) {
			const kind = invoiceHeadingKind(heading.text)
			if (kind && heading.top < layout.height * 0.5)
				add("invoice_document_type", `${kind}_invoice`, [heading], 100)
		}
		const markedMethods = new Map<string, PositionedLine[]>()
		for (const label of lines.filter(line => /^(cash|charge)(?:\s+sales)?$/i.test(line.text))) {
			const marks = lines.filter(
				mark =>
					/^[x✓✔☑]$/i.test(mark.text) &&
					mark.right <= label.left &&
					label.left - mark.right <= label.height * 2 &&
					Math.abs(mark.cy - label.cy) <= label.height * 0.6
			)
			if (marks.length === 1)
				markedMethods.set(label.text.toLowerCase().startsWith("cash") ? "cash" : "charge", [
					label,
					marks[0]!,
				])
		}
		if (markedMethods.size === 1) {
			const [method, sources] = [...markedMethods][0]!
			add("payment_method", method, sources, 150)
		} else if (markedMethods.size > 1)
			warnings.add(
				"Both cash and charge are marked. Select the correct payment method during review."
			)
		for (const heading of headings) {
			for (const nearby of lines.filter(
				line =>
					line !== heading &&
					Math.abs(line.cy - heading.cy) <= Math.max(heading.height * 1.5, layout.height * 0.04)
			)) {
				const number = /^(?:no\.?|number|#)\s*[:#.]?\s*(\S.*)$/i.exec(nearby.text)?.[1]
				if (number) add("invoice_number", number, [heading, nearby], 90)
			}
		}
		if (!anchors.some(anchor => anchor.party === "vendor") && headings.length) {
			const merchantBottom = Math.min(
				...headings.map(line => line.bottom),
				...anchors.filter(anchor => anchor.party === "customer").map(anchor => anchor.line.top)
			)
			const merchantHeader = lines.filter(
				line => line.bottom < merchantBottom && line.left < layout.width * 0.6
			)
			const headerNames = layoutRows(
				merchantHeader.filter(
					line =>
						/[a-z]/i.test(line.text) &&
						!isAddress(line.text) &&
						!/^(?:tel|phone|email|www\.|https?:|(?:non[ -]?)?vat\b|tin\b)/i.test(line.text) &&
						!isLabel(line.text) &&
						!labels.some(label => inlineValue(line.text, label))
				)
			).map(row => ({ ...row, text: row.lines.map(line => line.text).join(" ") }))
			const corporateNames = headerNames.filter(row =>
				/\b(?:inc\.?|corporation|corp\.?|company|co\.?|ltd\.?|services|trading|enterprises)\b/i.test(
					row.text
				)
			)
			const supportedHeader =
				headerNames.length === 1 &&
				merchantHeader.some(line => line.top > headerNames[0]!.bottom && isAddress(line.text)) &&
				merchantHeader.some(line => {
					const detail = partyDetail.exec(line.text)
					return line.top > headerNames[0]!.bottom && detail && isTin(detail[1] ?? "")
				})
			const uniqueCorporateNames = [
				...new Map(corporateNames.map(row => [normalized(row.text), row])).values(),
			]
			const merchantRows = uniqueCorporateNames.length
				? uniqueCorporateNames
				: supportedHeader
					? headerNames
					: []
			if (merchantRows.length === 1) {
				const row = merchantRows[0]!
				const first = row.lines[0]!
				const right = Math.max(...row.lines.map(line => line.right))
				const merchant: PositionedLine = {
					...first,
					text: row.text,
					right,
					cx: (first.left + right) / 2,
					top: row.top,
					bottom: row.bottom,
					cy: row.cy,
					height: row.bottom - row.top,
					confidence: Math.min(...row.lines.map(line => line.confidence)),
				}
				anchors.push({ party: "vendor", line: merchant, inlineName: merchant.text })
				add("vendor_name", merchant.text, row.lines, 55)
			}
		}
	}
	for (const definition of definitions) {
		for (const line of lines) {
			if (consumed.has(line)) continue
			const longestLabel = longestLabels.get(line)
			for (const label of [...definition.labels].sort((a, b) => b.length - a.length)) {
				if (label !== longestLabel) continue
				const inline = inlineValue(line.text, label)
				if (inline) {
					add(definition.key, inline, [line], label.length + 100)
					break
				}
				if (!matchesLabel(line.text, label)) continue
				const row = rows.find(item => item.lines.includes(line))!
				const monetary = /amount|sales|vat|subtotal|discount|withholding/.test(definition.key)
				const following: PositionedLine[] = []
				for (const sibling of row.lines.filter(
					item => item.left >= line.right - 2 && item !== line
				)) {
					if (
						/amount|sales|vat|subtotal|discount|withholding/.test(definition.key) &&
						following.some(item => isAmount(item.text))
					)
						break
					if (isLabel(sibling.text) || labels.some(known => inlineValue(sibling.text, known))) break
					following.push(sibling)
				}
				if (
					monetary &&
					following.length &&
					!following.some(item => isAmount(item.text) && ownsFinancialValue(line, item))
				)
					following.length = 0
				if (
					!following.length &&
					/amount|sales|vat|subtotal|discount|withholding/.test(definition.key)
				) {
					const nearby = lines
						.filter(
							item =>
								item.left >= line.right &&
								isAmount(item.text) &&
								!consumed.has(item) &&
								ownsFinancialValue(line, item) &&
								Math.abs(item.cy - line.cy) <= Math.max(item.height, line.height) * 0.9
						)
						.sort((a, b) => a.left - b.left)[0]
					if (nearby) following.push(nearby)
				}
				if (following.length)
					add(
						definition.key,
						following.map(item => item.text).join(" "),
						[line, ...following],
						label.length + 100
					)
				else {
					const nextLabelTop = Math.min(
						Infinity,
						...lines
							.filter(
								item =>
									item.top >= line.bottom - 2 &&
									(monetary ||
										Math.abs(item.left - line.left) <
											Math.max(line.height * 2, layout.width * 0.025)) &&
									(isLabel(item.text) || labels.some(known => inlineValue(item.text, known)))
							)
							.map(item => item.top)
					)
					const lower = lines
						.filter(
							item =>
								item.top >= line.bottom - 2 &&
								item.top < nextLabelTop &&
								item.top - line.bottom <= Math.max(line.height * 2.5, layout.height * 0.035) &&
								(monetary
									? item.left >= line.left - line.height && isAmount(item.text)
									: Math.abs(item.left - line.left) <
										Math.max(line.height * 2, layout.width * 0.025)) &&
								!isLabel(item.text) &&
								!consumed.has(item) &&
								(!monetary || ownsFinancialValue(line, item, true))
						)
						.sort(
							(a, b) => a.top - b.top || Math.abs(a.left - line.left) - Math.abs(b.left - line.left)
						)
					if (lower[0]) {
						const values = lowerValueLines(lower[0])
						add(
							definition.key,
							values.map(item => item.text).join(" "),
							[line, ...values],
							label.length + 80
						)
					}
				}
				break
			}
		}
	}
	if (
		documentType === "invoices" ||
		documentType === "purchase-invoices" ||
		documentType === "receipts"
	) {
		for (const line of lines) {
			if (consumed.has(line)) continue
			const detail = partyDetail.exec(line.text)
			if (!detail) continue
			const key = /^address\b/i.test(line.text) ? "address" : "tin"
			const anchor = owner(line, anchors, layout.width, layout.height)
			if (!anchor) {
				if (key === "tin")
					warnings.add(
						"A TIN could not be assigned confidently to the customer or supplier. Check the party details against the original."
					)
				continue
			}
			const row = rows.find(item => item.lines.includes(line))!
			const first = row.lines.find(
				item =>
					item.left >= line.right &&
					!isLabel(item.text) &&
					!labels.some(label => inlineValue(item.text, label))
			)
			const valueLines = detail[1]?.trim() || !first ? [] : lowerValueLines(first)
			const value = detail[1]?.trim() || valueLines.map(item => item.text).join(" ")
			add(`${anchor.party}_${key}`, value, [line, ...valueLines], 70)
		}
		for (const anchor of anchors) {
			const related = lines
				.filter(
					line =>
						line.top > anchor.line.bottom &&
						owner(line, anchors, layout.width, layout.height) === anchor &&
						!consumed.has(line) &&
						!partyDetail.test(line.text) &&
						!isLabel(line.text) &&
						!labels.some(label => inlineValue(line.text, label)) &&
						line.left < anchor.line.left + layout.width * 0.45
				)
				.sort((a, b) => a.top - b.top || a.left - b.left)
			const relatedRows = layoutRows(related).map(row => ({
				...row,
				text: row.lines.map(line => line.text).join(" "),
			}))
			const name = anchor.inlineName
				? undefined
				: relatedRows.find(
						row =>
							row.top - anchor.line.bottom < layout.height * 0.07 &&
							/[a-z]/i.test(row.text) &&
							!isAddress(row.text)
					)
			if (name) add(`${anchor.party}_name`, name.text, [anchor.line, ...name.lines], 60)
			const address: typeof relatedRows = []
			for (const row of relatedRows) {
				if (row.top <= (name?.bottom ?? anchor.line.bottom) || !/[a-z]/i.test(row.text)) continue
				const previous = address.at(-1)
				if (
					isAddress(row.text) ||
					(previous &&
						row.top - previous.bottom < (row.bottom - row.top) * 2 &&
						Math.abs(row.lines[0]!.left - previous.lines[0]!.left) < layout.width * 0.025)
				)
					address.push(row)
				else if (previous) break
			}
			if (address.length)
				add(
					`${anchor.party}_address`,
					address.map(row => row.text).join(" "),
					[anchor.line, ...address.flatMap(row => row.lines)],
					60
				)
		}
	}
	const fields: Record<string, OcrField> = {}
	const allowed = new Set(definitions.map(definition => definition.key))
	for (const [key, items] of candidates) {
		if (!allowed.has(key)) continue
		const priority = Math.max(...items.map(item => item.priority))
		const preferred = items.filter(item => item.priority === priority)
		if (new Set(preferred.map(item => normalized(item.value))).size > 1) {
			warnings.add(
				`Multiple values were found for ${key.replace(/_/g, " ")}. Choose the correct value during review.`
			)
			continue
		}
		const best = preferred.sort((a, b) => b.confidence - a.confidence)[0]!
		fields[key] = { value: best.value, confidence: best.confidence, source: "text" }
	}
	const lowConfidence = Object.entries(fields).filter(([, value]) => (value.confidence ?? 0) < 80)
	if (lowConfidence.length)
		warnings.add(
			`Review low-confidence fields: ${lowConfidence.map(([key]) => key.replace(/_/g, " ")).join(", ")}.`
		)
	if (!Object.keys(fields).length)
		warnings.add(
			"No structured fields were identified. Review the extracted text and enter the required fields manually."
		)
	warnings.add(
		"Review recognized names, dates, TINs, quantities, and amounts against the original before applying the scan. Handwriting recognition may be incomplete."
	)
	const scores = Object.values(fields)
		.map(item => item.confidence!)
		.filter(Number.isFinite)
	return {
		fields,
		tables,
		extractedText: layoutRows(recognizedLines)
			.map(row => row.lines.map(line => line.text).join(" "))
			.join("\n"),
		overallConfidence: scores.length
			? scores.reduce((sum, score) => sum + score, 0) / scores.length
			: lines.length
				? lines.reduce((sum, line) => sum + line.confidence * 100, 0) / lines.length
				: 0,
		warnings: [...warnings],
	}
}
