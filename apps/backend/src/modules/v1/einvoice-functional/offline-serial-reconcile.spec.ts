import { assignFinalSerials, planOfflineSync, serialsAreContiguous, syncNotices, unrecordedNotices } from "@repo/contracts/offline-serial-reconcile"
import { downtimeInvoiceCsv, downtimeInvoiceTotals, filterDowntimeInvoices } from "@repo/contracts/downtime-invoice-report"

describe("offline serial reconcile", () => {
	it("orders interleaved online and offline invoices without gaps or duplicates", () => {
		const assigned = assignFinalSerials(100, [
			{
				key: "online",
				source: "online",
				createdAt: "2026-11-30T02:05:00.000Z",
				serverReceivedAt: "2026-11-30T02:05:00.000Z",
				deviceId: "online",
				currentNumber: 101,
				provisionalNumber: null,
				idempotencyKey: null,
			},
			{
				key: "off-1",
				source: "offline",
				createdAt: "2026-11-30T02:00:00.000Z",
				serverReceivedAt: "2026-11-30T02:30:00.000Z",
				deviceId: "device-a",
				currentNumber: null,
				provisionalNumber: 101,
				idempotencyKey: "off-1",
			},
			{
				key: "off-2",
				source: "offline",
				createdAt: "2026-11-30T02:10:00.000Z",
				serverReceivedAt: "2026-11-30T02:30:00.000Z",
				deviceId: "device-a",
				currentNumber: null,
				provisionalNumber: 102,
				idempotencyKey: "off-2",
			},
		])
		expect(assigned.map(row => [row.key, row.finalNumber])).toEqual([
			["off-1", 101],
			["online", 102],
			["off-2", 103],
		])
		expect(serialsAreContiguous(100, assigned.map(row => row.finalNumber))).toBe(true)
	})

	it("is idempotent when the same finals are submitted again", () => {
		const first = planOfflineSync({
			clientWatermark: 7,
			seriesStartNo: 1,
			invoices: [
				{
					key: "online",
					source: "online",
					createdAt: "2026-11-30T05:05:00.000Z",
					serverReceivedAt: "2026-11-30T05:05:00.000Z",
					deviceId: "online",
					currentNumber: 8,
					provisionalNumber: null,
					idempotencyKey: null,
				},
				{
					key: "off-1",
					source: "offline",
					createdAt: "2026-11-30T05:08:00.000Z",
					serverReceivedAt: "2026-11-30T05:10:00.000Z",
					deviceId: "device-a",
					currentNumber: 9,
					provisionalNumber: 8,
					idempotencyKey: "off-1",
				},
			],
		})
		const stored = first.assignments.map(row => ({ ...row, currentNumber: row.finalNumber }))
		const second = planOfflineSync({ clientWatermark: 7, seriesStartNo: 1, invoices: stored })
		expect(second.assignments.map(row => row.finalNumber)).toEqual(
			first.assignments.map(row => row.finalNumber)
		)
		expect(unrecordedNotices(syncNotices(second.assignments), syncNotices(first.assignments))).toEqual([])
		expect(new Set(second.assignments.map(row => row.finalNumber)).size).toBe(second.assignments.length)
	})
})

describe("downtime invoice report", () => {
	it("filters by user and totals the visible rows", () => {
		const rows = filterDowntimeInvoices(
			[
				{
					id: "1",
					source: "offline",
					provisionalNumber: "101",
					finalNumber: "102",
					offlineCreatedAt: "2026-11-30T02:00:00.000Z",
					syncedAt: "2026-11-30T03:00:00.000Z",
					deviceId: "device-a",
					issuedBy: "Anton",
					userId: "anton",
					customerName: "North",
					customerTin: "123",
					vatable: "10.00",
					vat: "1.20",
					exempt: "0.00",
					zeroRated: "0.00",
					total: "11.20",
					status: "draft",
					noticeNumber: "OSAN-000001",
				},
				{
					id: "2",
					source: "paper",
					provisionalNumber: "B-1",
					finalNumber: null,
					offlineCreatedAt: "2026-11-30T04:00:00.000Z",
					syncedAt: null,
					deviceId: null,
					issuedBy: "Mina",
					userId: "mina",
					customerName: "Walk-in",
					customerTin: null,
					vatable: "0.00",
					vat: "0.00",
					exempt: "5.00",
					zeroRated: "0.00",
					total: "5.00",
					status: "recorded",
					noticeNumber: null,
				},
			],
			{ from: "2026-11-30", to: "2026-11-30", deviceOrUser: "Mina" }
		)
		expect(rows.map(row => row.provisionalNumber)).toEqual(["B-1"])
		expect(downtimeInvoiceTotals(rows).total).toBe("5.00")
		expect(
			downtimeInvoiceCsv(
				{
					companyName: "Quanby Trading",
					tin: "000",
					address: "Manila",
					from: "2026-11-30",
					to: "2026-11-30",
					generatedAt: "2026-11-30T08:00:00.000Z",
				},
				rows
			)
		).toContain("Invoices Issued During Downtime (Offline)")
	})
})
