import { redirectQueryValue, safeReturnPath } from "@/core/lib/return-path"
import type { OfflineRuntime } from "@/features/offline/lib/types"

export type WorkspaceIdentity = { userId: string; sessionId: string; companyId: string | null }
export type WorkspaceSwitchEvent = WorkspaceIdentity & { type: "client-workspace-switched" }
const CHANNEL = "qacctg-client-workspaces-v1"
const STORAGE_KEY = "qacctg:client-workspace-switch"

export function isWorkspaceApi(url: URL, origin: string) {
	return (
		url.origin === origin &&
		/^\/api\/(?:v\d+(?:\/|$)|setup(?:\/|$)|accounting(?:\/|$)|ocr(?:\/|$)|proxy(?:\/|$))/.test(
			url.pathname
		) &&
		!/^\/api\/v\d+\/auth(?:\/|$)/.test(url.pathname)
	)
}

export function isWorkspacePage(url: URL, origin: string) {
	return (
		url.origin === origin &&
		/^\/(?:dashboard|accounting|shared|supply|reports|enduser|superadmin|settings|compliance)(?:\/|$)/.test(
			url.pathname
		)
	)
}

export function isSameSessionWorkspaceChange(
	value: unknown,
	identity: WorkspaceIdentity
): value is WorkspaceSwitchEvent {
	if (!value || typeof value !== "object") return false
	const event = value as Partial<WorkspaceSwitchEvent>
	return (
		event.type === "client-workspace-switched" &&
		event.userId === identity.userId &&
		event.sessionId === identity.sessionId &&
		typeof event.companyId === "string" &&
		event.companyId !== identity.companyId
	)
}

/** Bind the tab's rendered identity; these hints never grant access to a company. */
export function installWorkspaceSessionGuard(
	host: Window,
	identity: WorkspaceIdentity,
	onStale: () => void
) {
	const original = host.fetch
	let paused = false
	let disposed = false
	const pause = () => {
		if (paused || disposed) return
		paused = true
		onStale()
	}
	const guarded: typeof fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input), host.location.href)
		if (
			disposed ||
			(!isWorkspaceApi(url, host.location.origin) && !isWorkspacePage(url, host.location.origin))
		)
			return original.call(host, input, init)
		if (paused) throw new Error("This tab’s client workspace changed. Reload before continuing.")
		const headers = new Headers(
			init?.headers ?? (input instanceof Request ? input.headers : undefined)
		)
		if (identity.companyId) {
			headers.set("x-workspace-user-id", identity.userId)
			headers.set("x-workspace-company-id", identity.companyId)
		}
		const response = await original.call(host, input, { ...init, headers })
		if (response.status === 403 || response.status === 409) {
			const payload: unknown = await response
				.clone()
				.json()
				.catch(() => null)
			if (
				payload &&
				typeof payload === "object" &&
				"message" in payload &&
				typeof payload.message === "string" &&
				/workspace changed\. reload before continuing\./i.test(payload.message)
			)
				pause()
		}
		return response
	}
	host.fetch = guarded
	const receive = (value: unknown) => {
		if (isSameSessionWorkspaceChange(value, identity)) pause()
	}
	const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL)
	if (channel) channel.onmessage = event => receive(event.data)
	const storage = (event: StorageEvent) => {
		if (event.key !== STORAGE_KEY || !event.newValue) return
		try {
			receive(JSON.parse(event.newValue))
		} catch {
			/* Ignore unrelated browser storage. */
		}
	}
	host.addEventListener("storage", storage)
	return {
		pause,
		broadcast(companyId: string) {
			const event: WorkspaceSwitchEvent = {
				...identity,
				companyId,
				type: "client-workspace-switched",
			}
			channel?.postMessage(event)
			try {
				host.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...event, at: Date.now() }))
			} catch {
				/* BroadcastChannel remains available without storage. */
			}
		},
		stop() {
			disposed = true
			channel?.close()
			host.removeEventListener("storage", storage)
			if (host.fetch === guarded) host.fetch = original
		},
	}
}

type SwitchDependencies = {
	currentCompanyId: string | null
	confirm: (message: string) => boolean | Promise<boolean>
	online: () => boolean
	offline?:
		| Pick<OfflineRuntime, "getState" | "suspend" | "activate">
		| (() => Pick<OfflineRuntime, "getState" | "suspend" | "activate"> | undefined)
	request: (companyId: string) => Promise<{ companyId: string; redirectTo: string }>
	preferredPath?: string | null
	broadcast: (companyId: string) => void
	pause: () => void
	navigate: (path: string) => void
}

export async function switchClientWorkspace(
	companyId: string,
	name: string,
	dependencies: SwitchDependencies
) {
	if (companyId === dependencies.currentCompanyId) return false
	if (!dependencies.online())
		throw new Error("Connect to the internet before switching client workspaces.")
	if (
		!(await dependencies.confirm(
			`Open ${name}? Save changes in open forms first. Unsaved form changes will close. Saved records and offline drafts stay with their client.`
		))
	)
		return false
	if (!dependencies.online())
		throw new Error("Connect to the internet before switching client workspaces.")
	const offline =
		typeof dependencies.offline === "function" ? dependencies.offline() : dependencies.offline
	const state = await offline?.getState()
	if (state?.syncing)
		throw new Error("Wait for offline drafts to finish syncing before switching clients.")
	let switched = false
	try {
		await offline?.suspend()
		const response = await dependencies.request(companyId)
		if (response.companyId !== companyId)
			throw new Error("The selected client could not be confirmed. Reload and try again.")
		switched = true
		dependencies.broadcast(companyId)
		dependencies.pause()
		const approved = [
			"/accounting/company-profile",
			"/accounting/company-profile?setup=1",
		].includes(response.redirectTo)
			? response.redirectTo
			: "/dashboard"
		const preferred = safeReturnPath(redirectQueryValue(dependencies.preferredPath))
		dependencies.navigate(
			approved === "/dashboard" && preferred !== "/dashboard" ? preferred : approved
		)
		return true
	} catch (cause) {
		if (!switched && state?.context) {
			try {
				await offline?.activate(state.context)
			} catch {
				/* Preserve the switch error; saved drafts are retained for a later reload. */
			}
		}
		throw cause
	}
}
