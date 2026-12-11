import { DegradationGate, RedisTimeoutError, withTimeout } from "./degradation-gate"

function makeGate(now: { value: number }) {
	const warn = jest.fn()
	const log = jest.fn()
	const gate = new DegradationGate({
		name: "Test store",
		logger: { warn, log },
		timeoutMs: 20,
		cooldownMs: 1_000,
		logIntervalMs: 60_000,
		now: () => now.value,
	})
	return { gate, warn, log }
}

describe("DegradationGate (risky flow F4)", () => {
	it("returns the primary value while Redis answers", async () => {
		const { gate, warn } = makeGate({ value: 0 })
		await expect(
			gate.run(
				async () => "redis",
				() => "memory"
			)
		).resolves.toBe("redis")
		expect(warn).not.toHaveBeenCalled()
	})

	it("falls back without throwing when Redis errors or hangs past the timeout", async () => {
		const { gate } = makeGate({ value: 0 })
		await expect(
			gate.run(
				() => Promise.reject(new Error("ECONNREFUSED")),
				() => "memory"
			)
		).resolves.toBe("memory")

		const { gate: hung } = makeGate({ value: 0 })
		const started = Date.now()
		await expect(
			hung.run(
				() => new Promise<string>(() => undefined),
				() => "memory"
			)
		).resolves.toBe("memory")
		expect(Date.now() - started).toBeLessThan(250)
	})

	it("skips Redis during the cool-down, then retries and logs the recovery once", async () => {
		const now = { value: 0 }
		const { gate, log } = makeGate(now)
		const primary = jest.fn(() => Promise.reject(new Error("down")))
		await gate.run(primary, () => "memory")
		await gate.run(primary, () => "memory")
		expect(primary).toHaveBeenCalledTimes(1)
		expect(gate.isDegraded).toBe(true)

		now.value = 1_001
		await expect(
			gate.run(
				async () => "redis",
				() => "memory"
			)
		).resolves.toBe("redis")
		expect(gate.isDegraded).toBe(false)
		expect(log).toHaveBeenCalledTimes(1)
	})

	it("logs the loss at most once per minute", async () => {
		const now = { value: 0 }
		const { gate, warn } = makeGate(now)
		const fail = () => Promise.reject(new Error("down"))
		for (let t = 0; t < 60_000; t += 1_001) {
			now.value = t
			await gate.run(fail, () => "memory")
		}
		expect(warn).toHaveBeenCalledTimes(1)
		now.value = 61_000
		await gate.run(fail, () => "memory")
		expect(warn).toHaveBeenCalledTimes(2)
		expect(warn.mock.calls[0][0]).toContain("Test store unreachable (down)")
	})

	it("withTimeout rejects with RedisTimeoutError", async () => {
		await expect(withTimeout(new Promise(() => undefined), 5)).rejects.toBeInstanceOf(
			RedisTimeoutError
		)
	})
})
