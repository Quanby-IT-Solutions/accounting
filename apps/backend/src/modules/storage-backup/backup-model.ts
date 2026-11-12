import { createHash } from "node:crypto"
import path from "node:path"

import { assertLocalStorageKey } from "../s3/local-storage"

export class StorageBackupError extends Error {
	constructor(readonly code: string) {
		super(code)
		this.name = "StorageBackupError"
	}
}

export type BackupOptions = {
	execute: boolean
	outputRoot: string
	runId?: string
	resume: boolean
	help: boolean
	databaseOnly: boolean
}

export function parseBackupArguments(
	args: string[],
	environment: NodeJS.ProcessEnv
): BackupOptions {
	const options: BackupOptions = {
		execute: false,
		outputRoot: environment.LOCAL_BACKUP_PATH || "/data/backups",
		resume: false,
		help: false,
		databaseOnly: false,
	}
	const seen = new Set<string>()
	for (let index = 0; index < args.length; index++) {
		const argument = args[index]!
		if (seen.has(argument)) throw new StorageBackupError("BACKUP_INVALID_ARGUMENTS")
		seen.add(argument)
		if (argument === "--execute") options.execute = true
		else if (argument === "--database-only") options.databaseOnly = true
		else if (argument === "--help") options.help = true
		else if (["--output-root", "--run-id", "--resume"].includes(argument)) {
			const value = args[++index]
			if (!value || value.startsWith("--")) throw new StorageBackupError("BACKUP_INVALID_ARGUMENTS")
			if (argument === "--output-root") options.outputRoot = value
			else {
				if (options.runId) throw new StorageBackupError("BACKUP_INVALID_ARGUMENTS")
				options.runId = value
				options.resume = argument === "--resume"
			}
		} else throw new StorageBackupError("BACKUP_INVALID_ARGUMENTS")
	}
	if (options.help && args.length !== 1) throw new StorageBackupError("BACKUP_INVALID_ARGUMENTS")
	if (options.resume && !options.execute)
		throw new StorageBackupError("BACKUP_RESUME_REQUIRES_EXECUTE")
	if (options.runId && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(options.runId))
		throw new StorageBackupError("BACKUP_INVALID_RUN_ID")
	if (
		!path.isAbsolute(options.outputRoot) ||
		path.resolve(options.outputRoot) === path.parse(options.outputRoot).root
	)
		throw new StorageBackupError("BACKUP_INVALID_OUTPUT_ROOT")
	options.outputRoot = path.resolve(options.outputRoot)
	return options
}

export type FileReference = {
	key: string
	expectedSha256?: string
	expectedSize?: number
	generation?: string
	sources: string[]
}

export type BackupIssue = { code: string; source: string; referenceHash?: string }

const LOGICAL_PREFIX =
	/^(?:companies|documents|invoices|profile|signatures|receipt-template-logos|supplier-invoices|payment-proofs|supplier-documents)\//
const FILE_FIELD =
	/(?:logo|image|avatar|attachment|pdf|file|proof|document|storage|signature)(?:[_-]?(?:url|uri|key))?$/i
const HASH = /^[a-f0-9]{64}$/

export type ReferenceConfiguration = {
	bucket?: string
	region?: string
	endpoint?: string
	appUrl?: string
}

/** Never fetch arbitrary URLs. Only configured bucket and app download references become keys. */
export function classifyFileReference(
	value: string,
	field: string,
	config: ReferenceConfiguration,
	structuredFile = false
) {
	if (!FILE_FIELD.test(field) && !(structuredFile && /^(?:key|url|uri)$/.test(field)))
		return { kind: "irrelevant" as const }
	const text = value.trim()
	let key: string | undefined
	if (LOGICAL_PREFIX.test(text)) key = text
	else if (text.startsWith("/upload/file?") || text.startsWith("/api/v1/upload/file?")) {
		const url = new URL(text, "https://reference.invalid")
		key = url.searchParams.get("key") ?? undefined
	} else if (/^https?:\/\//i.test(text)) {
		let url: URL
		try {
			url = new URL(text)
		} catch {
			return { kind: "invalid" as const }
		}
		if (url.username || url.password) return { kind: "invalid" as const }
		const bucket = config.bucket
		const region = config.region
		const awsHosts = bucket
			? new Set([
					`${bucket}.s3.amazonaws.com`,
					...(region
						? [`${bucket}.s3.${region}.amazonaws.com`, `${bucket}.s3-${region}.amazonaws.com`]
						: []),
				])
			: new Set<string>()
		if (url.protocol === "https:" && !url.port && awsHosts.has(url.hostname))
			key = decodePath(url.pathname.slice(1))
		else if (
			bucket &&
			url.protocol === "https:" &&
			!url.port &&
			new Set([
				"s3.amazonaws.com",
				...(region ? [`s3.${region}.amazonaws.com`, `s3-${region}.amazonaws.com`] : []),
			]).has(url.hostname) &&
			url.pathname.startsWith(`/${bucket}/`)
		)
			key = decodePath(url.pathname.slice(bucket.length + 2))
		else if (config.endpoint && bucket) {
			let endpoint: URL
			try {
				endpoint = new URL(config.endpoint)
			} catch {
				return { kind: "invalid" as const }
			}
			const prefix = `${endpoint.pathname.replace(/\/$/, "")}/${bucket}/`
			if (url.origin === endpoint.origin && url.pathname.startsWith(prefix))
				key = decodePath(url.pathname.slice(prefix.length))
		}
		if (!key && config.appUrl) {
			try {
				const app = new URL(config.appUrl)
				if (
					url.origin === app.origin &&
					["/upload/file", "/api/v1/upload/file"].includes(url.pathname)
				)
					key = url.searchParams.get("key") ?? undefined
			} catch {
				/* An invalid app origin is not permission to fetch another host. */
			}
		}
		if (!key) return { kind: "external" as const }
	} else
		return { kind: text && /key$/i.test(field) ? ("invalid" as const) : ("irrelevant" as const) }
	try {
		if (!key) throw new Error()
		assertLocalStorageKey(key)
		if (!LOGICAL_PREFIX.test(key)) throw new Error()
		return { kind: "key" as const, key }
	} catch {
		return { kind: "invalid" as const }
	}
}

function decodePath(value: string) {
	try {
		return decodeURIComponent(value)
	} catch {
		return undefined
	}
}

export class FileInventory {
	readonly files = new Map<string, FileReference>()
	readonly issues: BackupIssue[] = []
	readonly companyIds: string[] = []
	rowsScanned = 0
	tablesScanned = 0
	cloudKeysListed = 0
	retainedHistoricalGenerations = 0
	private readonly issueIds = new Set<string>()

	constructor(private readonly config: ReferenceConfiguration) {}

	issue(code: string, source: string, reference?: string) {
		const referenceHash = reference
			? createHash("sha256").update(reference).digest("hex")
			: undefined
		const id = `${code}:${source}:${referenceHash ?? ""}`
		if (this.issueIds.has(id)) return
		this.issueIds.add(id)
		this.issues.push({ code, source, ...(referenceHash ? { referenceHash } : {}) })
	}

	add(
		key: string,
		source: string,
		expectedSha256?: string,
		expectedSize?: number,
		generation?: string
	) {
		try {
			assertLocalStorageKey(key)
		} catch {
			this.issue("UNSUPPORTED_STORAGE_KEY", source, key)
			return
		}
		const owned = /^(?:companies|invoices|documents)\/([^/]+)\//.exec(key)
		if (!LOGICAL_PREFIX.test(key) || (owned && !this.companyIds.includes(owned[1]!))) {
			this.issue("UNOWNED_STORAGE_REFERENCE", source, key)
			return
		}
		if (expectedSha256 && !HASH.test(expectedSha256)) {
			this.issue("INVALID_FILE_HASH", source, key)
			return
		}
		if (expectedSize !== undefined && (!Number.isSafeInteger(expectedSize) || expectedSize < 0)) {
			this.issue("INVALID_FILE_SIZE", source, key)
			return
		}
		const previous = this.files.get(key)
		if (previous?.expectedSha256 && expectedSha256 && previous.expectedSha256 !== expectedSha256)
			this.issue("CONFLICTING_FILE_HASH", source, key)
		if (
			previous?.expectedSize !== undefined &&
			expectedSize !== undefined &&
			previous.expectedSize !== expectedSize
		)
			this.issue("CONFLICTING_FILE_SIZE", source, key)
		if (previous?.generation && generation && previous.generation !== generation)
			this.issue("CONFLICTING_FILE_GENERATION", source, key)
		this.files.set(key, {
			key,
			sources: [...new Set([...(previous?.sources ?? []), source])].slice(0, 20),
			...(previous?.expectedSha256 || expectedSha256
				? { expectedSha256: previous?.expectedSha256 ?? expectedSha256 }
				: {}),
			...(previous?.expectedSize !== undefined || expectedSize !== undefined
				? { expectedSize: previous?.expectedSize ?? expectedSize }
				: {}),
			...(generation || previous?.generation
				? { generation: generation ?? previous?.generation }
				: {}),
		})
	}

	row(value: Record<string, unknown>, source: string) {
		this.rowsScanned++
		const hash = typeof value.pdf_sha256 === "string" ? value.pdf_sha256 : undefined
		const size = typeof value.byte_size === "number" ? value.byte_size : undefined
		for (const keyField of ["storage_key", "pdf_storage_key"]) {
			if (typeof value[keyField] === "string")
				this.add(value[keyField] as string, `${source}.${keyField}`, hash, size)
		}
		let visited = 0
		const visit = (item: unknown, field: string, depth: number, structuredFile = false) => {
			if (++visited > 100_000 || depth > 30) {
				this.issue("REFERENCE_SCAN_LIMIT", source)
				return
			}
			if (typeof item === "string") {
				const result = classifyFileReference(item, field, this.config, structuredFile)
				if (result.kind === "key") this.add(result.key, `${source}.${field}`)
				else if (result.kind === "external")
					this.issue("EXTERNAL_FILE_REFERENCE", `${source}.${field}`, item)
				else if (result.kind === "invalid")
					this.issue("UNSUPPORTED_FILE_REFERENCE", `${source}.${field}`, item)
			} else if (Array.isArray(item))
				item.forEach(child => visit(child, field, depth + 1, structuredFile))
			else if (item && typeof item === "object") {
				const fileObject =
					structuredFile ||
					/(?:file|attachment|document|proof|upload|signature|logo|image|avatar)/i.test(field) ||
					Object.keys(item).some(name =>
						/^(?:fileName|filename|mimeType|mimetype|contentType|originalName)$/.test(name)
					)
				Object.entries(item).forEach(([name, child]) => visit(child, name, depth + 1, fileObject))
			}
		}
		Object.entries(value).forEach(([field, item]) => visit(item, field, 0))
	}

	summary() {
		const issuesByCode: Record<string, number> = {}
		for (const issue of this.issues) issuesByCode[issue.code] = (issuesByCode[issue.code] ?? 0) + 1
		return {
			tablesScanned: this.tablesScanned,
			rowsScanned: this.rowsScanned,
			fileCount: this.files.size,
			cloudKeysListed: this.cloudKeysListed,
			issueCount: this.issues.length,
			issuesByCode,
			retainedHistoricalGenerationsExcluded: this.retainedHistoricalGenerations,
		}
	}
}
