export type LedgerJournalCode = "SDJ" | "CRJ" | "CDJ" | "PJ" | "GJ"

export type LedgerBookMovement = {
	accountCode: string
	entryDate: string
	debit: number
	credit: number
	sourceModule?: string | null
	sourceDocumentType?: string | null
	description?: string | null
	referenceNo?: string | null
}

export type LedgerBookAccount = {
	accountCode: string
	accountName: string
	classification?: string | null
	normalBalance: "debit" | "credit"
}

export type LedgerBookLine = {
	date: string
	dateLabel: string
	particular: string
	ref: LedgerJournalCode
	amount: string
}

export type LedgerBookSection = {
	accountCode: string
	accountName: string
	classification: string | null
	normalBalance: "debit" | "credit"
	year: number
	debitLines: LedgerBookLine[]
	creditLines: LedgerBookLine[]
	debitTotal: string
	creditTotal: string
	endingBalance: string
	endingDateLabel: string
	endingSide: "debit" | "credit"
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

const CLASS_ORDER = ["asset", "contra asset", "liability", "equity", "income", "expense", "other"]

export function journalForMovement(movement: {
	sourceModule?: string | null
	sourceDocumentType?: string | null
	description?: string | null
}): { ref: LedgerJournalCode; particular: string } {
	const moduleName = (movement.sourceModule ?? "").toLowerCase()
	const documentType = (movement.sourceDocumentType ?? "").toLowerCase()
	const description = (movement.description ?? "").trim()
	const text = `${moduleName} ${documentType}`
	if (
		/sales-invoice|sales_book|sales journal|^sales$/.test(text) ||
		documentType === "sales_invoice" ||
		documentType === "commercial_invoice"
	)
		return { ref: "SDJ", particular: "SALES" }
	if (/cash_receipt|cash receipt|receipts/.test(text) || moduleName === "payments")
		return { ref: "CRJ", particular: "CASH RECEIPTS" }
	if (/disbursement|ap_voucher|voucher_payment/.test(text))
		return { ref: "CDJ", particular: "CASH DISBURSEMENTS" }
	if (
		/purchase|ap_supplier_invoice|supplier_invoice/.test(text) ||
		moduleName === "accounts-payable"
	)
		return { ref: "PJ", particular: "PURCHASES" }
	return { ref: "GJ", particular: (description || "GENERAL JOURNAL").toUpperCase() }
}

function monthEnd(year: number, month: number) {
	return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function dateLabel(year: number, month: number, day: number) {
	return `${day}-${MONTHS[month - 1]}`
}

function money(value: number) {
	return (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2)
}

function classRank(classification: string | null | undefined) {
	const name = (classification ?? "other").trim().toLowerCase().replaceAll("_", " ")
	if (name.includes("contra") && name.includes("asset")) return 1
	if (name.includes("asset")) return 0
	if (name.includes("liability")) return 2
	if (name.includes("equity")) return 3
	if (name.includes("income") || name.includes("revenue")) return 4
	if (name.includes("expense")) return 5
	const index = CLASS_ORDER.indexOf(name)
	return index === -1 ? 6 : index
}

export function buildLedgerBook(input: {
	year: number
	accounts: LedgerBookAccount[]
	movements: LedgerBookMovement[]
	accountCode?: string
	month?: number
	search?: string
	accountFrom?: string
	accountTo?: string
	hideInactive?: boolean
}): LedgerBookSection[] {
	const selectedCode = input.accountCode?.trim()
	const from = input.accountFrom?.trim()
	const to = input.accountTo?.trim()
	const term = input.search?.trim().toLowerCase()
	const searchHits = new Set<string>()
	const matchesSearch = (...values: Array<string | null | undefined>) =>
		Boolean(term) && values.some(value => (value ?? "").toLowerCase().includes(term!))
	const inRange = (code: string) => {
		if (selectedCode && code !== selectedCode) return false
		return (!from || code >= from) && (!to || code <= to)
	}
	const accounts = new Map(
		input.accounts
			.filter(account => inRange(account.accountCode))
			.map(account => [account.accountCode, account])
	)
	const prior = new Map<string, { debit: number; credit: number }>()
	const current = new Map<string, LedgerBookMovement[]>()
	for (const movement of input.movements) {
		if (!movement.accountCode || !inRange(movement.accountCode)) continue
		const debit = Number(movement.debit)
		const credit = Number(movement.credit)
		const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(movement.entryDate)
		if (!parsed || !Number.isFinite(debit) || !Number.isFinite(credit)) continue
		const year = Number(parsed[1])
		const month = Number(parsed[2])
		const beforeSelectedMonth =
			input.month !== undefined && year === input.year && month < input.month
		const inSelectedMonth =
			input.month === undefined || (year === input.year && month === input.month)
		const bucket =
			year < input.year || beforeSelectedMonth
				? prior
				: year === input.year && inSelectedMonth
					? current
					: null
		if (!bucket) continue
		if (!accounts.has(movement.accountCode))
			accounts.set(movement.accountCode, {
				accountCode: movement.accountCode,
				accountName: movement.accountCode,
				normalBalance: "debit",
			})
		if (bucket === prior) {
			const total = prior.get(movement.accountCode) ?? { debit: 0, credit: 0 }
			total.debit += debit
			total.credit += credit
			prior.set(movement.accountCode, total)
		} else {
			const rows = current.get(movement.accountCode) ?? []
			rows.push(movement)
			current.set(movement.accountCode, rows)
			if (
				matchesSearch(
					movement.referenceNo,
					movement.description,
					movement.sourceModule,
					movement.sourceDocumentType
				)
			)
				searchHits.add(movement.accountCode)
		}
	}
	const sections: LedgerBookSection[] = []
	const ordered = [...accounts.values()].sort(
		(left, right) =>
			classRank(left.classification) - classRank(right.classification) ||
			left.accountCode.localeCompare(right.accountCode)
	)
	for (const account of ordered) {
		const opening = prior.get(account.accountCode) ?? { debit: 0, credit: 0 }
		const rows = current.get(account.accountCode) ?? []
		if (
			input.hideInactive &&
			!selectedCode &&
			rows.length === 0 &&
			opening.debit === 0 &&
			opening.credit === 0
		)
			continue
		const openingNet = opening.debit - opening.credit
		const debitLines: LedgerBookLine[] = []
		const creditLines: LedgerBookLine[] = []
		const openingMonth = input.month ?? 1
		if (Math.abs(openingNet) > 0.009) {
			const line: LedgerBookLine = {
				date: `${input.year}-${String(openingMonth).padStart(2, "0")}-01`,
				dateLabel: `1-${MONTHS[openingMonth - 1]}`,
				particular: "Beginning Balance",
				ref: "GJ",
				amount: money(Math.abs(openingNet)),
			}
			if (
				(account.normalBalance === "debit" && openingNet > 0) ||
				(account.normalBalance === "credit" && openingNet < 0)
			)
				debitLines.push(line)
			else creditLines.push(line)
		}
		const groups = new Map<
			string,
			{ month: number; ref: LedgerJournalCode; particular: string; debit: number; credit: number }
		>()
		for (const movement of rows) {
			const month = Number(movement.entryDate.slice(5, 7))
			if (month < 1 || month > 12) continue
			const journal = journalForMovement(movement)
			const key =
				journal.ref === "GJ" ? `${month}:GJ:${journal.particular}` : `${month}:${journal.ref}`
			const group = groups.get(key) ?? {
				month,
				ref: journal.ref,
				particular: journal.particular,
				debit: 0,
				credit: 0,
			}
			group.debit += Number(movement.debit)
			group.credit += Number(movement.credit)
			groups.set(key, group)
		}
		for (const group of [...groups.values()].sort(
			(left, right) =>
				left.month - right.month ||
				left.ref.localeCompare(right.ref) ||
				left.particular.localeCompare(right.particular)
		)) {
			const day = monthEnd(input.year, group.month)
			const base = {
				date: `${input.year}-${String(group.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
				dateLabel: dateLabel(input.year, group.month, day),
				particular: group.particular,
				ref: group.ref,
			}
			if (group.debit > 0.009) debitLines.push({ ...base, amount: money(group.debit) })
			if (group.credit > 0.009) creditLines.push({ ...base, amount: money(group.credit) })
		}
		const debitTotal = debitLines.reduce((sum, line) => sum + Number(line.amount), 0)
		const creditTotal = creditLines.reduce((sum, line) => sum + Number(line.amount), 0)
		const net = debitTotal - creditTotal
		const endingSide: "debit" | "credit" =
			Math.abs(net) <= 0.009 ? account.normalBalance : net > 0 ? "debit" : "credit"
		sections.push({
			accountCode: account.accountCode,
			accountName: account.accountName,
			classification: account.classification ?? null,
			normalBalance: account.normalBalance,
			year: input.year,
			debitLines,
			creditLines,
			debitTotal: money(debitTotal),
			creditTotal: money(creditTotal),
			endingBalance: money(Math.abs(net)),
			endingDateLabel: dateLabel(
				input.year,
				input.month ?? 12,
				input.month ? monthEnd(input.year, input.month) : 31
			),
			endingSide,
		})
	}
	if (!term) return sections
	return sections.filter(section => {
		const accountHit = [section.accountCode, section.accountName].some(value =>
			value.toLowerCase().includes(term)
		)
		const lineHit = [...section.debitLines, ...section.creditLines].some(
			line => line.particular.toLowerCase().includes(term) || line.ref.toLowerCase().includes(term)
		)
		return accountHit || lineHit || searchHits.has(section.accountCode)
	})
}

export function ledgerBookCsv(sections: LedgerBookSection[]) {
	const rows = [
		"Account Code,Account Name,Debit Date,Debit Particular,Debit Ref,Debit,Credit Date,Credit Particular,Credit Ref,Credit",
	]
	const cell = (value: string) =>
		/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
	for (const section of sections) {
		const count = Math.max(section.debitLines.length, section.creditLines.length, 1)
		for (let index = 0; index < count; index += 1) {
			const debit = section.debitLines[index]
			const credit = section.creditLines[index]
			rows.push(
				[
					section.accountCode,
					section.accountName,
					debit?.dateLabel ?? "",
					debit?.particular ?? "",
					debit?.ref ?? "",
					debit?.amount ?? "",
					credit?.dateLabel ?? "",
					credit?.particular ?? "",
					credit?.ref ?? "",
					credit?.amount ?? "",
				]
					.map(cell)
					.join(",")
			)
		}
		rows.push(
			[
				section.accountCode,
				section.accountName,
				"",
				"Debit total",
				"",
				section.debitTotal,
				"",
				"Credit total",
				"",
				section.creditTotal,
			]
				.map(cell)
				.join(",")
		)
		rows.push(
			[
				section.accountCode,
				section.accountName,
				section.endingSide === "debit" ? section.endingDateLabel : "",
				section.endingSide === "debit" ? "Ending Balance" : "",
				"",
				section.endingSide === "debit" ? section.endingBalance : "",
				section.endingSide === "credit" ? section.endingDateLabel : "",
				section.endingSide === "credit" ? "Ending Balance" : "",
				"",
				section.endingSide === "credit" ? section.endingBalance : "",
			]
				.map(cell)
				.join(",")
		)
	}
	return rows.join("\n")
}
