export type OfflineContext = {
	userId: string
	companyId: string
	/** Verified selected branch; null is an administrator reporting scope. Older contexts omit it. */
	branchId?: number | null
	name: string
	allowedRoutes: string[]
	expiresAt: string
	lastInvoiceNumber?: number
}

export type OfflineKind = "sales-draft" | "schedule" | "backup-plan" | "request"

export type OfflineMutation = {
	id: string
	scope: string
	kind: OfflineKind
	payload: Record<string, unknown>
	title: string
	createdAt: string
	/** Provisional local sales-draft reference; absent on legacy queue records. */
	offlineReference?: string
	/** Legacy replay hint; never an official invoice number. Keep unchanged for queued requests. */
	provisionalNumber?: number
	deviceId?: string
	lastCommonNumber?: number
	status: "pending" | "failed" | "synced"
	error?: string
	result?: {
		recordId: string
		referenceNo: string
		syncedAt?: string
		offlineReference?: string
		offlineCreatedAt?: string
	}
}

export type OfflineSnapshot = {
	key: string
	scope: string
	url: string
	label: string
	data: unknown
	savedAt: string
}

export type OfflineState = {
	context: OfflineContext | null
	online: boolean
	syncing: boolean
	pending: number
	failed: number
	error: string | null
	ready: boolean
}

export type OfflineRuntime = {
	activate(context: OfflineContext): Promise<void>
	/** Stop using the active workspace without deleting its saved records or drafts. */
	suspend(): Promise<void>
	getState(): Promise<OfflineState>
	listSnapshots(): Promise<OfflineSnapshot[]>
	listMutations(): Promise<OfflineMutation[]>
	enqueue(input: {
		kind: OfflineKind
		payload: Record<string, unknown>
		title: string
		dedupe?: boolean
	}): Promise<OfflineMutation>
	readQueryCache(key: string): Promise<unknown>
	writeQueryCache(key: string, value: unknown): Promise<void>
	enqueueRequest(input: {
		method: string
		url: string
		body: Record<string, unknown>
		title: string
	}): Promise<OfflineMutation>
	sync(retryFailed?: boolean): Promise<void>
	discard(id: string): Promise<void>
	refresh(): Promise<void>
	clear(): Promise<void>
	onChange(callback: (state: OfflineState) => void): () => void
}

declare global {
	interface Window {
		qacctgOffline?: OfflineRuntime
	}
}
