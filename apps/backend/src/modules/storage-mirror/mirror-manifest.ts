import { Pool, type PoolClient } from "pg"

import { databaseConnectionOptions } from "@repo/db/client"

export type MirrorProvider = "local" | "cloud"
export type MirrorOperation = "put" | "delete"
export type MirrorIntentStatus = "staging" | "published" | "abandoned"

export interface MirrorIntentInput {
	generation: string
	operation: MirrorOperation
	/** Generation whose physical objects a delete removes; null means the legacy logical key. */
	sourceGeneration?: string | null
	sha256?: string | null
	size: number
	contentType?: string | null
	metadata?: Record<string, string>
	companyId?: string | null
}

export interface MirrorGeneration {
	key: string
	generation: string
	operation: MirrorOperation
	sourceGeneration: string | null
	sha256: string | null
	size: number
	contentType: string | null
	metadata: Record<string, string>
	companyId: string | null
	status: MirrorIntentStatus
	localAvailable: boolean
	cloudAvailable: boolean
	localAttempts: number
	cloudAttempts: number
	localNextRetryAt: Date
	cloudNextRetryAt: Date
	createdAt: Date
	updatedAt: Date
}

/** Every mutation is scoped to the key protected by the session advisory lock. */
export interface LockedMirrorManifest {
	current(): Promise<MirrorGeneration | null>
	begin(input: MirrorIntentInput): Promise<MirrorGeneration>
	acknowledge(generation: string, provider: MirrorProvider): Promise<void>
	/** Puts require a stored copy; deletes publish first and queue physical cleanup. */
	publish(generation: string): Promise<MirrorGeneration>
	abandon(generation: string): Promise<void>
	/** Reopen repair when a previously confirmed copy disappears or fails its hash. */
	markUnavailable(generation: string, provider: MirrorProvider): Promise<void>
	markRepairFailure(generation: string, provider: MirrorProvider, retryAfter: Date): Promise<void>
}

export interface StorageMirrorManifest {
	withKeyLock<T>(key: string, callback: (store: LockedMirrorManifest) => Promise<T>): Promise<T>
	current(key: string): Promise<MirrorGeneration | null>
	listCurrent(prefix: string, maxKeys: number): Promise<MirrorGeneration[]>
	/** Only the currently published generation is eligible; staged/abandoned intents never repair. */
	dueRepairs(limit: number): Promise<MirrorGeneration[]>
}

export class MirrorManifestBusyError extends Error {
	constructor() {
		super("This file is being changed. Please retry.")
		this.name = "MirrorManifestBusyError"
	}
}

export class MirrorManifestSessionError extends Error {
	constructor() {
		super("The file storage database session was interrupted. Please retry.")
		this.name = "MirrorManifestSessionError"
	}
}

export class MirrorManifestStateError extends Error {
	constructor() {
		super("The file storage operation could not be finalized.")
		this.name = "MirrorManifestStateError"
	}
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const MAX_STORED_BYTES = 20 * 1024 * 1024
const SELECT_CURRENT = `
	SELECT g.* FROM public.storage_mirror_current c
	JOIN public.storage_mirror_generations g ON g.generation = c.generation AND g.logical_key = c.logical_key
	WHERE c.logical_key = $1 AND g.status = 'published'
`

function assertKey(key: string, allowEmpty = false) {
	if (
		typeof key !== "string" ||
		(!allowEmpty && !key) ||
		key.length > 512 ||
		/[\u0000-\u001f\u007f]/.test(key)
	)
		throw new Error("Invalid file storage key")
}

function assertInput(input: MirrorIntentInput) {
	const metadata = input.metadata ?? {}
	if (
		!UUID.test(input.generation) ||
		!["put", "delete"].includes(input.operation) ||
		(input.sourceGeneration != null &&
			(!UUID.test(input.sourceGeneration) || input.sourceGeneration === input.generation)) ||
		!Number.isSafeInteger(input.size) ||
		input.size < 0 ||
		input.size > MAX_STORED_BYTES ||
		(input.companyId != null && !/^[a-zA-Z0-9_-]{1,100}$/.test(input.companyId)) ||
		!metadata ||
		typeof metadata !== "object" ||
		Array.isArray(metadata) ||
		Object.keys(metadata).length > 100 ||
		Object.entries(metadata).some(
			([key, value]) => key.length > 1024 || typeof value !== "string" || value.length > 8192
		) ||
		Buffer.byteLength(JSON.stringify(metadata)) > 65_536
	)
		throw new Error("Invalid file storage intent")
	if (input.operation === "put") {
		if (
			!input.sha256 ||
			!/^[a-f0-9]{64}$/.test(input.sha256) ||
			!input.size ||
			!input.contentType ||
			input.contentType.length > 255 ||
			/[\r\n]/.test(input.contentType) ||
			input.sourceGeneration != null
		)
			throw new Error("Invalid file storage intent")
	} else if (input.size !== 0 || input.sha256 != null || input.contentType != null) {
		throw new Error("Invalid file deletion intent")
	}
}

function fromRow(row: Record<string, any>): MirrorGeneration {
	return {
		key: row.logical_key,
		generation: row.generation,
		operation: row.operation,
		sourceGeneration: row.source_generation,
		sha256: row.sha256,
		size: Number(row.byte_size),
		contentType: row.content_type,
		metadata: row.metadata,
		companyId: row.company_id,
		status: row.status,
		localAvailable: row.local_available,
		cloudAvailable: row.cloud_available,
		localAttempts: row.local_attempts,
		cloudAttempts: row.cloud_attempts,
		localNextRetryAt: new Date(row.local_next_retry_at),
		cloudNextRetryAt: new Date(row.cloud_next_retry_at),
		createdAt: new Date(row.created_at),
		updatedAt: new Date(row.updated_at),
	}
}

function assertLimit(limit: number) {
	if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
		throw new Error("Invalid file storage batch size")
}

type ManifestPool = Pick<Pool, "connect">

function guardedSession(client: PoolClient) {
	let lost = false
	let closed = false
	// pg-pool removes its idle error handler while a connection is checked out.
	// Provider I/O awaits must retain a listener or an async socket error can crash Node.
	const onError = () => {
		lost = true
	}
	client.on("error", onError)
	const assertAlive = () => {
		if (lost || closed) throw new MirrorManifestSessionError()
	}
	return {
		assertAlive,
		async query(config: { text: string; values?: unknown[]; query_timeout: number }) {
			assertAlive()
			const result = await client.query(config)
			assertAlive()
			return result
		},
		release(destroy: boolean) {
			if (closed) return
			closed = true
			try {
				client.release(destroy || lost)
			} finally {
				client.removeListener("error", onError)
			}
		},
	}
}
type GuardedSession = ReturnType<typeof guardedSession>

function query(client: GuardedSession, text: string, values?: unknown[]) {
	const config = { text, values, query_timeout: 5000 }
	return client.query(config)
}

/**
 * Session locks coordinate live I/O without holding an SQL transaction open.
 * Intents and provider acknowledgements commit independently and survive a crash.
 */
export class PostgresStorageMirrorManifest implements StorageMirrorManifest {
	constructor(private readonly pool: ManifestPool) {}

	async current(key: string) {
		assertKey(key)
		const result = await this.withSession(client => query(client, SELECT_CURRENT, [key]))
		return result.rows[0] ? fromRow(result.rows[0]) : null
	}

	async listCurrent(prefix: string, maxKeys: number) {
		assertKey(prefix, true)
		assertLimit(maxKeys)
		const result = await this.withSession(client =>
			query(
				client,
				`
			SELECT g.* FROM public.storage_mirror_current c
			JOIN public.storage_mirror_generations g ON g.generation = c.generation AND g.logical_key = c.logical_key
			WHERE g.status = 'published' AND g.operation = 'put'
				AND left(c.logical_key, length($1::text)) = $1
			ORDER BY c.logical_key LIMIT $2
		`,
				[prefix, maxKeys]
			)
		)
		return result.rows.map(fromRow)
	}

	async dueRepairs(limit: number) {
		assertLimit(limit)
		const result = await this.withSession(client =>
			query(
				client,
				`
			SELECT g.* FROM public.storage_mirror_generations g
			JOIN public.storage_mirror_current c ON c.generation = g.generation AND c.logical_key = g.logical_key
			WHERE g.status = 'published' AND (
				(NOT g.local_available AND g.local_next_retry_at <= now()) OR
				(NOT g.cloud_available AND g.cloud_next_retry_at <= now())
			)
			ORDER BY least(g.local_next_retry_at, g.cloud_next_retry_at), g.generation LIMIT $1
		`,
				[limit]
			)
		)
		return result.rows.map(fromRow)
	}

	private async withSession<T>(callback: (client: GuardedSession) => Promise<T>): Promise<T> {
		const client = guardedSession(await this.pool.connect())
		let failed = false
		try {
			const result = await callback(client)
			client.assertAlive()
			return result
		} catch (error) {
			failed = true
			throw error
		} finally {
			client.release(failed)
		}
	}

	async withKeyLock<T>(
		key: string,
		callback: (store: LockedMirrorManifest) => Promise<T>
	): Promise<T> {
		assertKey(key)
		const client = guardedSession(await this.pool.connect())
		let locked = false
		let failed = false
		try {
			const result = await query(
				client,
				"SELECT pg_try_advisory_lock(hashtextextended($1, 94031)) AS locked",
				[key]
			)
			if (result.rows[0]?.locked !== true) throw new MirrorManifestBusyError()
			locked = true
			const value = await callback(this.lockedStore(client, key))
			client.assertAlive()
			return value
		} catch (error) {
			failed = true
			throw error
		} finally {
			if (locked) {
				try {
					const result = await query(
						client,
						"SELECT pg_advisory_unlock(hashtextextended($1, 94031)) AS unlocked",
						[key]
					)
					if (result.rows[0]?.unlocked !== true) failed = true
				} catch {
					failed = true
				}
			}
			// Destroy questionable sessions rather than return an advisory lock to the pool.
			client.release(failed)
		}
	}

	private lockedStore(client: GuardedSession, key: string): LockedMirrorManifest {
		const changed = (rows: unknown[]) => {
			if (!rows.length) throw new MirrorManifestStateError()
		}
		return {
			current: async () => {
				const result = await query(client, SELECT_CURRENT, [key])
				return result.rows[0] ? fromRow(result.rows[0]) : null
			},
			begin: async input => {
				assertInput(input)
				const result = await query(
					client,
					`
					INSERT INTO public.storage_mirror_generations
					(generation, logical_key, operation, source_generation, sha256, byte_size, content_type, metadata, company_id)
					VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) RETURNING *
				`,
					[
						input.generation,
						key,
						input.operation,
						input.sourceGeneration ?? null,
						input.sha256 ?? null,
						input.size,
						input.contentType ?? null,
						JSON.stringify(input.metadata ?? {}),
						input.companyId ?? null,
					]
				)
				return fromRow(result.rows[0]!)
			},
			acknowledge: async (generation, provider) => {
				if (!UUID.test(generation) || !["local", "cloud"].includes(provider))
					throw new MirrorManifestStateError()
				// Column names come only from the closed provider enum, never a caller string.
				const column = provider === "local" ? "local_available" : "cloud_available"
				const result = await query(
					client,
					`
					UPDATE public.storage_mirror_generations g SET ${column} = true,
						acknowledged_at = coalesce(acknowledged_at, now()), updated_at = now()
					WHERE g.generation = $1 AND g.logical_key = $2 AND (
						g.status = 'staging' OR (g.status = 'published' AND EXISTS (
							SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1
						))
					) RETURNING g.generation
				`,
					[generation, key]
				)
				changed(result.rows)
			},
			publish: async generation => {
				if (!UUID.test(generation)) throw new MirrorManifestStateError()
				// A delete hides the logical key durably before any physical cleanup.
				// Puts still require at least one completed object write before publication.
				// The operation-state transition and current pointer are one atomic statement.
				const result = await query(
					client,
					`
					WITH published AS (
						UPDATE public.storage_mirror_generations SET status = 'published', updated_at = now()
						WHERE generation = $1 AND logical_key = $2 AND status = 'staging'
							AND (operation = 'delete' OR local_available OR cloud_available) RETURNING *
					), pointed AS (
						INSERT INTO public.storage_mirror_current (logical_key, generation)
						SELECT logical_key, generation FROM published
						ON CONFLICT (logical_key) DO UPDATE SET generation = EXCLUDED.generation
						RETURNING generation
					)
					SELECT published.* FROM published JOIN pointed USING (generation)
				`,
					[generation, key]
				)
				changed(result.rows)
				return fromRow(result.rows[0]!)
			},
			abandon: async generation => {
				if (!UUID.test(generation)) throw new MirrorManifestStateError()
				const result = await query(
					client,
					`
					UPDATE public.storage_mirror_generations SET status = 'abandoned', updated_at = now()
					WHERE generation = $1 AND logical_key = $2 AND status = 'staging'
						AND NOT local_available AND NOT cloud_available RETURNING generation
				`,
					[generation, key]
				)
				changed(result.rows)
			},
			markUnavailable: async (generation, provider) => {
				if (!UUID.test(generation) || !["local", "cloud"].includes(provider))
					throw new MirrorManifestStateError()
				const available = provider === "local" ? "local_available" : "cloud_available"
				const retry = provider === "local" ? "local_next_retry_at" : "cloud_next_retry_at"
				const result = await query(
					client,
					`
					UPDATE public.storage_mirror_generations g SET ${available} = false,
						${retry} = now(), updated_at = now()
					WHERE g.generation = $1 AND g.logical_key = $2 AND g.status = 'published'
						AND EXISTS (
							SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1
						) RETURNING g.generation
				`,
					[generation, key]
				)
				changed(result.rows)
			},
			markRepairFailure: async (generation, provider, retryAfter) => {
				if (
					!UUID.test(generation) ||
					!["local", "cloud"].includes(provider) ||
					!(retryAfter instanceof Date) ||
					!Number.isFinite(retryAfter.getTime())
				)
					throw new MirrorManifestStateError()
				const available = provider === "local" ? "local_available" : "cloud_available"
				const attempts = provider === "local" ? "local_attempts" : "cloud_attempts"
				const retry = provider === "local" ? "local_next_retry_at" : "cloud_next_retry_at"
				const result = await query(
					client,
					`
					UPDATE public.storage_mirror_generations g SET ${attempts} = ${attempts} + 1, ${retry} = $3, updated_at = now()
					WHERE g.generation = $1 AND g.logical_key = $2 AND g.status = 'published'
						AND NOT ${available} AND EXISTS (
							SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1
						) RETURNING g.generation
				`,
					[generation, key, retryAfter]
				)
				changed(result.rows)
			},
		}
	}
}

/** Session advisory locks require a direct or session-pooling writer connection. */
export function resolveMirrorSessionDatabaseUrl(
	environment: Record<string, string | undefined> = process.env
): string {
	const explicit =
		environment.STORAGE_MIRROR_DATABASE_URL?.trim() || environment.REALTIME_DATABASE_URL?.trim()
	if (!explicit)
		throw new Error(
			"Configure STORAGE_MIRROR_DATABASE_URL or REALTIME_DATABASE_URL using a direct/session connection to the writer database"
		)
	let url: URL
	try {
		url = new URL(explicit)
	} catch {
		throw new Error("Invalid mirror session database URL")
	}
	if (
		!["postgres:", "postgresql:"].includes(url.protocol) ||
		(url.port === "6543" &&
			(url.hostname.endsWith(".pooler.supabase.com") || url.hostname.endsWith(".supabase.co"))) ||
		url.hostname.includes("-pooler.") ||
		url.searchParams.get("pgbouncer") === "true" ||
		["transaction", "statement"].includes(url.searchParams.get("pool_mode") || "") ||
		["host", "hostaddr", "port"].some(key => url.searchParams.has(key))
	)
		throw new Error("File mirroring requires a direct/session PostgreSQL writer connection")
	if (environment.DATABASE_URL?.trim()) {
		let application: URL
		try {
			application = new URL(environment.DATABASE_URL.trim())
		} catch {
			throw new Error("Invalid application database URL")
		}
		if (application.pathname !== url.pathname)
			throw new Error("File mirroring and application connections must use the same database")
	}
	return explicit
}

const mirrorPoolRegistry = globalThis as typeof globalThis & {
	__quanbyStorageMirrorPools?: Map<string, Pool>
}
const mirrorPools = (mirrorPoolRegistry.__quanbyStorageMirrorPools ??= new Map<string, Pool>())

/** Keep provider I/O session locks out of the authentication/accounting query pool. */
export function createStorageMirrorManifest(
	environment: Record<string, string | undefined> = process.env
): StorageMirrorManifest {
	const connectionString = resolveMirrorSessionDatabaseUrl(environment)
	const configuredMaximum = environment.STORAGE_MIRROR_DB_POOL_MAX?.trim() || "4"
	if (!/^[1-9]\d?$/.test(configuredMaximum) || Number(configuredMaximum) > 20)
		throw new Error("STORAGE_MIRROR_DB_POOL_MAX must be an integer between 1 and 20")
	const configuration = {
		...databaseConnectionOptions(connectionString, environment),
		max: Number(configuredMaximum),
		connectionTimeoutMillis: 3000,
		idleTimeoutMillis: 30000,
		keepAlive: true,
		keepAliveInitialDelayMillis: 10000,
		allowExitOnIdle: true,
	}
	const registryKey = JSON.stringify(configuration)
	let pool = mirrorPools.get(registryKey)
	if (!pool || pool.ending || pool.ended) {
		pool = new Pool(configuration)
		// Idle pool errors must be consumed, just like checked-out session errors.
		// Never print connection URLs, credentials, or raw driver messages.
		pool.on("error", () => {
			console.error(
				"[StorageMirror] An idle PostgreSQL connection failed; later operations reconnect."
			)
		})
		mirrorPools.set(registryKey, pool)
	}
	return new PostgresStorageMirrorManifest(pool)
}
