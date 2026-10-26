"use client"

import {
	useEffect,
	useMemo,
	useRef,
	useSyncExternalStore,
	type Dispatch,
	type SetStateAction,
} from "react"
import { toast } from "sonner"

import { getApiErrorMessage } from "@/core/lib/api-error"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"

import { createCollectionStore, type CollectionAdapter } from "./collection-store"

type Options<T> = { moduleKey: string; collectionKey: string; initialValue: T }
type Store<T> = ReturnType<typeof createCollectionStore<T>>
type WorkspaceIdentity = { userId: string; companyId: string }
const stores = new Map<string, Store<unknown>>()

async function request(url: string, workspace: WorkspaceIdentity, method = "GET", body?: unknown) {
	const response = await fetch(url, {
		method,
		credentials: "same-origin",
		cache: "no-store",
		headers: {
			"Content-Type": "application/json",
			"x-workspace-company-id": workspace.companyId,
			"x-workspace-user-id": workspace.userId,
		},
		...(body === undefined ? {} : { body: JSON.stringify(body) }),
	})
	const data = await response.json().catch(() => null)
	if (!response.ok)
		throw Object.assign(new Error(getApiErrorMessage(data, "Unable to sync shared records.")), {
			status: response.status,
		})
	return data
}

function collectionAdapter<T>(
	moduleKey: string,
	collectionKey: string,
	initialValue: T,
	workspace: WorkspaceIdentity
): CollectionAdapter<T> {
	const url = `/api/v1/gam/state/${encodeURIComponent(moduleKey)}/${encodeURIComponent(collectionKey)}`
	return {
		async read() {
			const data = await request(url, workspace)
			return {
				found: data.found,
				value: data.payload ?? initialValue,
				version: data.updatedAt ?? null,
			}
		},
		async write(value, version) {
			const data = await request(url, workspace, "PUT", {
				payload: value,
				expectedUpdatedAt: version,
			})
			return { version: data.updatedAt }
		},
		async remove(version) {
			await request(url, workspace, "DELETE", { expectedUpdatedAt: version })
		},
	}
}

// Workflow notices append through the notification service; callers never replace
// its internal collection or choose a storage namespace/company identity.
function notificationAdapter<T>(workspace: WorkspaceIdentity): CollectionAdapter<T> {
	let previous: Array<Record<string, unknown>> = []
	return {
		async read() {
			previous = await request("/api/v1/notifications", workspace)
			return { found: true, value: previous as T, version: null }
		},
		async write(value) {
			const rows = value as Array<Record<string, unknown>>
			const known = new Set(previous.map(row => row.id))
			for (const row of rows.filter(row => !known.has(row.id))) {
				await request("/api/v1/notifications/workflow", workspace, "POST", {
					title: row.title,
					message: row.message,
					audience: row.audience,
					deepLink: row.deepLink,
					context: row.context,
				})
			}
			previous = rows
			return { version: null }
		},
		async remove() {
			throw new Error("Notifications are retained; mark them as read instead.")
		},
	}
}

export function useGamCollectionState<T>({ moduleKey, collectionKey, initialValue }: Options<T>) {
	const workspace = useRealtimeWorkspace()
	const initial = useRef(initialValue)
	const scope = workspace?.companyId ? `${workspace.userId}:${workspace.companyId}` : null
	const store = useMemo(() => {
		const key = `${scope}:${moduleKey}:${collectionKey}`
		if (scope && stores.has(key)) return stores.get(key)! as Store<T>
		const identity = workspace?.companyId
			? { userId: workspace.userId, companyId: workspace.companyId }
			: null
		const adapter = scope
			? moduleKey === "system-notifications" && collectionKey === "items"
				? notificationAdapter<T>(identity!)
				: collectionAdapter(moduleKey, collectionKey, initial.current, identity!)
			: {
					async read() {
						return { found: false, value: initial.current, version: null }
					},
					async write() {
						throw new Error("A company workspace is required to save records.")
					},
					async remove() {
						throw new Error("A company workspace is required to change records.")
					},
				}
		const entry = createCollectionStore(initial.current, adapter, message => {
			toast.error(message, {
				action: {
					label: "Reload",
					onClick: () => {
						void entry.reload()
					},
				},
			})
		})
		if (scope) stores.set(key, entry as Store<unknown>)
		return entry
	}, [scope, moduleKey, collectionKey])
	const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
	useEffect(() => {
		void store.refresh()
	}, [store])
	useRealtimeRefresh(store.refresh, { enabled: Boolean(scope) })
	return {
		...state,
		setValue: store.setValue as Dispatch<SetStateAction<T>>,
		reload: store.reload,
		reset: store.reset,
	}
}
