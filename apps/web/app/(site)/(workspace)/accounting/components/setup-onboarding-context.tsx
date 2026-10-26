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

const SetupOnboardingContext = createContext({
	active: false,
	state: EMPTY_SETUP_PROGRESS,
	drafts: {} as SetupDrafts,
	storeDraft: (_step: SetupStepKey, _draft: SetupDraft, _companyId: string | null) => {},
	clearDraft: (_step: SetupStepKey) => {},
	refresh: async (): Promise<SetupProgressState | null> => null,
	skipStep: async (_step: SetupStepKey): Promise<SetupProgressState> => EMPTY_SETUP_PROGRESS,
	finishOnboarding: async (): Promise<void> => undefined,
})

export function SetupOnboardingProvider({
	active,
	initialState = EMPTY_SETUP_PROGRESS,
	children,
}: {
	active: boolean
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
		await refresh()
	}

	return (
		<SetupOnboardingContext.Provider
			value={{ active, state, drafts, storeDraft, clearDraft, refresh, skipStep, finishOnboarding }}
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
