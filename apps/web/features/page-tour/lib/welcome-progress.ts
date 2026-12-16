/** What this browser remembers about a user's welcome. Nothing here grants access. */
export interface WelcomeProgress {
	/** Waiting to be shown, for the company whose setup was just finished. */
	stage?: "congratulations" | "terms"
	companyId?: string | null
	terms?: { version: string; companyId: string | null; agreedAt: string }
	tourSeen?: boolean
}

// setup-onboarding-context.tsx writes the first stage under this key when setup is finished.
export const welcomeProgressKey = (userId: string) => `invoicing-welcome:${userId}`

export function readWelcomeProgress(userId: string): WelcomeProgress {
	try {
		const stored: unknown = JSON.parse(
			window.localStorage.getItem(welcomeProgressKey(userId)) ?? "null"
		)
		return stored && typeof stored === "object" ? (stored as WelcomeProgress) : {}
	} catch {
		return {}
	}
}

export function saveWelcomeProgress(userId: string, patch: Partial<WelcomeProgress>) {
	try {
		window.localStorage.setItem(
			welcomeProgressKey(userId),
			JSON.stringify({ ...readWelcomeProgress(userId), ...patch })
		)
	} catch {
		// Storage can be blocked. The welcome still works for this visit.
	}
}

const NEW_ACCOUNT_DAYS = 30
const TOUR_START_PAGES = ["/dashboard", "/accounting/sales-invoice"]

/** The tour opens by itself once, for a new account that lands on one of the first pages. */
export function shouldStartTour({
	progress,
	pathname,
	accountCreatedAt,
	now = Date.now(),
}: {
	progress: WelcomeProgress
	pathname: string
	accountCreatedAt: string | null
	now?: number
}) {
	if (progress.tourSeen || !TOUR_START_PAGES.includes(pathname)) return false
	const created = accountCreatedAt ? Date.parse(accountCreatedAt) : NaN
	return now - created < NEW_ACCOUNT_DAYS * 24 * 60 * 60 * 1000
}
