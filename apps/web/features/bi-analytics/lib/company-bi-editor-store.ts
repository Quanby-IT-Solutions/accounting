import type { CompanyBiDefinition, CompanyBiDefinitionResponse } from "@repo/contracts/company-bi"

export type CompanyBiSaveStatus = "saved" | "saving" | "error" | "conflict"
export type CompanyBiEditorState = {
	definition: CompanyBiDefinition | null
	committedRevision: number
	updatedAt: string | null
	canEdit: boolean
	status: CompanyBiSaveStatus
	error: string | null
	pending: boolean
}

type Adapter = {
	save: (
		definition: CompanyBiDefinition,
		expectedRevision: number
	) => Promise<CompanyBiDefinitionResponse>
	load: () => Promise<CompanyBiDefinitionResponse>
	onConfirmed?: (response: CompanyBiDefinitionResponse) => void
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

/** One serialized write stream per mounted workspace. Responsive measurement never calls commit. */
export function createCompanyBiEditorStore(adapter: Adapter) {
	let state: CompanyBiEditorState = {
		definition: null,
		committedRevision: 0,
		updatedAt: null,
		canEdit: false,
		status: "saved",
		error: null,
		pending: false,
	}
	let confirmed: CompanyBiDefinitionResponse | null = null
	let deferred: CompanyBiDefinitionResponse | null = null
	let sequence = 0
	let acknowledged = 0
	let inFlight = false
	let active = true
	let paused = false
	let generation = 0
	const listeners = new Set<() => void>()
	const publish = (patch: Partial<CompanyBiEditorState>) => {
		state = { ...state, ...patch }
		listeners.forEach(listener => listener())
	}
	const apply = (response: CompanyBiDefinitionResponse) => {
		confirmed = clone(response)
		acknowledged = sequence
		paused = false
		publish({
			definition: clone(response.definition),
			committedRevision: response.revision,
			updatedAt: response.updatedAt,
			canEdit: response.canEdit,
			status: "saved",
			error: null,
			pending: false,
		})
	}
	const conflict = () => {
		paused = true
		publish({
			status: "conflict",
			pending: true,
			error:
				"Another administrator changed this dashboard. Reload the latest layout before continuing.",
		})
	}

	async function pump() {
		if (
			!active ||
			inFlight ||
			paused ||
			!confirmed ||
			!state.canEdit ||
			!state.definition ||
			sequence === acknowledged
		)
			return
		if (deferred && deferred.revision > confirmed.revision) {
			conflict()
			return
		}
		const sentSequence = sequence
		const sentGeneration = generation
		const draft = clone(state.definition)
		const revision = confirmed.revision
		inFlight = true
		publish({ status: "saving", error: null, pending: true })
		try {
			const response = await adapter.save(draft, revision)
			if (generation !== sentGeneration) return
			confirmed = clone(response)
			acknowledged = sentSequence
			inFlight = false
			const dirty = sequence !== acknowledged
			publish({
				definition: dirty ? state.definition : clone(response.definition),
				committedRevision: response.revision,
				updatedAt: response.updatedAt,
				canEdit: response.canEdit,
				pending: dirty,
				status: dirty ? "saving" : "saved",
			})
			if (active) adapter.onConfirmed?.(response)
			if (deferred && deferred.revision > response.revision) {
				if (dirty) conflict()
				else apply(deferred)
			} else {
				deferred = null
			}
			void pump()
		} catch (error) {
			if (generation !== sentGeneration) return
			inFlight = false
			paused = true
			const status = error && typeof error === "object" && "status" in error ? error.status : null
			if (status === 409) conflict()
			else
				publish({
					status: "error",
					pending: true,
					error: error instanceof Error ? error.message : "Dashboard changes could not be saved.",
				})
		}
	}

	return {
		getSnapshot: () => state,
		subscribe(listener: () => void) {
			listeners.add(listener)
			return () => {
				listeners.delete(listener)
			}
		},
		setActive(value: boolean) {
			active = value
			if (active) void pump()
		},
		receive(response: CompanyBiDefinitionResponse) {
			if (confirmed && response.revision < confirmed.revision) return
			if (!confirmed) {
				apply(response)
				return
			}
			if (inFlight || sequence !== acknowledged || paused) {
				if (!deferred || response.revision > deferred.revision) deferred = clone(response)
				if (!inFlight && response.revision > confirmed.revision) conflict()
				return
			}
			if (response.revision !== confirmed.revision || response.canEdit !== confirmed.canEdit)
				apply(response)
		},
		commit(definition: CompanyBiDefinition) {
			if (
				!active ||
				!state.canEdit ||
				state.status === "conflict" ||
				same(state.definition, definition)
			)
				return
			sequence++
			publish({ definition: clone(definition), pending: true })
			void pump()
		},
		retry() {
			if (state.status !== "error") return
			paused = false
			void pump()
		},
		discard() {
			if (inFlight || !confirmed) return
			apply(deferred && deferred.revision > confirmed.revision ? deferred : confirmed)
			deferred = null
		},
		async reload() {
			if (inFlight) return
			const currentGeneration = ++generation
			try {
				const response = await adapter.load()
				if (generation !== currentGeneration || !active) return
				deferred = null
				apply(response)
				adapter.onConfirmed?.(response)
			} catch (error) {
				if (generation !== currentGeneration) return
				publish({
					error: error instanceof Error ? error.message : "Unable to reload the dashboard.",
				})
			}
		},
	}
}
