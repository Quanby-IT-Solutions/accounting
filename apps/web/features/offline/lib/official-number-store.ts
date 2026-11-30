import {
	issueNextOfficialNumber,
	officialNumberNotice,
	officialNumbersRemaining,
	type DeviceOfficialBlock,
} from "@repo/contracts/bir-functional"

const BLOCK_KEY = "qacctg.official-number-block"
const DEVICE_KEY = "qacctg.official-device-id"

export function officialDeviceId() {
	const existing = window.localStorage.getItem(DEVICE_KEY)
	if (existing && /^[A-Za-z0-9_-]{4,64}$/.test(existing)) return existing
	const created = crypto.randomUUID()
	window.localStorage.setItem(DEVICE_KEY, created)
	return created
}

export function readOfficialBlock(): DeviceOfficialBlock | null {
	try {
		const raw = window.localStorage.getItem(BLOCK_KEY)
		if (!raw) return null
		const parsed = JSON.parse(raw) as DeviceOfficialBlock
		if (
			!parsed ||
			!Number.isInteger(parsed.id) ||
			!Number.isInteger(parsed.startNo) ||
			!Number.isInteger(parsed.endNo) ||
			!Number.isInteger(parsed.nextNo) ||
			!/^[A-Za-z0-9_-]{4,64}$/.test(parsed.deviceId) ||
			!/^\d{5}$/.test(parsed.branchCode)
		)
			return null
		return parsed
	} catch {
		return null
	}
}

export function writeOfficialBlock(block: DeviceOfficialBlock) {
	window.localStorage.setItem(BLOCK_KEY, JSON.stringify(block))
}

export function officialBlockStatus(block: DeviceOfficialBlock) {
	return officialNumberNotice(officialNumbersRemaining(block))
}

/** Consume the next local official number. Null means this device has no reserved block yet. */
export function claimStoredOfficialNumber():
	{ number: number; deviceId: string; branchCode: string } | { error: string } | null {
	const block = readOfficialBlock()
	if (!block) return null
	const issued = issueNextOfficialNumber(block)
	if ("error" in issued) return issued
	writeOfficialBlock(issued.block)
	return {
		number: issued.number,
		deviceId: issued.block.deviceId,
		branchCode: issued.block.branchCode,
	}
}
