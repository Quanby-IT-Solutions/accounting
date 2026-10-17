import {
	ensureIssuedItemWorkflow,
	isPpeCategory as isPpeCategoryBase,
	isSemiExpendableCategory as isSemiExpendableCategoryBase,
	isSuppliesCategory as isSuppliesCategoryBase,
} from "@/features/gam/workflows/issued-item-workflow"

import type { ExpiryRisk, IssuedItemLog, IssuedItemWithExpiry } from "./types"

export function normalize(value: string) {
	return value.trim().toLowerCase()
}

export function normalizeCategory(value: string) {
	return normalize(value)
}

export function isSuppliesCategory(category: string) {
	return isSuppliesCategoryBase(category)
}

export function isSemiExpendableCategory(category: string) {
	return isSemiExpendableCategoryBase(category)
}

export function isPpeCategory(category: string) {
	return isPpeCategoryBase(category)
}

export function extractRole(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

export function extractUserId(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("id" in user)) return null
	const id = (user as { id?: unknown }).id
	return typeof id === "string" ? id : null
}

export function extractUserEmail(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("email" in user)) return null
	const email = (user as { email?: unknown }).email
	return typeof email === "string" ? email : null
}

export function extractUserName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" ? name : null
}

export function formatDateTime(value: string) {
	if (!value) return "—"
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

export function formatDate(value: string) {
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

export function daysUntil(expiryDate: Date | null) {
	if (!expiryDate || Number.isNaN(expiryDate.getTime())) return null
	const now = new Date()
	const ms = expiryDate.getTime() - now.getTime()
	return Math.floor(ms / (1000 * 60 * 60 * 24))
}

export function riskFromDays(daysRemaining: number | null): ExpiryRisk {
	if (daysRemaining === null || Number.isNaN(daysRemaining)) return "No Expiry"
	if (daysRemaining < 0) return "Expired"
	if (daysRemaining <= 30) return "Near Expiry"
	return "Healthy"
}

export function riskBadgeClass(risk: ExpiryRisk) {
	if (risk === "Expired") return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	if (risk === "Near Expiry")
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300"
	if (risk === "Healthy")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

export function getBatchExpiryMeta(expiryDate?: string) {
	if (!expiryDate) {
		return { risk: "No Expiry" as ExpiryRisk, daysRemaining: null as number | null }
	}
	const parsed = new Date(expiryDate)
	const daysRemaining = daysUntil(parsed)
	return {
		risk: riskFromDays(daysRemaining),
		daysRemaining,
	}
}

export function buildExpirySummary(row: IssuedItemLog): IssuedItemWithExpiry["expirySummary"] {
	const item = ensureIssuedItemWorkflow(row)
	const datedBatches = row.batchAllocations
		.map(batch => {
			if (!batch.expiryDate) return null
			const parsed = new Date(batch.expiryDate)
			if (Number.isNaN(parsed.getTime())) return null
			return { expiryDate: batch.expiryDate, parsed }
		})
		.filter((value): value is { expiryDate: string; parsed: Date } => value !== null)

	if (datedBatches.length === 0) {
		return {
			risk: "No Expiry",
			nextExpiryDate: null,
			daysRemaining: null,
			guidance:
				item.status === "Returned"
					? "Already returned to Supply."
					: item.workflow.stage === "issued" && !isSuppliesCategory(item.category)
						? "Waiting for Supply assignment before you can submit actions."
						: "No expiry date found on allocated batches. Coordinate with Supply if needed.",
		}
	}

	const nextExpiry = datedBatches.reduce((earliest, current) =>
		current.parsed.getTime() < earliest.parsed.getTime() ? current : earliest
	)
	const daysRemaining = daysUntil(nextExpiry.parsed)
	const risk = riskFromDays(daysRemaining)

	let guidance = "No immediate action."
	if (item.status === "Returned") {
		guidance = "Already returned to Supply."
	} else if (item.workflow.stage === "for_inspection") {
		guidance = "Supply completed processing. Awaiting Inspection action."
	} else if (item.workflow.stage === "inspection_disposal_required") {
		guidance = "Inspection marked item for disposal. Awaiting disposal report."
	} else if (item.workflow.stage === "closed_active") {
		guidance = "Inspection completed: item remains active."
	} else if (row.endUserActionStatus === "Return Requested") {
		guidance = "Return request submitted. Waiting for Supply processing."
	} else if (row.endUserActionStatus === "Disposal Requested") {
		guidance = "Disposal request submitted. Supply will validate for WMR flow."
	} else if (row.endUserActionStatus === "Loss Reported") {
		guidance = "Loss incident submitted. Supply will process the required report."
	} else if (row.endUserActionStatus === "Damage Reported") {
		guidance = "Damage incident submitted. Supply will process repair/disposal workflow."
	} else if (item.workflow.stage === "issued" && !isSuppliesCategory(item.category)) {
		guidance = "Waiting for Supply assignment before submitting return/loss/damage requests."
	} else if (risk === "Expired") {
		guidance = "Item is expired. Use Request Disposal for WMR/disposal processing."
	} else if (risk === "Near Expiry") {
		guidance = "If not consumable before expiry, use Request Return now."
	}

	return {
		risk,
		nextExpiryDate: nextExpiry.expiryDate,
		daysRemaining,
		guidance,
	}
}
