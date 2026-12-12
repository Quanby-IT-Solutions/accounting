export type InventoryUnitStatus =
	"available" | "issued" | "in_transit_return" | "received_return" | "lost" | "damaged" | "disposed"

export type InventoryReturnState = "none" | "in_transit" | "received"

export type InventoryUnitRecord = {
	id?: string
	unitId: string
	itemCode: string
	itemDescription: string
	batchNo: string
	barcode: string
	status: InventoryUnitStatus
	warehouse: string
	issuedTo?: string | null
	issuedAt?: string | null
	issueReference?: string
	returnState?: InventoryReturnState
	expiryDate?: string | null
	mfgDate?: string | null
	createdAt: string
	updatedAt: string
}

export type InventoryBatchLike = {
	batchNo: string
	itemCode: string
	itemName?: string
	onHand: number
	warehouse: string
	expiryDate?: string | null
	mfgDate?: string | null
}

export type InventoryItemLike = {
	itemCode: string
	description: string
	officeWarehouse: string
	quantity: number
	minStock: number
	stockStatus: string
	updatedAt: string
}

export type PhysicalCountLike = {
	itemCode: string
	variance: number
	reconciled: boolean
}

export type PickingPolicy = "FIFO" | "LIFO" | "FEFO"

export type UnitIssueResult = {
	updatedUnits: InventoryUnitRecord[]
	selectedUnits: InventoryUnitRecord[]
	allocations: Array<{ batchNo: string; qty: number; expiryDate?: string }>
}

function normalizeToken(value: string) {
	return value
		.trim()
		.toUpperCase()
		.replace(/[^A-Z0-9-]/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "")
}

function pad4(value: number) {
	return String(value).padStart(4, "0")
}

function shortBarcodeToken(value: string) {
	const compact = normalizeToken(value).replace(/-/g, "")
	const tail = compact.slice(-4)
	return tail.padStart(4, "0")
}

function parseTrailingSequence(value: string) {
	const match = value.match(/(\d+)$/)
	if (!match) return 0
	const parsed = Number(match[1])
	return Number.isFinite(parsed) ? parsed : 0
}

function statusPriority(status: InventoryUnitStatus) {
	if (status === "available") return 0
	if (status === "issued") return 1
	if (status === "in_transit_return") return 2
	if (status === "received_return") return 3
	if (status === "lost") return 4
	if (status === "damaged") return 5
	return 6
}

export function buildUnitId(itemCode: string, batchNo: string, sequence: number) {
	return `UNIT-${normalizeToken(itemCode)}-${normalizeToken(batchNo)}-${pad4(sequence)}`
}

export function buildUnitBarcode(itemCode: string, batchNo: string, sequence: number) {
	return `BC-${shortBarcodeToken(itemCode)}-${shortBarcodeToken(batchNo)}-${pad4(sequence)}`
}

export function normalizeInventoryUnit(
	row: Partial<InventoryUnitRecord>,
	index: number
): InventoryUnitRecord {
	const itemCode = normalizeToken(row.itemCode ?? "UNKNOWN")
	const batchNo = normalizeToken(row.batchNo ?? "UNBATCHED")
	const sequence = Math.max(1, parseTrailingSequence(row.unitId ?? "") || index + 1)
	const unitId = row.unitId?.trim() || buildUnitId(itemCode, batchNo, sequence)
	// Canonical short barcode format keeps scanner payload compact:
	// BC-{item4}-{batch4}-{seq4}
	const barcode = buildUnitBarcode(itemCode, batchNo, sequence)
	const now = new Date().toISOString()
	const status = row.status ?? "available"

	return {
		id: row.id,
		unitId,
		itemCode,
		itemDescription: row.itemDescription?.trim() || itemCode,
		batchNo,
		barcode,
		status,
		warehouse: row.warehouse?.trim() || "",
		issuedTo: row.issuedTo ?? null,
		issuedAt: row.issuedAt ?? null,
		...(row.issueReference ? { issueReference: row.issueReference } : {}),
		returnState: row.returnState ?? "none",
		expiryDate: row.expiryDate ?? null,
		mfgDate: row.mfgDate ?? null,
		createdAt: row.createdAt ?? now,
		updatedAt: row.updatedAt ?? now,
	}
}

export function normalizeUnits(units: InventoryUnitRecord[]) {
	const seenUnitIds = new Set<string>()
	const seenBarcodes = new Set<string>()
	return units.map((raw, index) => {
		let normalized = normalizeInventoryUnit(raw, index)
		let seqOffset = 0
		while (seenUnitIds.has(normalized.unitId) || seenBarcodes.has(normalized.barcode)) {
			seqOffset += 1
			const nextSeq = Math.max(1, parseTrailingSequence(normalized.unitId) + seqOffset)
			normalized = {
				...normalized,
				unitId: buildUnitId(normalized.itemCode, normalized.batchNo, nextSeq),
				barcode: buildUnitBarcode(normalized.itemCode, normalized.batchNo, nextSeq),
			}
		}
		seenUnitIds.add(normalized.unitId)
		seenBarcodes.add(normalized.barcode)
		return normalized
	})
}

export function upsertMissingUnitsFromBatches(
	existingUnits: InventoryUnitRecord[],
	batches: InventoryBatchLike[]
): InventoryUnitRecord[] {
	const normalizedUnits = normalizeUnits(existingUnits)
	const nextUnits = [...normalizedUnits]
	const now = new Date().toISOString()

	for (const batch of batches) {
		const expectedAvailable = Math.max(0, Number(batch.onHand) || 0)
		if (expectedAvailable <= 0) continue

		const scoped = nextUnits.filter(
			unit =>
				unit.itemCode === normalizeToken(batch.itemCode) &&
				unit.batchNo === normalizeToken(batch.batchNo)
		)
		const scopedAvailable = scoped.filter(unit => unit.status === "available")
		if (scopedAvailable.length >= expectedAvailable) continue

		let sequence = Math.max(0, ...scoped.map(unit => parseTrailingSequence(unit.unitId)))
		const missing = expectedAvailable - scopedAvailable.length
		for (let i = 0; i < missing; i += 1) {
			sequence += 1
			nextUnits.push({
				unitId: buildUnitId(batch.itemCode, batch.batchNo, sequence),
				itemCode: normalizeToken(batch.itemCode),
				itemDescription: batch.itemName?.trim() || normalizeToken(batch.itemCode),
				batchNo: normalizeToken(batch.batchNo),
				barcode: buildUnitBarcode(batch.itemCode, batch.batchNo, sequence),
				status: "available",
				warehouse: batch.warehouse,
				issuedTo: null,
				issuedAt: null,
				returnState: "none",
				expiryDate: batch.expiryDate ?? null,
				mfgDate: batch.mfgDate ?? null,
				createdAt: now,
				updatedAt: now,
			})
		}
	}

	return normalizeUnits(nextUnits)
}

export function deriveAvailableQuantity(units: InventoryUnitRecord[], itemCode: string) {
	const key = normalizeToken(itemCode)
	return units.filter(unit => unit.itemCode === key && unit.status === "available").length
}

export function deriveIssuedQuantity(units: InventoryUnitRecord[], itemCode: string) {
	const key = normalizeToken(itemCode)
	return units.filter(
		unit =>
			unit.itemCode === key &&
			(unit.status === "issued" ||
				unit.status === "in_transit_return" ||
				unit.status === "received_return")
	).length
}

function sortUnitsByPolicy(units: InventoryUnitRecord[], policy: PickingPolicy) {
	const ordered = [...units].sort((a, b) => {
		if (policy === "FEFO") {
			const expiryA = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.MAX_SAFE_INTEGER
			const expiryB = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.MAX_SAFE_INTEGER
			if (expiryA !== expiryB) return expiryA - expiryB
		}

		const mfgA = a.mfgDate ? new Date(a.mfgDate).getTime() : 0
		const mfgB = b.mfgDate ? new Date(b.mfgDate).getTime() : 0
		if (policy === "LIFO") {
			if (mfgA !== mfgB) return mfgB - mfgA
		} else {
			if (mfgA !== mfgB) return mfgA - mfgB
		}

		if (a.batchNo !== b.batchNo) return a.batchNo.localeCompare(b.batchNo)
		return parseTrailingSequence(a.unitId) - parseTrailingSequence(b.unitId)
	})
	return ordered
}

export function issueUnitsByPolicy(
	units: InventoryUnitRecord[],
	input: {
		itemCode: string
		quantity: number
		policy: PickingPolicy
		issuedTo?: string | null
		issuedAt?: string
	}
): UnitIssueResult {
	const key = normalizeToken(input.itemCode)
	const requiredQty = Math.max(0, Math.floor(input.quantity))
	if (requiredQty <= 0) {
		return { updatedUnits: normalizeUnits(units), selectedUnits: [], allocations: [] }
	}
	const available = units.filter(unit => unit.itemCode === key && unit.status === "available")
	const ordered = sortUnitsByPolicy(available, input.policy)
	const selected = ordered.slice(0, requiredQty)
	if (selected.length < requiredQty) {
		throw new Error(
			`Insufficient serialized stock for ${key}. Required ${requiredQty}, available ${selected.length}.`
		)
	}
	const issuedAt = input.issuedAt ?? new Date().toISOString()
	const selectedSet = new Set(selected.map(unit => unit.unitId))

	const updatedUnits = normalizeUnits(
		units.map(unit =>
			selectedSet.has(unit.unitId)
				? {
						...unit,
						status: "issued",
						issuedTo: input.issuedTo ?? null,
						issuedAt,
						returnState: "none",
						updatedAt: issuedAt,
					}
				: unit
		)
	)

	const allocationsMap = new Map<string, { batchNo: string; qty: number; expiryDate?: string }>()
	for (const unit of selected) {
		const existing = allocationsMap.get(unit.batchNo)
		if (existing) {
			existing.qty += 1
		} else {
			allocationsMap.set(unit.batchNo, {
				batchNo: unit.batchNo,
				qty: 1,
				expiryDate: unit.expiryDate ?? undefined,
			})
		}
	}

	return {
		updatedUnits,
		selectedUnits: selected,
		allocations: Array.from(allocationsMap.values()),
	}
}

export function moveUnitsToInTransit(
	units: InventoryUnitRecord[],
	unitIds: string[],
	at = new Date().toISOString()
) {
	const targetSet = new Set(unitIds)
	return normalizeUnits(
		units.map(unit =>
			targetSet.has(unit.unitId)
				? {
						...unit,
						status: "in_transit_return",
						returnState: "in_transit",
						updatedAt: at,
					}
				: unit
		)
	)
}

export function receiveReturnedUnitsToAvailable(
	units: InventoryUnitRecord[],
	unitIds: string[],
	receivedAt = new Date().toISOString()
) {
	const targetSet = new Set(unitIds)
	return normalizeUnits(
		units.map(unit =>
			targetSet.has(unit.unitId)
				? {
						...unit,
						status: "available",
						issuedTo: null,
						issuedAt: null,
						returnState: "received",
						updatedAt: receivedAt,
					}
				: unit
		)
	)
}

export function syncItemsFromUnits<T extends InventoryItemLike>(
	items: T[],
	units: InventoryUnitRecord[]
): T[] {
	const now = new Date().toISOString()
	return items.map(item => {
		const availableQty = deriveAvailableQuantity(units, item.itemCode)
		const stockStatus =
			availableQty <= 0
				? "Out of Stock"
				: availableQty <= Number(item.minStock || 0)
					? "Low Stock"
					: "In Stock"
		const changed = item.quantity !== availableQty || item.stockStatus !== stockStatus
		return {
			...item,
			quantity: availableQty,
			stockStatus,
			updatedAt: changed ? now : item.updatedAt,
		}
	})
}

export function syncBatchOnHandFromUnits<T extends InventoryBatchLike>(
	batches: T[],
	units: InventoryUnitRecord[]
): T[] {
	return batches.map(batch => {
		const onHand = units.filter(
			unit =>
				unit.itemCode === normalizeToken(batch.itemCode) &&
				unit.batchNo === normalizeToken(batch.batchNo) &&
				unit.status === "available"
		).length
		return {
			...batch,
			onHand,
		}
	})
}

export function getInventoryAlertReasons(input: {
	itemCode: string
	minStock: number
	units: InventoryUnitRecord[]
	physicalCounts: PhysicalCountLike[]
	now?: Date
}) {
	const now = input.now ?? new Date()
	const key = normalizeToken(input.itemCode)
	const itemUnits = input.units.filter(unit => unit.itemCode === key)
	const availableUnits = itemUnits.filter(unit => unit.status === "available")
	const reasons: string[] = []

	if (availableUnits.length <= 0) {
		reasons.push("Out of stock")
	} else if (availableUnits.length <= Math.max(0, Number(input.minStock) || 0)) {
		reasons.push(`Low stock: ${availableUnits.length} available`)
	}

	const expiredCount = availableUnits.filter(
		unit =>
			Boolean(unit.expiryDate) && new Date(unit.expiryDate as string).getTime() < now.getTime()
	).length
	if (expiredCount > 0) {
		reasons.push(`Expired units: ${expiredCount}`)
	}

	const nearExpiryCount = availableUnits.filter(unit => {
		if (!unit.expiryDate) return false
		const days = Math.floor((new Date(unit.expiryDate).getTime() - now.getTime()) / 86400000)
		return days >= 0 && days <= 30
	}).length
	if (nearExpiryCount > 0) {
		reasons.push(`Near expiry units: ${nearExpiryCount}`)
	}

	const pendingCounts = input.physicalCounts.filter(
		entry => entry.itemCode === key && !entry.reconciled && entry.variance !== 0
	)
	if (pendingCounts.length > 0) {
		reasons.push(`Unreconciled physical count variance (${pendingCounts.length})`)
	}

	return reasons
}

export function groupUnitsByItem(units: InventoryUnitRecord[]) {
	const map = new Map<string, InventoryUnitRecord[]>()
	for (const unit of normalizeUnits(units)) {
		const key = unit.itemCode
		const current = map.get(key)
		if (current) current.push(unit)
		else map.set(key, [unit])
	}
	for (const rows of map.values()) {
		rows.sort((a, b) => {
			const byStatus = statusPriority(a.status) - statusPriority(b.status)
			if (byStatus !== 0) return byStatus
			if (a.batchNo !== b.batchNo) return a.batchNo.localeCompare(b.batchNo)
			return parseTrailingSequence(a.unitId) - parseTrailingSequence(b.unitId)
		})
	}
	return map
}
