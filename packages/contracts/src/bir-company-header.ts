/**
 * Company Profile values copied into a BIR form's Part I header.
 * The fields stay editable: a value the preparer has changed is left alone.
 */

export type CompanyHeaderSource = {
	taxpayerTin?: unknown
	taxpayerName?: unknown
	registeredAddress?: unknown
	zipCode?: unknown
	contactNumber?: unknown
	emailAddress?: unknown
	rdoCode?: unknown
}

const HEADER_PATHS: ReadonlyArray<{ path: readonly string[]; source: keyof CompanyHeaderSource }> =
	[
		{ path: ["tin"], source: "taxpayerTin" },
		{ path: ["taxpayerTin"], source: "taxpayerTin" },
		{ path: ["taxpayer", "tin"], source: "taxpayerTin" },
		{ path: ["rdoCode"], source: "rdoCode" },
		{ path: ["taxpayerRdoCode"], source: "rdoCode" },
		{ path: ["taxpayer", "rdoCode"], source: "rdoCode" },
		{ path: ["taxpayerName"], source: "taxpayerName" },
		{ path: ["withholdingAgentName"], source: "taxpayerName" },
		{ path: ["registeredName"], source: "taxpayerName" },
		{ path: ["taxpayer", "name"], source: "taxpayerName" },
		{ path: ["registeredAddress"], source: "registeredAddress" },
		{ path: ["taxpayer", "registeredAddress"], source: "registeredAddress" },
		{ path: ["zipCode"], source: "zipCode" },
		{ path: ["taxpayer", "zipCode"], source: "zipCode" },
		{ path: ["contactNumber"], source: "contactNumber" },
		{ path: ["telephone"], source: "contactNumber" },
		{ path: ["taxpayerContactNumber"], source: "contactNumber" },
		{ path: ["taxpayer", "contactNumber"], source: "contactNumber" },
		{ path: ["emailAddress"], source: "emailAddress" },
		{ path: ["taxpayer", "emailAddress"], source: "emailAddress" },
	]

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

function readPath(record: Record<string, unknown>, path: readonly string[]) {
	let current: unknown = record
	for (const part of path) {
		if (!isRecord(current) || !(part in current)) return undefined
		current = current[part]
	}
	return current
}

function hasPath(record: Record<string, unknown>, path: readonly string[]) {
	let current: unknown = record
	for (let index = 0; index < path.length - 1; index += 1) {
		const part = path[index]!
		if (!isRecord(current) || !(part in current)) return false
		current = current[part]
	}
	return isRecord(current) && path[path.length - 1]! in current
}

function writePath(record: Record<string, unknown>, path: readonly string[], value: string) {
	let current = record
	for (let index = 0; index < path.length - 1; index += 1) {
		const part = path[index]!
		const next = current[part]
		if (!isRecord(next)) return
		current = next
	}
	current[path[path.length - 1]!] = value
}

export function applyCompanyHeader<T extends object>(
	initial: T,
	current: T,
	source: CompanyHeaderSource
): T {
	const next = structuredClone(current) as Record<string, unknown>
	const initialRecord = initial as Record<string, unknown>
	for (const field of HEADER_PATHS) {
		if (!hasPath(next, field.path) || !hasPath(initialRecord, field.path)) continue
		const incoming = source[field.source]
		if (typeof incoming !== "string" || incoming.trim() === "") continue
		const initialValue = readPath(initialRecord, field.path)
		const currentValue = readPath(next, field.path)
		if (typeof currentValue !== "string" || currentValue !== initialValue) continue
		writePath(next, field.path, incoming)
	}
	return next as T
}
