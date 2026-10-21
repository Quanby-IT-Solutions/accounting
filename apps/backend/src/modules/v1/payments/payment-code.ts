import { businessDateKey } from "../sales-controls/business-day"

export function paymentCode(id: number, recordedAt: Date) {
	return `PAY-${businessDateKey(recordedAt).slice(0, 4)}-${String(id).padStart(6, "0")}`
}
