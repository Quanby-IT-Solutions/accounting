"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { dehydrate, hydrate, useQueryClient } from "@tanstack/react-query"

import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import { hasSavedOfflinePage, prepareOfflineShell } from "../lib/offline-preparation"
import { startOfflineRuntime } from "../lib/offline-runtime"
import type { OfflineContext, OfflineMutation, OfflineRuntime } from "../lib/types"

type RuntimeState = Awaited<ReturnType<OfflineRuntime["getState"]>>

type OfflineWorkspace = {
	state: RuntimeState | null
	ready: boolean
	error: string | null
	busy: boolean
	drafts: OfflineMutation[]
	/** Recent durable acknowledgments, separate from pending intents. */
	syncedDrafts: OfflineMutation[]
	sync: () => Promise<void>
	refresh: () => Promise<void>
	discard: (id: string) => Promise<void>
}

const OfflineWorkspaceContext = createContext<OfflineWorkspace | null>(null)

function errorMessage(error: unknown) {
	return error instanceof Error
		? error.message
		: "Offline mode could not be prepared. Please retry."
}

export function OfflineProvider({
	userId,
	companyId,
	children,
}: {
	userId: string
	companyId: string | null
	children: ReactNode
}) {
	const branchWorkspace = useOptionalBranchWorkspaces()
	const queryClient = useQueryClient()
	const branchId = branchWorkspace?.branchId
	const hasBranchScope = Boolean(branchWorkspace)
	const [state, setState] = useState<RuntimeState | null>(null)
	const [drafts, setDrafts] = useState<OfflineMutation[]>([])
	const [shellReady, setShellReady] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)

	useEffect(() => {
		if (!companyId) return
		let cancelled = false
		let unsubscribe: (() => void) | undefined
		let unsubscribeCache: (() => void) | undefined
		let timer = 0
		let restored = false
		const controller = new AbortController()
		const runtime = startOfflineRuntime()
		const client = queryClient
		const key = `query:${userId}:${companyId}${hasBranchScope ? `:branch:${branchId ?? "all"}` : ""}`
		const matches = (next: RuntimeState) =>
			next.context?.userId === userId &&
			next.context.companyId === companyId &&
			(!hasBranchScope ||
				(Object.hasOwn(next.context, "branchId") && next.context.branchId === branchId))
		setShellReady(false)
		setError(null)
		setBusy(true)

		const persist = () => {
			window.clearTimeout(timer)
			timer = window.setTimeout(() => {
				if (cancelled) return
				const saved = dehydrate(client, {
					shouldDehydrateQuery: query =>
						query.state.status === "success" &&
						query.meta?.storeOffline !== false &&
						!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
				})
				void runtime.writeQueryCache(key, saved).catch(() => undefined)
			}, 500)
		}
		const restoreQueries = async () => {
			if (restored) return
			const saved = await runtime.readQueryCache(key)
			if (cancelled) return
			if (saved && typeof saved === "object") hydrate(client, saved)
			// Restore first so a failed cold-load query cannot overwrite the saved copy.
			restored = true
			unsubscribeCache = client.getQueryCache().subscribe(persist)
			persist()
		}
		let previousPending = -1
		const update = async () => {
			const next = await runtime.getState()
			const queued = matches(next) ? await runtime.listMutations() : []
			if (cancelled) return
			setState(matches(next) ? next : null)
			setDrafts(queued)
			if (matches(next) && next.online && previousPending > next.pending) {
				void client.invalidateQueries({
					predicate: query =>
						!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
				})
			}
			previousPending = next.pending
		}

		async function initialize() {
			try {
				// IndexedDB and the fetch shim must start before any online-only session request.
				const saved = await runtime.getState()
				if (cancelled) return
				if (matches(saved)) await restoreQueries()
				unsubscribe = runtime.onChange(() => void update())
				await update()
				if (cancelled) return
				if (!navigator.onLine) {
					if (!matches(saved))
						throw new Error("Open this company online first to prepare its offline workspace.")
					const pageSaved = await hasSavedOfflinePage()
					if (!cancelled) setShellReady(pageSaved)
					return
				}
				const response = await fetch("/api/v1/offline/context", {
					credentials: "include",
					cache: "no-store",
					signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
				})
				if (!response.ok) {
					if (response.status === 401 || response.status === 403) {
						await runtime.suspend()
						await update()
					}
					throw new Error("Connect and sign in again to enable offline mode.")
				}
				const payload: unknown = await response.json()
				const context = (
					payload && typeof payload === "object" && "context" in payload ? payload.context : payload
				) as OfflineContext | null
				if (
					!context ||
					context.userId !== userId ||
					context.companyId !== companyId ||
					(hasBranchScope && context.branchId !== branchId)
				) {
					throw new Error("Offline access could not be verified for this workspace.")
				}
				if (cancelled) return
				await runtime.activate(context)
				if (cancelled) return
				await restoreQueries()
				await update()
				if (cancelled) return
				await prepareOfflineShell()
				if (cancelled) return
				setShellReady(true)
				await runtime.sync()
				if (cancelled) return
				await runtime.refresh()
				await update()
			} catch (cause) {
				if (cancelled) return
				const saved = await runtime.getState()
				if (cancelled) return
				const connectionFailed =
					cause instanceof TypeError ||
					(cause instanceof Error && ["TimeoutError", "NetworkError"].includes(cause.name))
				if (matches(saved) && connectionFailed && !controller.signal.aborted) {
					await restoreQueries()
					if (cancelled) return
					const pageSaved = await hasSavedOfflinePage()
					if (!cancelled) setShellReady(pageSaved)
				} else setError(errorMessage(cause))
			} finally {
				if (!cancelled) setBusy(false)
			}
		}
		void initialize()
		return () => {
			cancelled = true
			controller.abort()
			window.clearTimeout(timer)
			unsubscribe?.()
			unsubscribeCache?.()
		}
	}, [companyId, userId, branchId, hasBranchScope, queryClient])

	const discard = useCallback(
		async (id: string) => {
			const runtime = window.qacctgOffline
			if (!runtime) return
			setBusy(true)
			setError(null)
			try {
				await runtime.discard(id)
				setState(await runtime.getState())
				setDrafts(await runtime.listMutations())
				await queryClient.invalidateQueries({
					predicate: query =>
						!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
				})
			} catch (cause) {
				setError(errorMessage(cause))
			} finally {
				setBusy(false)
			}
		},
		[queryClient]
	)
	const perform = useCallback(async (action: "sync" | "refresh") => {
		const runtime = window.qacctgOffline
		if (!runtime) {
			setError("Connect and reload this workspace to prepare offline mode.")
			return
		}
		setBusy(true)
		setError(null)
		try {
			if (action === "refresh") {
				await prepareOfflineShell()
				setShellReady(true)
			}
			if (action === "sync") await runtime.sync(true)
			else await runtime.refresh()
			setState(await runtime.getState())
		} catch (cause) {
			setError(errorMessage(cause))
		} finally {
			setBusy(false)
		}
	}, [])
	const activeState =
		state?.context?.userId === userId &&
		state.context.companyId === companyId &&
		(!hasBranchScope ||
			(Object.hasOwn(state.context, "branchId") && state.context.branchId === branchId))
			? state
			: null
	const unsyncedCount = (activeState?.pending ?? 0) + (activeState?.failed ?? 0)
	useEffect(() => {
		if (!unsyncedCount) return
		const warn = (event: BeforeUnloadEvent) => {
			event.preventDefault()
			event.returnValue = ""
		}
		window.addEventListener("beforeunload", warn)
		return () => window.removeEventListener("beforeunload", warn)
	}, [unsyncedCount])

	return (
		<OfflineWorkspaceContext.Provider
			value={{
				state: activeState,
				ready: Boolean(activeState?.ready && shellReady),
				error: error ?? state?.error ?? null,
				busy,
				drafts: activeState ? drafts.filter(row => row.status !== "synced") : [],
				syncedDrafts: activeState
					? drafts
							.filter(row => row.status === "synced")
							.slice(-20)
							.reverse()
					: [],
				sync: () => perform("sync"),
				refresh: () => perform("refresh"),
				discard,
			}}
		>
			{children}
		</OfflineWorkspaceContext.Provider>
	)
}

export function useOfflineWorkspace() {
	return useContext(OfflineWorkspaceContext)
}

/** An explicit sign-out removes this browser's saved company data and pending drafts. */
export async function confirmOfflineSignOut() {
	const runtime = window.qacctgOffline
	if (!runtime) return true
	const state = await runtime.getState()
	const unsynced = state.pending + state.failed
	return (
		unsynced === 0 ||
		window.confirm(
			`You have ${unsynced} unsynced offline invoice${unsynced === 1 ? "" : "s"} still only on this device. Signing out deletes them before they reach the server. Sync first, then sign out. Continue signing out?`
		)
	)
}

export async function clearOfflineDataAfterSignOut() {
	await window.qacctgOffline?.clear()
}
