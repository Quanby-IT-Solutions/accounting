"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"

import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	EMPTY_SETUP_PROGRESS,
	normalizeSetupProgress,
	type SetupDraft,
	type SetupDrafts,
	type SetupProgressState,
	type SetupStepKey,
} from "@/core/lib/setup-progress"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"

/** Only what the user typed, by form. It is laid over the saved record when the form opens again. */
type TypedSetup = Record<string, Record<string, string | number | boolean>>
type StoredTypedSetup = { companyId: string | null; values: TypedSetup }

const typedSetupKey = (userId: string) => `invoicing-setup-draft:${userId}`

/** Unfinished setup entries stay in this browser, separately for each user and company. */
function readTypedSetup(userId: string | undefined, companyId: string | null): StoredTypedSetup {
	const empty = { companyId, values: {} }
	if (!userId || typeof window === "undefined") return empty
	try {
		const stored = JSON.parse(
			window.localStorage.getItem(typedSetupKey(userId)) ?? "null"
		) as StoredTypedSetup | null
		if (!stored || typeof stored.values !== "object" || !stored.values) return empty
		// Entries typed before the first company existed belong to the company created from them.
		if (stored.companyId && stored.companyId !== companyId) return empty
		return { companyId, values: stored.values }
	} catch {
		return empty
	}
}

/** The workspace reads this once and congratulates the user (features/page-tour/lib/welcome-progress.ts). */
function queueWelcome(userId: string | undefined, companyId: string | null) {
	if (!userId || typeof window === "undefined") return
	const key = `invoicing-welcome:${userId}`
	try {
		const current = JSON.parse(window.localStorage.getItem(key) ?? "null") as object | null
		window.localStorage.setItem(
			key,
			JSON.stringify({ ...current, stage: "congratulations", companyId })
		)
	} catch {
		// Without storage, setup still finishes and the workspace opens as usual.
	}
}

const SetupOnboardingContext = createContext({
	active: false,
	state: EMPTY_SETUP_PROGRESS,
	drafts: {} as SetupDrafts,
	storeDraft: (_step: SetupStepKey, _draft: SetupDraft, _companyId: string | null) => {},
	clearDraft: (_step: SetupStepKey) => {},
	typed: {} as TypedSetup,
	keepTyped: (_form: string, _values: TypedSetup[string]) => {},
	clearTyped: (_form: string) => {},
	refresh: async (): Promise<SetupProgressState | null> => null,
	skipStep: async (_step: SetupStepKey): Promise<SetupProgressState> => EMPTY_SETUP_PROGRESS,
	finishOnboarding: async (): Promise<void> => undefined,
})

export function SetupOnboardingProvider({
	active,
	userId,
	initialState = EMPTY_SETUP_PROGRESS,
	children,
}: {
	active: boolean
	userId?: string
	initialState?: SetupProgressState
	children: ReactNode
}) {
	const [state, setState] = useState(initialState)
	const [draftState, setDraftState] = useState<{ companyId: string | null; values: SetupDrafts }>({
		companyId: initialState.companyId,
		values: {},
	})
	const drafts =
		draftState.companyId === state.companyId || !draftState.companyId ? draftState.values : {}
	const storeDraft = useCallback(
		(step: SetupStepKey, draft: SetupDraft, sourceCompanyId: string | null) => {
			if (sourceCompanyId !== state.companyId) return
			setDraftState(current => {
				const previous =
					current.companyId === state.companyId || !current.companyId ? current.values : {}
				if (
					JSON.stringify(previous[step]) === JSON.stringify(draft) &&
					current.companyId === state.companyId
				)
					return current
				return { companyId: state.companyId, values: { ...previous, [step]: { ...draft } } }
			})
		},
		[state.companyId]
	)
	const clearDraft = useCallback(
		(step: SetupStepKey) =>
			setDraftState(current => {
				const values = { ...current.values }
				delete values[step]
				return { ...current, values }
			}),
		[]
	)
	const [typedState, setTypedState] = useState<StoredTypedSetup>(() =>
		readTypedSetup(active ? userId : undefined, initialState.companyId)
	)
	const typed =
		typedState.companyId === state.companyId || !typedState.companyId ? typedState.values : {}
	const writeTyped = useCallback(
		(change: (values: TypedSetup) => TypedSetup) => {
			if (!active || !userId || typeof window === "undefined") return
			try {
				const values = change(readTypedSetup(userId, state.companyId).values)
				const next = { companyId: state.companyId, values }
				if (Object.keys(values).length)
					window.localStorage.setItem(typedSetupKey(userId), JSON.stringify(next))
				else window.localStorage.removeItem(typedSetupKey(userId))
				setTypedState(next)
			} catch {
				// Storage can be blocked or full. The form keeps working without a stored draft.
			}
		},
		[active, userId, state.companyId]
	)
	const keepTyped = useCallback(
		(form: string, values: TypedSetup[string]) =>
			writeTyped(current => ({ ...current, [form]: { ...current[form], ...values } })),
		[writeTyped]
	)
	const clearTyped = useCallback(
		(form: string) =>
			writeTyped(current => {
				const next = { ...current }
				delete next[form]
				return next
			}),
		[writeTyped]
	)
	useEffect(() => setState(initialState), [initialState])
	const refresh = useCallback(async () => {
		try {
			const response = await fetch("/api/v1/setup/state", { cache: "no-store" })
			if (!response.ok) return null
			const next = normalizeSetupProgress(await response.json())
			setState(next)
			return next
		} catch {
			return null
		}
	}, [])
	useRealtimeRefresh(refresh)

	async function requestProgress(path: string, body?: unknown) {
		const response = await fetch(`/api/v1/setup/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			...(body === undefined ? {} : { body: JSON.stringify(body) }),
		})
		const payload: unknown = await response.json().catch(() => null)
		if (!response.ok)
			throw new Error(
				getApiErrorMessage(payload, "Unable to update setup progress. Please try again.")
			)
		return payload
	}
	async function skipStep(step: SetupStepKey) {
		await requestProgress("skip-step", { step })
		const next = await refresh()
		if (!next)
			throw new Error("Your step was skipped, but setup progress could not refresh. Please reload.")
		return next
	}
	async function finishOnboarding() {
		await requestProgress("finish-onboarding")
		writeTyped(() => ({}))
		queueWelcome(userId, state.companyId)
		await refresh()
	}

	return (
		<SetupOnboardingContext.Provider
			value={{
				active,
				state,
				drafts,
				storeDraft,
				clearDraft,
				typed,
				keepTyped,
				clearTyped,
				refresh,
				skipStep,
				finishOnboarding,
			}}
		>
			{children}
		</SetupOnboardingContext.Provider>
	)
}

export function useSetupOnboardingMode() {
	return useContext(SetupOnboardingContext).active
}
export function useSetupProgress() {
	return useContext(SetupOnboardingContext)
}
