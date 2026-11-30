export type QueuedRequest = {
	id: string
	method: string
	url: string
	body: unknown
	createdAt: string
	tempId: string
	dependsOn: string[]
}

const TEMP_ID = /^tmp_[0-9a-f-]{36}$/i

export function tempIdFor(mutationId: string) {
	return `tmp_${mutationId}`
}

export function isTempId(value: unknown): value is string {
	return typeof value === "string" && TEMP_ID.test(value)
}

export function collectTempIds(value: unknown, found = new Set<string>()): string[] {
	if (isTempId(value)) found.add(value)
	else if (Array.isArray(value)) for (const item of value) collectTempIds(item, found)
	else if (value && typeof value === "object")
		for (const item of Object.values(value)) collectTempIds(item, found)
	return [...found]
}

export function unmappedTempIds(value: unknown, ids: ReadonlyMap<string, string>) {
	return collectTempIds(value).filter(id => !ids.has(id))
}

export function dependentMutationIds(
	items: readonly { id: string; tempId?: string; body: unknown; status?: string }[],
	rootId: string
) {
	const dropped = new Set<string>([rootId])
	let grew = true
	while (grew) {
		grew = false
		const temps = new Set(
			items.flatMap(item => (dropped.has(item.id) && item.tempId ? [item.tempId] : []))
		)
		for (const item of items) {
			if (dropped.has(item.id) || item.status === "synced") continue
			if (collectTempIds(item.body).some(id => temps.has(id))) {
				dropped.add(item.id)
				grew = true
			}
		}
	}
	return [...dropped]
}

export function rewriteTempIds(value: unknown, ids: ReadonlyMap<string, string>): unknown {
	if (typeof value === "string") return ids.get(value) ?? value
	if (Array.isArray(value)) return value.map(item => rewriteTempIds(item, ids))
	if (!value || typeof value !== "object") return value
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [key, rewriteTempIds(item, ids)])
	)
}

export function serverRecordId(body: unknown): string | null {
	if (!body || typeof body !== "object") return null
	const record = body as Record<string, unknown>
	if (typeof record.id === "string" || typeof record.id === "number") return String(record.id)
	for (const key of ["record", "invoice", "data", "result"]) {
		const nested = record[key]
		if (nested && typeof nested === "object" && "id" in nested) {
			const id = (nested as { id?: unknown }).id
			if (typeof id === "string" || typeof id === "number") return String(id)
		}
	}
	return null
}

export function replayOrder<T extends { createdAt: string; id: string }>(items: readonly T[]) {
	return [...items].sort(
		(left, right) =>
			left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id)
	)
}

function recordsOf(data: unknown): Record<string, unknown>[] | null {
	if (Array.isArray(data))
		return data.filter(item => item && typeof item === "object") as Record<string, unknown>[]
	if (!data || typeof data !== "object") return null
	const record = data as Record<string, unknown>
	for (const key of [
		"records",
		"items",
		"results",
		"data",
		"invoices",
		"bills",
		"payments",
		"entries",
		"rows",
	]) {
		if (Array.isArray(record[key])) return recordsOf(record[key])
	}
	return null
}

function withRecords(data: unknown, records: Record<string, unknown>[]) {
	if (Array.isArray(data)) return records
	if (!data || typeof data !== "object") return data
	const record = { ...(data as Record<string, unknown>) }
	for (const key of [
		"records",
		"items",
		"results",
		"data",
		"invoices",
		"bills",
		"payments",
		"entries",
		"rows",
	]) {
		if (Array.isArray(record[key])) {
			record[key] = records
			return record
		}
	}
	return data
}

export function applyOptimistic(
	data: unknown,
	change: { method: string; body: Record<string, unknown>; tempId: string }
) {
	const records = recordsOf(data)
	if (!records) return data
	const method = change.method.toUpperCase()
	const pending = { ...change.body, id: change.body.id ?? change.tempId, pendingSync: true }
	if (method === "POST") return withRecords(data, [pending, ...records])
	if (method === "DELETE")
		return withRecords(
			data,
			records.filter(row => String(row.id) !== String(change.body.id ?? change.tempId))
		)
	return withRecords(
		data,
		records.map(row =>
			String(row.id) === String(change.body.id ?? change.tempId) ? { ...row, ...pending } : row
		)
	)
}

export function rollbackOptimistic(
	data: unknown,
	change: { method: string; body: Record<string, unknown>; tempId: string; previous?: unknown }
) {
	if (change.previous !== undefined) return change.previous
	const records = recordsOf(data)
	if (!records) return data
	const id = String(change.body.id ?? change.tempId)
	if (change.method.toUpperCase() === "POST")
		return withRecords(
			data,
			records.filter(row => String(row.id) !== id)
		)
	return data
}
