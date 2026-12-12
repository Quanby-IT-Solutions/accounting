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
	assertCloudDestination(fingerprint: string): Promise<void>
	current(): Promise<MirrorGeneration | null>
	begin(input: MirrorIntentInput): Promise<MirrorGeneration>
	acknowledge(generation: string, provider: MirrorProvider): Promise<void>
	/** Puts require a stored copy; deletes publish first and queue physical cleanup. */
	publish(generation: string): Promise<MirrorGeneration>
	abandon(generation: string): Promise<void>
	/** Reopen repair when a previously confirmed copy disappears or fails its hash. */
	markUnavailable(generation: string, provider: MirrorProvider): Promise<void>
	markRepairFailure(generation: string, provider: MirrorProvider, retryAfter: Date): Promise<void>
	/** A node's WAN failure is not evidence that the shared S3 object disappeared. */
	markCloudUnreachable(generation: string, retryAfter: Date): Promise<void>
}

export interface StorageMirrorManifest {
	assertCloudDestination(fingerprint: string): Promise<void>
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

export class MirrorCloudDestinationMismatchError extends Error {
	constructor() {
		super("The cloud file destination differs from this database's configured mirror destination")
		this.name = "MirrorCloudDestinationMismatchError"
	}
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const MAX_STORED_BYTES = 20 * 1024 * 1024
// Never project v1's global local flag onto an independent disk. Missing node
// state intentionally means unconfirmed/due, including after a v1 upgrade.
const NODE_PROJECTION = `g.*, coalesce(n.local_available, false) AS node_local_available,
	coalesce(n.local_attempts, 0) AS node_local_attempts,
	coalesce(n.cloud_attempts, 0) AS node_cloud_attempts,
	coalesce(n.local_next_retry_at, '-infinity'::timestamptz) AS node_local_next_retry_at,
	coalesce(n.cloud_next_retry_at, '-infinity'::timestamptz) AS node_cloud_next_retry_at`
const SELECT_CURRENT = `
	SELECT ${NODE_PROJECTION} FROM public.storage_mirror_current c
	JOIN public.storage_mirror_generations g ON g.generation = c.generation AND g.logical_key = c.logical_key
	LEFT JOIN public.storage_mirror_nodes n ON n.generation = g.generation AND n.node_id = $2
	WHERE c.logical_key = $1 AND g.status = 'published'
`

export function assertMirrorNodeId(nodeId: string): void {
	if (typeof nodeId !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/.test(nodeId))
		throw new Error("Configure a stable, unique STORAGE_MIRROR_NODE_ID for this deployment")
}

function retryDate(value: unknown): Date {
	// pg represents PostgreSQL -infinity as numeric -Infinity.
	return value === -Infinity || value === "-infinity" || value === null || value === undefined
		? new Date(0)
		: new Date(value as string | number | Date)
}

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
	const { sourceGeneration, companyId, sha256, contentType } = input
	const hasSourceGeneration = sourceGeneration !== null && sourceGeneration !== undefined
	if (
		!UUID.test(input.generation) ||
		!["put", "delete"].includes(input.operation) ||
		(hasSourceGeneration &&
			(!UUID.test(sourceGeneration) || sourceGeneration === input.generation)) ||
		!Number.isSafeInteger(input.size) ||
		input.size < 0 ||
		input.size > MAX_STORED_BYTES ||
		(companyId !== null && companyId !== undefined && !/^[a-zA-Z0-9_-]{1,100}$/.test(companyId)) ||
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
			!sha256 ||
			!/^[a-f0-9]{64}$/.test(sha256) ||
			!input.size ||
			!contentType ||
			contentType.length > 255 ||
			/[\r\n]/.test(contentType) ||
			hasSourceGeneration
		)
			throw new Error("Invalid file storage intent")
	} else if (
		input.size !== 0 ||
		(sha256 !== null && sha256 !== undefined) ||
		(contentType !== null && contentType !== undefined)
	) {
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
		localAvailable: row.node_local_available ?? false,
		cloudAvailable: row.cloud_available,
		localAttempts: row.node_local_attempts ?? 0,
		cloudAttempts: row.node_cloud_attempts ?? 0,
		localNextRetryAt: retryDate(row.node_local_next_retry_at),
		cloudNextRetryAt: retryDate(row.node_cloud_next_retry_at),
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
	constructor(
		private readonly pool: ManifestPool,
		private readonly nodeId: string
	) {
		assertMirrorNodeId(nodeId)
	}

	private async assertSchema(client: GuardedSession) {
		const result = await query(
			client,
			"SELECT version FROM public.storage_mirror_schema WHERE singleton = true"
		)
		if (result.rows.length !== 1 || result.rows[0]?.version !== 2)
			throw new Error(
				"File mirror schema version 2 is required; run the explicit schema upgrade before starting this backend"
			)
	}

	private async verifyCloudDestination(client: GuardedSession, fingerprint: string) {
		if (!/^[a-f0-9]{64}$/.test(fingerprint)) throw new MirrorCloudDestinationMismatchError()
		const read = () =>
			query(
				client,
				`SELECT cloud_destination_fingerprint
			FROM public.storage_mirror_schema WHERE singleton = true AND version = 2`
			)
		const existing = await read()
		if (existing.rows.length !== 1) throw new MirrorCloudDestinationMismatchError()
		const existingFingerprint = existing.rows[0]?.cloud_destination_fingerprint
		if (existingFingerprint === fingerprint) return
		if (existingFingerprint !== null && existingFingerprint !== undefined)
			throw new MirrorCloudDestinationMismatchError()
		// The first correctly configured deployment claims the shared destination.
		// Later nodes cannot silently replace it. Only a digest is persisted.
		const result = await query(
			client,
			`
			UPDATE public.storage_mirror_schema SET cloud_destination_fingerprint = $1
			WHERE singleton = true AND version = 2
				AND cloud_destination_fingerprint IS NULL
			RETURNING cloud_destination_fingerprint
		`,
			[fingerprint]
		)
		if (result.rows.length === 1) return
		// Another deployment may have claimed it while this one was reading.
		const claimed = await read()
		if (claimed.rows.length !== 1 || claimed.rows[0]?.cloud_destination_fingerprint !== fingerprint)
			throw new MirrorCloudDestinationMismatchError()
	}

	async assertCloudDestination(fingerprint: string) {
		await this.withSession(client => this.verifyCloudDestination(client, fingerprint))
	}

	async current(key: string) {
		assertKey(key)
		const result = await this.withSession(client =>
			query(client, SELECT_CURRENT, [key, this.nodeId])
		)
		return result.rows[0] ? fromRow(result.rows[0]) : null
	}

	async listCurrent(prefix: string, maxKeys: number) {
		assertKey(prefix, true)
		assertLimit(maxKeys)
		const result = await this.withSession(client =>
			query(
				client,
				`
			SELECT ${NODE_PROJECTION} FROM public.storage_mirror_current c
			JOIN public.storage_mirror_generations g ON g.generation = c.generation AND g.logical_key = c.logical_key
			LEFT JOIN public.storage_mirror_nodes n ON n.generation = g.generation AND n.node_id = $3
			WHERE g.status = 'published' AND g.operation = 'put'
				AND left(c.logical_key, length($1::text)) = $1
			ORDER BY c.logical_key LIMIT $2
		`,
				[prefix, maxKeys, this.nodeId]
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
			SELECT ${NODE_PROJECTION} FROM public.storage_mirror_generations g
			JOIN public.storage_mirror_current c ON c.generation = g.generation AND c.logical_key = g.logical_key
			LEFT JOIN public.storage_mirror_nodes n ON n.generation = g.generation AND n.node_id = $2
			WHERE g.status = 'published' AND (
				(NOT coalesce(n.local_available, false)
					AND coalesce(n.local_next_retry_at, '-infinity'::timestamptz) <= now()
					AND (g.operation = 'delete' OR coalesce(n.cloud_next_retry_at, '-infinity'::timestamptz) <= now())) OR
				(NOT g.cloud_available AND coalesce(n.cloud_next_retry_at, '-infinity'::timestamptz) <= now())
			)
			ORDER BY least(coalesce(n.local_next_retry_at, '-infinity'::timestamptz),
				coalesce(n.cloud_next_retry_at, '-infinity'::timestamptz)), g.generation LIMIT $1
		`,
				[limit, this.nodeId]
			)
		)
		return result.rows.map(fromRow)
	}

	private async withSession<T>(callback: (client: GuardedSession) => Promise<T>): Promise<T> {
		const client = guardedSession(await this.pool.connect())
		let failed = false
		try {
			await this.assertSchema(client)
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
			await this.assertSchema(client)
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
		const failure = async (
			generation: string,
			provider: MirrorProvider,
			retryAfter: Date,
			requireMissing: boolean
		) => {
			if (
				!UUID.test(generation) ||
				!["local", "cloud"].includes(provider) ||
				!(retryAfter instanceof Date) ||
				!Number.isFinite(retryAfter.getTime())
			)
				throw new MirrorManifestStateError()
			const attempts = provider === "local" ? "local_attempts" : "cloud_attempts"
			const retry = provider === "local" ? "local_next_retry_at" : "cloud_next_retry_at"
			const missing = !requireMissing
				? ""
				: provider === "local"
					? "AND NOT coalesce(n.local_available, false)"
					: "AND NOT g.cloud_available"
			const result = await query(
				client,
				`
				INSERT INTO public.storage_mirror_nodes (node_id, generation, ${attempts}, ${retry})
				SELECT $4, g.generation, 1, $3 FROM public.storage_mirror_generations g
				LEFT JOIN public.storage_mirror_nodes n ON n.generation = g.generation AND n.node_id = $4
				WHERE g.generation = $1 AND g.logical_key = $2 AND g.status = 'published'
					${missing} AND EXISTS (
						SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1
					)
				ON CONFLICT (node_id, generation) DO UPDATE SET
					${attempts} = storage_mirror_nodes.${attempts} + 1, ${retry} = $3, updated_at = now()
				RETURNING generation
			`,
				[generation, key, retryAfter, this.nodeId]
			)
			changed(result.rows)
		}
		return {
			assertCloudDestination: fingerprint => this.verifyCloudDestination(client, fingerprint),
			current: async () => {
				const result = await query(client, SELECT_CURRENT, [key, this.nodeId])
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
					WITH acknowledged AS (
					UPDATE public.storage_mirror_generations g SET ${column} = true,
						acknowledged_at = coalesce(acknowledged_at, now()), updated_at = now()
					WHERE g.generation = $1 AND g.logical_key = $2 AND (
						g.status = 'staging' OR (g.status = 'published' AND EXISTS (
							SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1
						))
					) RETURNING g.generation
					)
					INSERT INTO public.storage_mirror_nodes (node_id, generation, ${provider === "local" ? "local_available" : "cloud_attempts"})
					SELECT $3, generation, ${provider === "local" ? "true" : "0"} FROM acknowledged
					ON CONFLICT (node_id, generation) DO UPDATE SET
						${provider === "local" ? "local_available = true, local_attempts = 0, local_next_retry_at = now()" : "cloud_attempts = 0, cloud_next_retry_at = now()"}, updated_at = now()
					RETURNING generation
				`,
					[generation, key, this.nodeId]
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
					SELECT ${NODE_PROJECTION} FROM published g JOIN pointed USING (generation)
					LEFT JOIN public.storage_mirror_nodes n ON n.generation = g.generation AND n.node_id = $3
				`,
					[generation, key, this.nodeId]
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
				const eligible =
					provider === "cloud"
						? `
					UPDATE public.storage_mirror_generations g SET cloud_available = false, updated_at = now()
					WHERE g.generation = $1 AND g.logical_key = $2 AND g.status = 'published'
						AND EXISTS (SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1)
					RETURNING g.generation`
						: `
					SELECT g.generation FROM public.storage_mirror_generations g
					WHERE g.generation = $1 AND g.logical_key = $2 AND g.status = 'published'
						AND EXISTS (SELECT 1 FROM public.storage_mirror_current c WHERE c.logical_key = $2 AND c.generation = $1)`
				const retry = provider === "local" ? "local_next_retry_at" : "cloud_next_retry_at"
				const result = await query(
					client,
					`
					WITH eligible AS (${eligible})
					INSERT INTO public.storage_mirror_nodes (node_id, generation, ${retry})
					SELECT $3, generation, now() FROM eligible
					ON CONFLICT (node_id, generation) DO UPDATE SET
						${provider === "local" ? "local_available = false," : ""} ${retry} = now(), updated_at = now()
					RETURNING generation
				`,
					[generation, key, this.nodeId]
				)
				changed(result.rows)
			},
			markRepairFailure: (generation, provider, retryAfter) =>
				failure(generation, provider, retryAfter, true),
			markCloudUnreachable: (generation, retryAfter) =>
				failure(generation, "cloud", retryAfter, false),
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
	const nodeId = environment.STORAGE_MIRROR_NODE_ID?.trim() ?? ""
	assertMirrorNodeId(nodeId)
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
	const registryKey = JSON.stringify({ ...configuration, nodeId })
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
	return new PostgresStorageMirrorManifest(pool, nodeId)
}
