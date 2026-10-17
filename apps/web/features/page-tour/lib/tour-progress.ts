const TOUR_VERSION = 1

export function tourProgressKey(userId: string, companyId: string | null, pathname: string) {
	return `qacctg:page-tour:v${TOUR_VERSION}:${encodeURIComponent(userId)}:${encodeURIComponent(companyId ?? "setup")}:${encodeURIComponent(pathname)}`
}

export function readTourProgress(key: string) {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(key) ?? "null")
		if (!value || typeof value !== "object") return null
		const record = value as Record<string, unknown>
		if (!Number.isSafeInteger(record.step) || (record.step as number) < 0) return null
		return { step: record.step as number, complete: record.complete === true }
	} catch {
		return null
	}
}

export function saveTourProgress(key: string, step: number, complete = false) {
	try {
		localStorage.setItem(key, JSON.stringify({ step, complete }))
	} catch {
		// The guide remains usable when this browser blocks local storage.
	}
}
