"use client"

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react"
import { dehydrate, hydrate } from "@tanstack/react-query"

import { getQueryClient } from "@/services/tanstack-query/query-client"

import { startOfflineRuntime } from "../lib/offline-runtime"
import type { OfflineContext, OfflineMutation, OfflineRuntime } from "../lib/types"

type RuntimeState = Awaited<ReturnType<OfflineRuntime["getState"]>>

type OfflineWorkspace = {
	state: RuntimeState | null
	ready: boolean
	error: string | null
	busy: boolean
	drafts: OfflineMutation[]
	sync: () => Promise<void>
	refresh: () => Promise<void>
	discard: (id: string) => Promise<void>
}

const OfflineWorkspaceContext = createContext<OfflineWorkspace | null>(null)

async function prepareOfflineShell() {
	if (!window.isSecureContext || !("serviceWorker" in navigator) || !("indexedDB" in window)) {
		throw new Error("Offline mode requires a secure connection and browser storage support.")
	}
	const registration = await navigator.serviceWorker.register("/offline-worker.js", {
		scope: "/",
		updateViaCache: "none",
	})
	const candidate = registration.active ?? registration.waiting ?? registration.installing
	if (!candidate) throw new Error("The offline workspace could not be prepared. Please retry.")
	const worker = candidate
	if (worker.state !== "activated") {
		await new Promise<void>((resolve, reject) => {
			const timeout = window.setTimeout(() => {
				worker.removeEventListener("statechange", onChange)
				reject(new Error("The offline workspace is still preparing. Please retry."))
			}, 20_000)
			function onChange() {
				if (worker.state === "activated" || worker.state === "redundant") {
					window.clearTimeout(timeout)
					worker.removeEventListener("statechange", onChange)
					if (worker.state === "activated") resolve()
					else reject(new Error("The offline workspace could not be prepared. Please retry."))
				}
			}
			worker.addEventListener("statechange", onChange)
			onChange()
		})
	}
	await new Promise<void>((resolve, reject) => {
		const channel = new MessageChannel()
		const timeout = window.setTimeout(() => {
			channel.port1.close()
			reject(new Error("The offline workspace is not saved on this device yet. Please retry."))
		}, 20_000)
		channel.port1.onmessage = event => {
			window.clearTimeout(timeout)
			channel.port1.close()
			if (event.data?.ok === true) resolve()
			else reject(new Error("The offline workspace could not be saved on this device."))
		}
		worker.postMessage({ type: "QACCTG_CACHE_OFFLINE_SHELL" }, [channel.port2])
	})
}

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
	const [state, setState] = useState<RuntimeState | null>(null)
	const [drafts, setDrafts] = useState<OfflineMutation[]>([])
	const [shellReady, setShellReady] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)

	useEffect(() => {
		if (!companyId) return
		const client = getQueryClient()
		const key = `query:${userId}:${companyId}`
		let cancelled = false
		let timer = 0
		const persist = () => {
			window.clearTimeout(timer)
			timer = window.setTimeout(() => {
				const runtime = window.qacctgOffline
				if (!runtime?.writeQueryCache) return
				const state = dehydrate(client, {
					shouldDehydrateQuery: query =>
						query.state.status === "success" &&
						!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
				})
				void runtime.writeQueryCache(key, state)
			}, 500)
		}
		void window.qacctgOffline?.readQueryCache(key).then(saved => {
			if (!cancelled && saved && typeof saved === "object") hydrate(client, saved)
		})
		const unsubscribeCache = client.getQueryCache().subscribe(persist)
		return () => {
			cancelled = true
			window.clearTimeout(timer)
			unsubscribeCache()
		}
	}, [companyId, userId])

	useEffect(() => {
		let cancelled = false
		let unsubscribe: (() => void) | undefined
		const controller = new AbortController()
		if (!companyId) return

		async function initialize() {
			setBusy(true)
			try {
				const response = await fetch("/api/v1/offline/context", {
					credentials: "include",
					cache: "no-store",
					signal: controller.signal,
				})
				if (!response.ok) throw new Error("Connect and sign in again to enable offline mode.")
				const payload: unknown = await response.json()
				const context = (
					payload && typeof payload === "object" && "context" in payload ? payload.context : payload
				) as OfflineContext | null
				if (!context || context.userId !== userId || context.companyId !== companyId) {
					throw new Error("Offline access could not be verified for this workspace.")
				}
				if (cancelled) return
				const runtime = startOfflineRuntime()
				await runtime.activate(context)
				if (cancelled) return
				let previousPending = -1
				const update = async () => {
					const next = await runtime.getState()
					if (!cancelled) setState(next)
					const queued = (await runtime.listMutations()).filter(row => row.status !== "synced")
					if (!cancelled) setDrafts(queued)
					if (next.online && previousPending > next.pending) {
						await getQueryClient().invalidateQueries({
							predicate: query =>
								!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
						})
					}
					previousPending = next.pending
				}
				unsubscribe = runtime.onChange(() => void update())
				await update()
				await prepareOfflineShell()
				await runtime.sync()
				await runtime.refresh()
				await update()
				if (!cancelled) setShellReady(true)
			} catch (cause) {
				if (!cancelled) setError(errorMessage(cause))
			} finally {
				if (!cancelled) setBusy(false)
			}
		}
		void initialize()
		return () => {
			cancelled = true
			controller.abort()
			unsubscribe?.()
		}
	}, [companyId, userId])

	const discard = useCallback(async (id: string) => {
		const runtime = window.qacctgOffline
		if (!runtime) return
		setBusy(true)
		setError(null)
		try {
			await runtime.discard(id)
			setState(await runtime.getState())
			setDrafts((await runtime.listMutations()).filter(row => row.status !== "synced"))
			await getQueryClient().invalidateQueries({
				predicate: query =>
					!/session|password|token|authorization/i.test(JSON.stringify(query.queryKey)),
			})
		} catch (cause) {
			setError(errorMessage(cause))
		} finally {
			setBusy(false)
		}
	}, [])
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
		state?.context?.userId === userId && state.context.companyId === companyId ? state : null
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
				drafts: activeState ? drafts : [],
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
