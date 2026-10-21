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
	{
		key: "invoice_number",
		labels: [
			"supplier invoice number",
			"supplier invoice no",
			"sales invoice number",
			"sales invoice no",
			"purchase invoice number",
			"purchase invoice no",
			"invoice number",
			"invoice no",
			"invoice id",
		],
	},
	{
		key: "document_date",
		labels: ["supplier invoice date", "invoice date", "document date", "date"],
	},
	{
		key: "customer_name",
		labels: ["customer name", "buyer name", "sold to", "bill to", "billed to", "customer", "buyer"],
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
	{ key: "description", labels: ["invoice description", "transaction description"] },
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
	{ key: "withholding_tax", labels: ["less withholding tax", "withholding tax", "tax withheld"] },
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

function escape(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function prefixPattern(label: string) {
	return escape(label).replace(/ /g, "[\\s._/-]+")
}

function inlineValue(line: string, label: string) {
	if (labelText(line) === label) return ""
	const rate = /^(?:vat(?: amount)?|value added tax|tax amount)$/.test(label)
		? "(?:\\s*\\(?\\d+(?:\\.\\d+)?\\s*%\\)?)?"
		: ""
	// A business name can itself contain "Buyer" or "Supplier"; only treat these bare words
	// as inline labels when the document explicitly separates the label and its value.
	const separator = /^(?:customer|buyer|vendor|seller|supplier)$/.test(label)
		? "(?::|#)"
		: "(?::|#|\\s)"
	const pattern = new RegExp(
		`^${prefixPattern(label)}\\.?(?:\\s*\\([^)]*\\))?${rate}\\s*${separator}\\s*(\\S.*)$`,
		"i"
	)
	const value = pattern.exec(line)?.[1]?.trim() ?? ""
	return /^\([^)]*\)$/.test(value) ? "" : value
}

function cleanValue(value: string, labels: string[]) {
	let result = value.replace(/^[\s:#]+/, "").trim()
	// A Paddle line can contain several metadata fields. Do not copy the next label into this value.
	for (const label of labels) {
		const boundary = new RegExp(`\\s+(?:${prefixPattern(label)})\\s*[:#]`, "i").exec(result)
		if (boundary?.index !== undefined) result = result.slice(0, boundary.index).trim()
	}
	return result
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
				const exact = labelText(line.text) === label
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

function headerName(text: string) {
	const name = normalized(text)
	const aliases: Record<string, string[]> = {
		"Description": [
			"description",
			"item description",
			"description of goods",
			"particulars",
			"item",
			"product",
			"service",
			"articles",
		],
		"Quantity": ["qty", "quantity", "qty ordered"],
		"Unit": ["unit", "uom", "unit of measure"],
		"Unit price": ["unit price", "unit cost", "price", "rate", "cost"],
		"Amount": ["amount", "line amount", "line total", "total amount", "total"],
		"VAT": ["vat", "tax", "vat amount", "tax amount"],
		"Date": ["date", "transaction date", "work date"],
		"Reference": ["reference", "reference no", "reference number", "ref", "ref no"],
		"Debit": ["debit", "withdrawal", "withdrawals"],
		"Credit": ["credit", "deposit", "deposits"],
		"Balance": ["balance", "running balance"],
		"Hours": ["hours", "regular hours", "overtime hours"],
	}
	return Object.entries(aliases).find(([, names]) => names.includes(name))?.[0]
}

function tableHeaders(row: TextRow) {
	const cells: Array<{ name: string; line: PositionedLine }> = []
	for (let index = 0; index < row.lines.length; index++) {
		let line = row.lines[index]!
		const next = row.lines[index + 1]
		if (
			normalized(line.text) === "unit" &&
			next &&
			/^(price|cost)$/i.test(next.text) &&
			next.left - line.right < Math.max(20, line.height * 1.5)
		) {
			line = {
				...line,
				text: `${line.text} ${next.text}`,
				right: next.right,
				cx: (line.left + next.right) / 2,
				confidence: Math.min(line.confidence, next.confidence),
			}
			index++
		}
		const name = headerName(line.text)
		if (name) cells.push({ name, line })
	}
	return cells
}

function parseTables(rows: TextRow[], documentType: SourceDocumentOcrType, warnings: Set<string>) {
	const tables: OcrTable[] = []
	const consumed = new Set<PositionedLine>()
	for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
		const header = tableHeaders(rows[rowIndex]!)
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
		rows[rowIndex]!.lines.forEach(line => consumed.add(line))
		const boundaries = header
			.slice(1)
			.map((cell, index) => (cell.line.cx + header[index]!.line.cx) / 2)
		const table: OcrTable = { headers: names, rows: [] }
		let previousBottom = rows[rowIndex]!.bottom
		for (let index = rowIndex + 1; index < rows.length && table.rows.length < 200; index++) {
			const row = rows[index]!
			const text = row.lines.map(line => line.text).join(" ")
			if (
				/^(?:sub\s*total|grand total|total(?:\s+(?:amount|due|sales))?|vat(?:\s*\([^)]*\))?|tax(?:\s+amount)?|amount due|less\b|add\b|balance due|payment terms|terms|received by|prepared by|approved by|signature)\b/i.test(
					text
				)
			)
				break
			if (row.top - previousBottom > Math.max(80, (row.bottom - row.top) * 8)) break
			if (tableHeaders(row).length >= 2) break
			const values = Array.from({ length: header.length }, () => [] as string[])
			for (const line of row.lines) {
				const column = boundaries.findIndex(boundary => line.cx < boundary)
				const actual = column < 0 ? header.length - 1 : column
				values[actual]!.push(line.text)
				consumed.add(line)
				if (line.confidence < 0.8)
					warnings.add(
						"Some line-item text has low recognition confidence. Verify descriptions, quantities, unit prices, and amounts against the original."
					)
			}
			const cells = values.map(value => value.join(" "))
			if (cells.filter(Boolean).length < 2) {
				const description = names.indexOf("Description")
				if (
					description >= 0 &&
					cells[description] &&
					table.rows.length &&
					row.top - previousBottom < (row.bottom - row.top) * 2
				) {
					table.rows.at(-1)![description] += ` ${cells[description]}`
					previousBottom = row.bottom
					continue
				}
				break
			}
			table.rows.push(cells)
			previousBottom = row.bottom
		}
		if (table.rows.length) tables.push(table)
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
	const lines = raw.lines.filter(line => line.text.trim()).map(positioned)
	const rows = layoutRows(lines)
	const warnings = new Set(raw.warnings)
	const definitions =
		documentType === "invoices" || documentType === "purchase-invoices"
			? invoiceDefinitions
			: otherDefinitions[documentType]
	const labels = definitions
		.flatMap(definition => definition.labels)
		.sort((a, b) => b.length - a.length)
	const isLabel = (value: string) =>
		labels.includes(labelText(value)) ||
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
	const { tables, consumed } = parseTables(rows, documentType, warnings)
	const candidates = new Map<string, Candidate[]>()
	const add = (key: string, value: string, sources: PositionedLine[], priority: number) => {
		const clean = cleanValue(value, labels)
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
		if (money && (!/^(?:(?:PHP|USD|₱|\$)\s*)?[-(]?[0-9OIl?,]/i.test(clean) || /%/.test(clean))) {
			warnings.add(
				`The value beside ${key.replace(/_/g, " ")} could not be identified as an amount. Enter it during review.`
			)
			return
		}
		const items = candidates.get(key) ?? []
		items.push({ value: clean, confidence: confidence(sources), priority })
		candidates.set(key, items)
	}
	const anchors = findAnchors(lines)
	for (const definition of definitions) {
		for (const line of lines) {
			if (consumed.has(line)) continue
			const longestLabel = labels.find(
				label => labelText(line.text) === label || inlineValue(line.text, label)
			)
			for (const label of [...definition.labels].sort((a, b) => b.length - a.length)) {
				if (label !== longestLabel) continue
				const inline = inlineValue(line.text, label)
				if (inline) {
					add(definition.key, inline, [line], label.length + 100)
					break
				}
				if (labelText(line.text) !== label) continue
				const row = rows.find(item => item.lines.includes(line))!
				const following: PositionedLine[] = []
				for (const sibling of row.lines.filter(
					item => item.left >= line.right - 2 && item !== line
				)) {
					if (isLabel(sibling.text) || labels.some(known => inlineValue(sibling.text, known))) break
					following.push(sibling)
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
									Math.abs(item.left - line.left) < Math.max(line.height * 2, raw.width * 0.025) &&
									(isLabel(item.text) || labels.some(known => inlineValue(item.text, known)))
							)
							.map(item => item.top)
					)
					const lower = lines
						.filter(
							item =>
								item.top >= line.bottom - 2 &&
								item.top < nextLabelTop &&
								item.top - line.bottom <= Math.max(line.height * 2.5, raw.height * 0.035) &&
								Math.abs(item.left - line.left) < Math.max(line.height * 2, raw.width * 0.025) &&
								!isLabel(item.text) &&
								!consumed.has(item)
						)
						.sort((a, b) => a.top - b.top)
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
			const genericTin =
				/^(?:tin(?:\s+(?:no\.?|number))?|tax identification (?:number|no\.?)|tax id)(?=\s|[:#]|$)\s*[:#]?\s*(.*)$/i.exec(
					line.text
				)
			if (!genericTin) continue
			const anchor = owner(line, anchors, raw.width, raw.height)
			if (!anchor) {
				warnings.add(
					"A TIN could not be assigned confidently to the customer or supplier. Check the party details against the original."
				)
				continue
			}
			const row = rows.find(item => item.lines.includes(line))!
			const valueLines = row.lines.filter(item => item.left >= line.right && !isLabel(item.text))
			const value = genericTin[1]?.trim() || valueLines.map(item => item.text).join(" ")
			add(`${anchor.party}_tin`, value, [line, ...valueLines], 70)
		}
		for (const anchor of anchors) {
			const related = lines
				.filter(
					line =>
						line.top > anchor.line.bottom &&
						owner(line, anchors, raw.width, raw.height) === anchor &&
						!consumed.has(line) &&
						!isLabel(line.text) &&
						!labels.some(label => inlineValue(line.text, label)) &&
						line.left < anchor.line.left + raw.width * 0.45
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
							row.top - anchor.line.bottom < raw.height * 0.07 &&
							/[a-z]/i.test(row.text) &&
							!/^\d|\b(?:street|avenue|road|city|philippines|barangay|building|floor)\b/i.test(
								row.text
							)
					)
			if (name) add(`${anchor.party}_name`, name.text, [anchor.line, ...name.lines], 60)
			const address = relatedRows.filter(
				row =>
					row.top > (name?.bottom ?? anchor.line.bottom) &&
					/[a-z]/i.test(row.text) &&
					/(?:^\d|\b(?:street|st\.?|avenue|ave\.?|road|rd\.?|city|philippines|barangay|brgy|building|floor|metro|province)\b)/i.test(
						row.text
					)
			)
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
		extractedText: rows.map(row => row.lines.map(line => line.text).join(" ")).join("\n"),
		overallConfidence: scores.length
			? scores.reduce((sum, score) => sum + score, 0) / scores.length
			: lines.length
				? lines.reduce((sum, line) => sum + line.confidence * 100, 0) / lines.length
				: 0,
		warnings: [...warnings],
	}
}
