/** Inventory calculations use scaled integers so a rounded cent never depends on floats. */
const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER)

export function decimalToScaled(value: string, scale: number): bigint {
	if (!/^-?\d+(?:\.\d+)?$/.test(value)) throw new Error("Invalid decimal amount.")
	const negative = value.startsWith("-")
	const [integer = "0", fraction = ""] = (negative ? value.slice(1) : value).split(".")
	if (fraction.length > scale) throw new Error("Too many decimal places.")
	const result = BigInt(integer) * 10n ** BigInt(scale) + BigInt(fraction.padEnd(scale, "0"))
	return negative ? -result : result
}

export function centsToNumber(cents: bigint): number {
	return scaledToNumber(cents, 2)
}

function scaledToNumber(value: bigint, scale: number): number {
	if (value > MAX_SAFE_CENTS || value < -MAX_SAFE_CENTS)
		throw new Error("Inventory amounts exceed the supported reporting range.")
	const result = Number(value) / 10 ** scale
	if (decimalToScaled(result.toFixed(scale), scale) !== value)
		throw new Error("Inventory amounts exceed the supported reporting range.")
	return result
}

export function inventoryValueCents(quantity: string, unitCost: string): bigint {
	const scaledQuantity = decimalToScaled(quantity, 4)
	const scaledCost = decimalToScaled(unitCost, 2)
	if (scaledQuantity < 0n || scaledCost < 0n)
		throw new Error("Inventory quantity and unit cost cannot be negative.")
	scaledToNumber(scaledQuantity, 4)
	scaledToNumber(scaledCost, 2)
	const product = scaledQuantity * scaledCost
	return (product + 5_000n) / 10_000n
}

export function manilaToday(now = new Date()): string {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now)
}

export function validInventoryDate(value: unknown, today = manilaToday()): value is string {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
	const date = new Date(`${value}T00:00:00Z`)
	return (
		Number.isFinite(date.getTime()) &&
		date.toISOString().slice(0, 10) === value &&
		value >= "1900-01-01" &&
		value <= today
	)
}

export function parseInventoryCount(body: unknown, today = manilaToday()) {
	if (!body || typeof body !== "object" || Array.isArray(body))
		throw new Error("An inventory count is required.")
	const data = body as Record<string, unknown>
	if (!Number.isSafeInteger(data.productServiceId) || Number(data.productServiceId) <= 0)
		throw new Error("Select a valid product.")
	if (!validInventoryDate(data.countedOn, today))
		throw new Error("Count date must be a valid date on or before today in Manila.")
	if (typeof data.expectedUnit !== "string" || !data.expectedUnit || data.expectedUnit.length > 200)
		throw new Error("Refresh the inventory listing to confirm the product unit before saving.")
	if (
		data.expectedInventoryAccountId !== null &&
		(!Number.isSafeInteger(data.expectedInventoryAccountId) ||
			Number(data.expectedInventoryAccountId) <= 0)
	)
		throw new Error("Refresh the inventory listing to confirm the inventory account before saving.")
	for (const [key, scale] of [
		["quantity", 4],
		["unitCost", 2],
	] as const) {
		const value = data[key]
		if (
			typeof value !== "string" ||
			!new RegExp(`^\\d{1,14}(?:\\.\\d{1,${scale}})?$`).test(value.trim())
		)
			throw new Error(
				`${key === "quantity" ? "Quantity" : "Unit cost"} must be a non-negative decimal with at most ${scale} decimal places.`
			)
	}
	const quantity = String(data.quantity).trim()
	const unitCost = String(data.unitCost).trim()
	centsToNumber(inventoryValueCents(quantity, unitCost))
	if (data.location !== undefined && typeof data.location !== "string")
		throw new Error("Location must be text.")
	if (data.notes !== undefined && typeof data.notes !== "string")
		throw new Error("Notes must be text.")
	const location = String(data.location ?? "").trim()
	const notes = String(data.notes ?? "").trim()
	if (location.length > 200 || notes.length > 2_000)
		throw new Error("Location may contain up to 200 characters and notes up to 2,000 characters.")
	return {
		productServiceId: Number(data.productServiceId),
		countedOn: data.countedOn,
		expectedUnit: data.expectedUnit,
		expectedInventoryAccountId: data.expectedInventoryAccountId as number | null,
		quantity,
		unitCost,
		location,
		notes,
	}
}

export type InventorySourceRow = {
	id: number
	sku: string
	barcode: string
	name: string
	description: string
	unit: string
	catalogUnit?: string
	status: string
	quantity: string | null
	unitCost: string | null
	catalogUnitCost: string
	countedOn: string | null
	location: string | null
	notes: string | null
	inventoryAccountCode: string | null
	inventoryAccountName: string | null
	cogsAccountCode: string | null
	itemType?: string
	currentInventoryAccountCode?: string | null
	currentInventoryAccountName?: string | null
	currentInventoryAccountId?: number | null
}

export type InventoryAccountRow = {
	accountId: number | null
	accountCode: string
	accountName: string
	ledgerAvailable: boolean
	openingBalance: string
	periodDebits: string
	periodCredits: string
	ledgerBalance: string
	reversedOriginalCount: number
}

export function buildInventoryListing(
	company: { id: string; name: string; tin: string },
	asOf: string,
	sourceItems: InventorySourceRow[],
	accounts: InventoryAccountRow[],
	now = new Date()
) {
	let knownCents = 0n
	let incompleteValuationCount = 0
	let staleCount = 0
	let unmappedProductCount = 0
	const accountTotals = new Map<string, { cents: bigint; incomplete: boolean; products: number }>()
	const items = sourceItems.map(row => {
		const issues: string[] = []
		const counted = row.countedOn !== null && row.quantity !== null && row.unitCost !== null
		const stale = counted && row.countedOn !== asOf
		const changedType = row.itemType !== undefined && row.itemType !== "product"
		const complete = counted && !stale && !changedType
		const cents = counted ? inventoryValueCents(row.quantity!, row.unitCost!) : null
		if (!counted)
			issues.push("No physical inventory count recorded on or before the selected date.")
		if (changedType)
			issues.push(
				"This item is now a service or fee. Its historical stock count is retained; review its inventory classification before reconciling."
			)
		if (counted && row.catalogUnit !== undefined && row.catalogUnit !== row.unit)
			issues.push(
				`The catalog unit is now ${row.catalogUnit}; this count retains its captured unit ${row.unit}. Record a new count in the current catalog unit.`
			)
		if (
			counted &&
			row.currentInventoryAccountCode !== undefined &&
			row.currentInventoryAccountCode !== row.inventoryAccountCode
		)
			issues.push(
				"The catalog inventory account has changed since this count; the captured account mapping is used for valuation."
			)
		if (stale) {
			issues.push(
				`Last counted ${row.countedOn}; quantity is unconfirmed for ${asOf}. Record a count for the selected date.`
			)
			staleCount++
		}
		if (!complete) incompleteValuationCount++
		if (!row.inventoryAccountCode) {
			issues.push("No inventory account mapping was captured for this count or product.")
			unmappedProductCount++
		}
		if (cents !== null) knownCents += cents
		const key = row.inventoryAccountCode ?? "UNMAPPED"
		const total = accountTotals.get(key) ?? { cents: 0n, incomplete: false, products: 0 }
		total.cents += cents ?? 0n
		total.incomplete ||= !complete
		total.products++
		accountTotals.set(key, total)
		return {
			...row,
			status:
				row.status === "active"
					? "Active"
					: row.status === "archived"
						? "Archived"
						: row.status === "for_review"
							? "For Review"
							: "Draft",
			quantity: counted ? Number(row.quantity) : null,
			unitCost: counted ? Number(row.unitCost) : null,
			catalogUnitCost: centsToNumber(decimalToScaled(row.catalogUnitCost, 2)),
			inventoryValue: cents === null ? null : centsToNumber(cents),
			location: row.location ?? "",
			notes: row.notes ?? "",
			issues,
		}
	})
	const accountRows = [...accounts]
	for (const [code] of accountTotals) {
		if (!accountRows.some(account => account.accountCode === code))
			accountRows.push({
				accountId: null,
				accountCode: code,
				accountName:
					code === "UNMAPPED"
						? "Unmapped products"
						: (items.find(item => item.inventoryAccountCode === code)?.inventoryAccountName ??
							code),
				ledgerAvailable: false,
				openingBalance: "0",
				periodDebits: "0",
				periodCredits: "0",
				ledgerBalance: "0",
				reversedOriginalCount: 0,
			})
	}
	let ledgerCents = 0n
	let ledgerAvailable = true
	const reconciliation = accountRows.map(account => {
		const total = accountTotals.get(account.accountCode) ?? {
			cents: 0n,
			incomplete: false,
			products: 0,
		}
		const issues: string[] = []
		if (total.incomplete)
			issues.push("One or more products lack a confirmed count for the selected date.")
		if (!total.products)
			issues.push("No products in this listing are mapped to this inventory account.")
		if (!account.ledgerAvailable)
			issues.push("No matching canonical general ledger account is available.")
		if (Number(account.reversedOriginalCount) > 0)
			issues.push(
				"Includes posted originals marked Reversed and their dated reversal entries; legacy Posted-only reports may differ."
			)
		const balance = decimalToScaled(account.ledgerBalance, 2)
		if (account.ledgerAvailable) ledgerCents += balance
		else ledgerAvailable = false
		const noConfirmedInventory = !total.products && balance === 0n
		const variance =
			!total.incomplete && !noConfirmedInventory && account.ledgerAvailable
				? total.cents - balance
				: null
		const status =
			account.accountCode === "UNMAPPED"
				? "unmapped"
				: total.incomplete || noConfirmedInventory
					? "incomplete"
					: !account.ledgerAvailable
						? "unavailable"
						: variance === 0n
							? "reconciled"
							: "variance"
		return {
			accountId: account.accountId,
			accountCode: account.accountCode,
			accountName: account.accountName,
			inventoryValue: total.incomplete ? null : centsToNumber(total.cents),
			knownInventoryValue: centsToNumber(total.cents),
			openingBalance: account.ledgerAvailable
				? centsToNumber(decimalToScaled(account.openingBalance, 2))
				: null,
			periodDebits: account.ledgerAvailable
				? centsToNumber(decimalToScaled(account.periodDebits, 2))
				: null,
			periodCredits: account.ledgerAvailable
				? centsToNumber(decimalToScaled(account.periodCredits, 2))
				: null,
			ledgerBalance: account.ledgerAvailable ? centsToNumber(balance) : null,
			variance: variance === null ? null : centsToNumber(variance),
			status,
			issues,
		}
	})
	return {
		company,
		asOf,
		generatedAt: now.toISOString(),
		currency: "PHP" as const,
		valuationMethod:
			"Recorded physical count quantity × captured unit cost, rounded per product to two decimal places.",
		quantityBasis:
			"Latest physical count on or before the selected date. Earlier counts are unconfirmed; stock movements are not inferred.",
		summary: {
			productCount: items.length,
			countedProductCount: items.filter(item => item.countedOn !== null).length,
			staleCount,
			inventoryValue: incompleteValuationCount ? null : centsToNumber(knownCents),
			knownInventoryValue: centsToNumber(knownCents),
			ledgerBalance: ledgerAvailable ? centsToNumber(ledgerCents) : null,
			variance:
				!items.length || incompleteValuationCount || unmappedProductCount || !ledgerAvailable
					? null
					: centsToNumber(knownCents - ledgerCents),
			unmappedProductCount,
			incompleteValuationCount,
		},
		items,
		reconciliation,
		notes: [
			"Products and items with historical physical counts are included, including archived items. Services and fees cannot receive new physical counts.",
			"A zero quantity is a recorded count. Missing counts are unknown and are never treated as zero inventory.",
			"Count unit costs and inventory account mappings are captured when saved. Selling prices are not used for valuation.",
			"SKU, barcode, name, description, item type, and status reflect the current product catalog. Quantity, cost, unit, count date, location, notes, and inventory account mapping reflect the selected saved count.",
			"Reconciliation covers account 1300, current and captured product inventory account mappings, and configured company posting asset accounts named for inventory, merchandise, raw materials, finished goods, work in process or progress, or goods in transit. Other custom account names and codes require a product inventory mapping to be included.",
			"Each product has one company-wide total count per date. Location is informational; include stock at all locations in the quantity. Saving the same product and date updates that count with an audit trail.",
			"Account balances use company-owned canonical general ledger postings through the selected Manila date, including setup opening entries, posted originals marked Reversed, and reversal entries at their own dates. Drafts are excluded.",
			`Opening balance means postings before January 1, ${asOf.slice(0, 4)}; period debits and credits run from January 1 through ${asOf}. Ledger balances use debit less credit in PHP.`,
			"Saving a physical count does not post accounting adjustments. Investigate variances and use an approved journal entry when an adjustment is required.",
		],
	}
}
