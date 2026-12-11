/**
 * BIR offline issuance.
 * While disconnected, a device prints the next number after the last invoice
 * number it has synced. On reconnect the server orders every new online and
 * offline invoice since that common number by creation time and assigns the
 * final serials in that order. The newest invoice receives the latest number.
 * The printed offline number is never discarded.
 */

export const OFFLINE_SYNC_ADJUSTMENT_DOCUMENT_NAME = "Offline Sync Adjustment Notice"

const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/

export type SerialParty = {
	key: string
	source: "online" | "offline"
	createdAt: string
	serverReceivedAt: string
	deviceId: string
	/** Number currently stored. Null when this offline invoice has not been numbered yet. */
	currentNumber: number | null
	/** Number printed on the device. Null for invoices issued online. */
	provisionalNumber: number | null
	idempotencyKey: string | null
}

export type FinalAssignment = SerialParty & {
	finalNumber: number
	/** True when the number stored before this sync is not the final number. */
	renumbered: boolean
	reason: string | null
	/** Set when an offline invoice's printed number is not its final number. */
	outcome: "renumbered" | "replaced" | null
}

export type OfflineSyncNotice = {
	idempotencyKey: string
	invoiceKey: string
	provisionalNumber: number
	finalNumber: number
	outcome: "renumbered" | "replaced"
	reason: string
	createdAt: string
	deviceId: string
}

function wholeNumber(value: number, label: string) {
	if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} is not a valid number.`)
	return value
}

export function parseSerialInstant(value: string) {
	if (!UTC_INSTANT.test(value)) throw new Error("Invoice time must be an exact UTC timestamp.")
	const time = Date.parse(value)
	if (!Number.isFinite(time)) throw new Error("Invoice time must be an exact UTC timestamp.")
	return time
}

/** Creation time, then server receive time, then device id, then a stable key. */
export function compareSerialParties(left: SerialParty, right: SerialParty) {
	const created = parseSerialInstant(left.createdAt) - parseSerialInstant(right.createdAt)
	if (created !== 0) return created
	const received =
		parseSerialInstant(left.serverReceivedAt) - parseSerialInstant(right.serverReceivedAt)
	if (received !== 0) return received
	const device = left.deviceId.localeCompare(right.deviceId)
	if (device !== 0) return device
	return left.key.localeCompare(right.key)
}

export function numericSerial(value: unknown): number | null {
	if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value
	if (typeof value !== "string" || !/^\d+$/.test(value.trim())) return null
	const parsed = Number(value.trim())
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

export function nextProvisionalNumber(lastKnown: number, alreadyIssued: number) {
	wholeNumber(lastKnown, "The last invoice number")
	wholeNumber(alreadyIssued, "The offline invoice count")
	const next = lastKnown + alreadyIssued + 1
	if (!Number.isSafeInteger(next) || next < 1)
		throw new Error("The next provisional number is not valid.")
	return next
}

/**
 * The last number both sides can treat as already settled.
 * A device watermark ahead of the server cannot open a gap, and a watermark
 * behind the series start cannot reuse numbers from before the series.
 */
export function resolveLastCommonNumber(
	clientWatermark: number,
	issuedNumbers: readonly number[],
	seriesStartNo: number
) {
	const start = wholeNumber(seriesStartNo, "The series start")
	const floor = Math.max(0, start - 1)
	const watermark = wholeNumber(clientWatermark, "The last common number")
	const serverHigh = issuedNumbers.reduce((highest, number) => {
		wholeNumber(number, "An issued invoice number")
		return Math.max(highest, number)
	}, floor)
	return Math.min(Math.max(watermark, floor), serverHigh)
}

function conflicted(party: SerialParty, parties: readonly SerialParty[]) {
	if (party.provisionalNumber === null) return false
	return parties.some(
		other =>
			other.key !== party.key &&
			(other.currentNumber === party.provisionalNumber ||
				other.provisionalNumber === party.provisionalNumber)
	)
}

export function assignFinalSerials(lastCommonNumber: number, parties: readonly SerialParty[]) {
	const lastCommon = wholeNumber(lastCommonNumber, "The last common number")
	const ordered = [...parties].sort(compareSerialParties)
	const seen = new Set<string>()
	return ordered.map((party, index): FinalAssignment => {
		if (!party.key) throw new Error("Every invoice in the sync window needs a key.")
		if (seen.has(party.key)) throw new Error("The sync window contains the same invoice twice.")
		seen.add(party.key)
		const finalNumber = lastCommon + index + 1
		if (!Number.isSafeInteger(finalNumber))
			throw new Error("The final invoice number is not valid.")
		const previous = party.currentNumber
		const renumbered = previous !== null && previous !== finalNumber
		const printedDiffers =
			party.source === "offline" &&
			party.provisionalNumber !== null &&
			party.provisionalNumber !== finalNumber
		const replaced = printedDiffers && conflicted(party, ordered)
		const outcome: FinalAssignment["outcome"] = printedDiffers
			? replaced
				? "replaced"
				: "renumbered"
			: null
		const reason = printedDiffers
			? replaced
				? `Provisional No. ${party.provisionalNumber} was already used by another invoice in this sync and was replaced by final No. ${finalNumber}.`
				: `Issued offline as provisional No. ${party.provisionalNumber} and assigned final No. ${finalNumber} so invoices stay in creation-time order.`
			: renumbered
				? `Renumbered from No. ${previous} to No. ${finalNumber} so invoices issued after No. ${lastCommon} stay in creation-time order without gaps or duplicates.`
				: null
		return { ...party, finalNumber, renumbered, reason, outcome }
	})
}

export function serialsAreContiguous(lastCommonNumber: number, finals: readonly number[]) {
	const lastCommon = wholeNumber(lastCommonNumber, "The last common number")
	const ordered = [...finals].sort((left, right) => left - right)
	if (new Set(ordered).size !== ordered.length) return false
	return ordered.every((number, index) => number === lastCommon + index + 1)
}

export function invoicesInSyncWindow(lastCommonNumber: number, parties: readonly SerialParty[]) {
	const lastCommon = wholeNumber(lastCommonNumber, "The last common number")
	return parties.filter(party => {
		if (party.currentNumber === null) return true
		if (party.currentNumber > lastCommon) return true
		return party.provisionalNumber !== null && party.provisionalNumber > lastCommon
	})
}

export function planOfflineSync(input: {
	clientWatermark: number
	seriesStartNo: number
	invoices: readonly SerialParty[]
}) {
	const issued = input.invoices.flatMap(party =>
		party.currentNumber === null ? [] : [party.currentNumber]
	)
	const lastCommonNumber = resolveLastCommonNumber(
		input.clientWatermark,
		issued,
		input.seriesStartNo
	)
	const window = invoicesInSyncWindow(lastCommonNumber, input.invoices)
	const assignments = assignFinalSerials(lastCommonNumber, window)
	return { lastCommonNumber, assignments }
}

export function syncNotices(assignments: readonly FinalAssignment[]): OfflineSyncNotice[] {
	return assignments.flatMap(assignment => {
		if (!assignment.outcome || !assignment.reason || assignment.provisionalNumber === null)
			return []
		if (!assignment.idempotencyKey) return []
		return [
			{
				idempotencyKey: assignment.idempotencyKey,
				invoiceKey: assignment.key,
				provisionalNumber: assignment.provisionalNumber,
				finalNumber: assignment.finalNumber,
				outcome: assignment.outcome,
				reason: assignment.reason,
				createdAt: assignment.createdAt,
				deviceId: assignment.deviceId,
			},
		]
	})
}

/** A repeated sync must not file the same notice for the same final number again. */
export function unrecordedNotices(
	notices: readonly OfflineSyncNotice[],
	recorded: readonly { idempotencyKey: string; finalNumber: number }[]
) {
	const seen = new Set(recorded.map(notice => `${notice.idempotencyKey}:${notice.finalNumber}`))
	return notices.filter(notice => !seen.has(`${notice.idempotencyKey}:${notice.finalNumber}`))
}

export function offlineSyncNoticeNumber(sequence: number) {
	if (!Number.isSafeInteger(sequence) || sequence < 1)
		throw new Error("The adjustment notice number is not valid.")
	return `OSAN-${String(sequence).padStart(6, "0")}`
}

export function formatOfflineIssuedAt(value: string) {
	const time = parseSerialInstant(value)
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-GB", {
			timeZone: "Asia/Manila",
			year: "numeric",
			month: "short",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
			hourCycle: "h23",
		})
			.formatToParts(new Date(time))
			.map(part => [part.type, part.value])
	)
	return `${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`
}

/** Shown on the invoice and PDF when the printed offline number is not the final number. */
export function offlineProvisionalCaption(provisionalNumber: string | number, createdAt: string) {
	const number = String(provisionalNumber).trim()
	if (!number) throw new Error("The provisional number is required.")
	return `Issued offline as provisional No. ${number} on ${formatOfflineIssuedAt(createdAt)}`
}
