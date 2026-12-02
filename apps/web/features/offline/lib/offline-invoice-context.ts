import type { OfflineContext, OfflineState } from "./types"

/** Reuse only the device's unexpired invoice access while its live session cannot be reached. */
export function preparedOfflineInvoiceContext(
	state: OfflineState | null | undefined,
	online: boolean,
	sessionUserId?: string
): OfflineContext | null {
	const context = state?.context
	if (
		online ||
		!state?.ready ||
		!context?.userId ||
		!context.companyId ||
		Date.parse(context.expiresAt) <= Date.now() ||
		!Number.isFinite(Date.parse(context.expiresAt)) ||
		!context.allowedRoutes.includes("/accounting/sales-invoice") ||
		(sessionUserId && sessionUserId !== context.userId)
	)
		return null
	return context
}
