import assert from "node:assert/strict"
import test from "node:test"

import {
	assignFinalSerials,
	nextProvisionalNumber,
	offlineProvisionalCaption,
	offlineSyncNoticeNumber,
	planOfflineSync,
	serialsAreContiguous,
	syncNotices,
	unrecordedNotices,
} from "../src/offline-serial-reconcile.ts"

const online = (key, createdAt, number, receivedAt = createdAt) => ({
	key,
	source: "online",
	createdAt,
	serverReceivedAt: receivedAt,
	deviceId: "online",
	currentNumber: number,
	provisionalNumber: null,
	idempotencyKey: null,
})

const offline = (key, createdAt, provisional, receivedAt, deviceId, currentNumber = null) => ({
	key,
	source: "offline",
	createdAt,
	serverReceivedAt: receivedAt,
	deviceId,
	currentNumber,
	provisionalNumber: provisional,
	idempotencyKey: key,
})

function finalsOf(lastCommon, parties) {
	const assigned = assignFinalSerials(lastCommon, parties)
	assert.equal(serialsAreContiguous(lastCommon, assigned.map(row => row.finalNumber)), true)
	assert.equal(new Set(assigned.map(row => row.finalNumber)).size, assigned.length)
	assert.equal(assigned.at(-1).finalNumber, lastCommon + assigned.length)
	return assigned
}

test("interleaved online and offline invoices finish in creation-time order", () => {
	const assigned = finalsOf(100, [
		online("online-a", "2026-11-30T02:05:00.000Z", 101),
		offline("device-a-1", "2026-11-30T02:00:00.000Z", 101, "2026-11-30T02:30:00.000Z", "device-a"),
		offline("device-a-2", "2026-11-30T02:10:00.000Z", 102, "2026-11-30T02:30:00.000Z", "device-a"),
	])
	assert.deepEqual(
		assigned.map(row => [row.key, row.finalNumber]),
		[
			["device-a-1", 101],
			["online-a", 102],
			["device-a-2", 103],
		]
	)
	assert.equal(assigned[0].outcome, null)
	assert.equal(assigned[1].renumbered, true)
	assert.equal(assigned[2].outcome, "renumbered")
	assert.equal(assigned.at(-1).key, "device-a-2")
})

test("an earlier online invoice keeps its number and later offline invoices follow it", () => {
	const assigned = finalsOf(100, [
		offline("device-a-1", "2026-11-30T03:05:00.000Z", 101, "2026-11-30T03:20:00.000Z", "device-a"),
		online("online-a", "2026-11-30T03:00:00.000Z", 101),
		offline("device-a-2", "2026-11-30T03:10:00.000Z", 102, "2026-11-30T03:20:00.000Z", "device-a"),
	])
	assert.deepEqual(
		assigned.map(row => [row.key, row.finalNumber]),
		[
			["online-a", 101],
			["device-a-1", 102],
			["device-a-2", 103],
		]
	)
	assert.equal(assigned[0].renumbered, false)
	assert.equal(assigned[1].outcome, "replaced")
	assert.match(assigned[1].reason, /replaced by final No\. 102/)
})

test("equal creation times break by server receive time, then device id", () => {
	const createdAt = "2026-11-30T04:00:00.000Z"
	const byReceive = finalsOf(10, [
		offline("late", createdAt, 11, "2026-11-30T04:02:00.000Z", "device-a"),
		online("early", createdAt, 11, "2026-11-30T04:00:00.000Z"),
	])
	assert.deepEqual(
		byReceive.map(row => row.key),
		["early", "late"]
	)

	const byDevice = finalsOf(10, [
		offline("b", createdAt, 12, "2026-11-30T04:05:00.000Z", "device-b"),
		offline("a", createdAt, 11, "2026-11-30T04:05:00.000Z", "device-a"),
	])
	assert.deepEqual(
		byDevice.map(row => [row.key, row.finalNumber]),
		[
			["a", 11],
			["b", 12],
		]
	)
})

test("re-syncing the same invoices keeps the finals and does not file the notice again", () => {
	const incoming = [
		online("online-a", "2026-11-30T05:05:00.000Z", 8),
		offline("off-1", "2026-11-30T05:00:00.000Z", 8, "2026-11-30T05:10:00.000Z", "device-a"),
		offline("off-2", "2026-11-30T05:08:00.000Z", 9, "2026-11-30T05:10:00.000Z", "device-a"),
	]
	const first = planOfflineSync({ clientWatermark: 7, seriesStartNo: 1, invoices: incoming })
	assert.equal(serialsAreContiguous(first.lastCommonNumber, first.assignments.map(row => row.finalNumber)), true)
	const notices = syncNotices(first.assignments)
	assert.equal(notices.length, 1)
	assert.equal(notices[0].idempotencyKey, "off-2")
	assert.equal(notices[0].finalNumber, 10)
	const stored = first.assignments.map(row => ({ ...row, currentNumber: row.finalNumber }))
	const second = planOfflineSync({ clientWatermark: 7, seriesStartNo: 1, invoices: stored })
	assert.deepEqual(
		second.assignments.map(row => [row.key, row.finalNumber]),
		first.assignments.map(row => [row.key, row.finalNumber])
	)
	assert.equal(second.assignments.length, stored.length)
	assert.deepEqual(
		unrecordedNotices(syncNotices(second.assignments), notices),
		[]
	)
	assert.equal(new Set(second.assignments.map(row => row.finalNumber)).size, second.assignments.length)
})

test("final numbers have no gaps or duplicates across mixed devices", () => {
	const assigned = finalsOf(20, [
		offline("a", "2026-11-30T06:00:00.000Z", 21, "2026-11-30T06:40:00.000Z", "device-b"),
		online("o1", "2026-11-30T06:05:00.000Z", 21),
		offline("b", "2026-11-30T06:02:00.000Z", 21, "2026-11-30T06:40:00.000Z", "device-a"),
		online("o2", "2026-11-30T06:09:00.000Z", 22),
	])
	assert.deepEqual(
		assigned.map(row => row.finalNumber),
		[21, 22, 23, 24]
	)
	assert.equal(assigned.at(-1).key, "o2")
})

test("a device continues from the last known number, including invoices already issued offline", () => {
	assert.equal(nextProvisionalNumber(100, 0), 101)
	assert.equal(nextProvisionalNumber(100, 1), 102)
	assert.equal(nextProvisionalNumber(0, 0), 1)
})

test("the invoice caption keeps the printed offline number and the notice has its own series", () => {
	assert.equal(
		offlineProvisionalCaption(101, "2026-11-30T02:00:00.000Z"),
		"Issued offline as provisional No. 101 on 30 Nov 2026 10:00:00"
	)
	assert.equal(offlineSyncNoticeNumber(1), "OSAN-000001")
	assert.notEqual(offlineSyncNoticeNumber(1).slice(0, 4), "0001")
})
