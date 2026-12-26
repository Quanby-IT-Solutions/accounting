import { describe, expect, it, vi } from "vitest"

import { loadOrCreateReservationIntent } from "./number-reservation-intent"

describe("Offline number reservation intent", () => {
	it("reuses the request ID when the server outcome is missing", () => {
		const values = new Map<string, string>()
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => values.set(key, value),
		}
		const nextId = vi.fn(() => "29a10bbb-3f38-4827-99e3-9302083337ea")
		const original = loadOrCreateReservationIntent(
			storage,
			"north:1:user",
			"register-1",
			"sales_invoice",
			[],
			nextId
		)
		const retry = loadOrCreateReservationIntent(
			storage,
			"north:1:user",
			"register-1",
			"sales_invoice",
			[],
			nextId
		)
		expect(retry).toBe(original)
		expect(nextId).toHaveBeenCalledOnce()
	})

	it("starts a new intent once the earlier reservation is recorded", () => {
		const known = "29a10bbb-3f38-4827-99e3-9302083337ea"
		const fresh = "487c21d5-995e-438e-9212-5100617e8ab9"
		const storage = { getItem: () => known, setItem: vi.fn() }
		const id = loadOrCreateReservationIntent(
			storage,
			"north:1:user",
			"register-1",
			"sales_invoice",
			[{ requestId: known }],
			() => fresh
		)
		expect(id).toBe(fresh)
		expect(storage.setItem).toHaveBeenCalledWith(expect.any(String), fresh)
	})
})
