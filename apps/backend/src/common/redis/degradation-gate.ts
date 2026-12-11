/**
 * Risky flow F4 (docs/TICKETS.md, RED-1): a counter store that must never hang
 * or fail a request. Each call to Redis is bounded by `timeoutMs`. After a
 * failure the gate opens for `cooldownMs`, so callers go straight to their
 * in-memory fallback instead of paying the timeout on every request; the next
 * call after the cool-down tries Redis again. The loss is logged at most once
 * per `logIntervalMs`, and the recovery once.
 */
export interface GateLogger {
	warn(message: string): void
	log(message: string): void
}

export interface DegradationGateOptions {
	name: string
	logger: GateLogger
	timeoutMs?: number
	cooldownMs?: number
	logIntervalMs?: number
	now?: () => number
}

export const REDIS_COUNTER_TIMEOUT_MS = 250
const DEFAULT_COOLDOWN_MS = 30_000
const DEFAULT_LOG_INTERVAL_MS = 60_000

export class RedisTimeoutError extends Error {
	constructor(ms: number) {
		super(`no reply within ${ms} ms`)
	}
}

export class DegradationGate {
	private readonly timeoutMs: number
	private readonly cooldownMs: number
	private readonly logIntervalMs: number
	private readonly now: () => number
	private openUntil = 0
	private lastLoggedAt = Number.NEGATIVE_INFINITY
	private degraded = false

	constructor(private readonly options: DegradationGateOptions) {
		this.timeoutMs = options.timeoutMs ?? REDIS_COUNTER_TIMEOUT_MS
		this.cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS
		this.logIntervalMs = options.logIntervalMs ?? DEFAULT_LOG_INTERVAL_MS
		this.now = options.now ?? Date.now
	}

	get isDegraded(): boolean {
		return this.degraded
	}

	/**
	 * Run `primary` with the timeout. On a timeout or error, or while the gate is
	 * open, return `fallback()` instead. Never throws `primary`'s error.
	 */
	async run<T>(primary: () => Promise<T>, fallback: () => Promise<T> | T): Promise<T> {
		if (this.now() < this.openUntil) return fallback()
		try {
			const value = await withTimeout(primary(), this.timeoutMs)
			this.recordSuccess()
			return value
		} catch (error) {
			this.recordFailure(error)
			return fallback()
		}
	}

	private recordSuccess(): void {
		if (!this.degraded) return
		this.degraded = false
		this.options.logger.log(
			`${this.options.name} reachable again: counters are shared across replicas again`
		)
	}

	private recordFailure(error: unknown): void {
		const at = this.now()
		this.degraded = true
		this.openUntil = at + this.cooldownMs
		if (at - this.lastLoggedAt < this.logIntervalMs) return
		this.lastLoggedAt = at
		const reason = error instanceof Error ? error.message : String(error)
		this.options.logger.warn(
			`${this.options.name} unreachable (${reason}): counting in this process until it returns; retrying every ${Math.round(this.cooldownMs / 1000)} s`
		)
	}
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	let timer: NodeJS.Timeout | undefined
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new RedisTimeoutError(ms)), ms)
		timer.unref?.()
	})
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
