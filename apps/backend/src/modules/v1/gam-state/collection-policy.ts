import { BadRequestException, ForbiddenException } from "@nestjs/common"

const REPORTS = [
	"pr",
	"ris",
	"stock-card",
	"property-card",
	"iar",
	"rsmi",
	"wmr",
	"ptr",
	"iirup",
	"ppelc",
	"spc",
	"splc",
	"regspi",
	"itr",
	"rrsp",
	"rspi",
	"rpcsp",
	"rlsddsp",
	"iirusp",
	"par",
	"ics",
	"rlsddp",
	"rpci",
	"rpcppe",
]
const PUBLIC_MODULES = new Set([
	...REPORTS.map(code => `reports-${code}`),
	"supply-issued-items",
	"enduser-issued-items",
])
const SUPPLEMENTAL_COLLECTIONS: Record<string, readonly string[]> = {
	"enduser-request-item": ["rows"],
	"return-delivery-tracking": ["rows"],
	"supply-inventory-item": ["items-v3", "movements-v3", "phys-counts-v3", "units-v1"],
	"supply-batch-expiry-monitoring": ["batches", "issue-logs"],
	"reports-compile-reports": ["reports", "packages"],
	"reports-ris": ["records"],
	"supply-picking-criteria": ["rules"],
	"enduser-ppmp": ["rows"],
	"enduser-app": ["rows"],
}

/** Activity-log filters select a public module, never an internal storage key. */
export function companyCollectionLogModule(moduleKey: string, companyId: string) {
	if (!PUBLIC_MODULES.has(moduleKey) && !Object.hasOwn(SUPPLEMENTAL_COLLECTIONS, moduleKey)) {
		throw new ForbiddenException("This module is not available through the generic API")
	}
	return `${moduleKey}:company:${companyId}`
}

/** Browser callers never choose a raw storage namespace or internal collection. */
export function companyCollectionModule(
	moduleKey: string,
	collectionKey: string,
	companyId: string
) {
	if (
		!(PUBLIC_MODULES.has(moduleKey) && collectionKey === "rows") &&
		!(
			Object.hasOwn(SUPPLEMENTAL_COLLECTIONS, moduleKey) &&
			SUPPLEMENTAL_COLLECTIONS[moduleKey]?.includes(collectionKey)
		)
	) {
		throw new ForbiddenException("This collection is not available through the generic API")
	}
	return `${moduleKey}:company:${companyId}`
}

export function validateCollectionPayload(payload: unknown) {
	if (!Array.isArray(payload) || payload.length > 1000)
		throw new BadRequestException("Expected at most 1000 report rows")
	function check(value: unknown, depth: number): void {
		if (depth > 6) throw new BadRequestException("Report data is nested too deeply")
		if (value === null || typeof value === "boolean" || typeof value === "string") return
		if (typeof value === "number" && Number.isFinite(value)) return
		if (Array.isArray(value)) {
			if (value.length > 1000) throw new BadRequestException("Too many nested values")
			value.forEach(item => check(item, depth + 1))
			return
		}
		if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype)
			throw new BadRequestException("Invalid report data")
		for (const [key, child] of Object.entries(value)) {
			if (["__proto__", "prototype", "constructor"].includes(key))
				throw new BadRequestException("Invalid report property")
			check(child, depth + 1)
		}
	}
	for (const row of payload) {
		if (!row || typeof row !== "object" || Array.isArray(row))
			throw new BadRequestException("Expected report row objects")
		check(row, 0)
	}
	if (Buffer.byteLength(JSON.stringify(payload), "utf8") > 1_000_000)
		throw new BadRequestException("Report data exceeds the size limit")
}
