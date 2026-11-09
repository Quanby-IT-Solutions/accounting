"use client"

import {
	createContext,
	useCallback,
	useContext,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"

import {
	clientWorkspaceRequest,
	loadClientWorkspaces,
	type ClientWorkspace,
} from "../api/client-workspaces"
import {
	installWorkspaceSessionGuard,
	switchClientWorkspace,
	type WorkspaceIdentity,
} from "../lib/workspace-session"

type WorkspaceContext = {
	identity: WorkspaceIdentity
	directory: Awaited<ReturnType<typeof loadClientWorkspaces>> | undefined
	isLoading: boolean
	error: string | null
	isSwitching: boolean
	reload: () => Promise<unknown>
	switchTo: (workspace: ClientWorkspace) => Promise<void>
}
const Context = createContext<WorkspaceContext | null>(null)

export function ClientWorkspacesProvider({
	identity,
	children,
}: {
	identity: WorkspaceIdentity
	children: ReactNode
}) {
	const [ready, setReady] = useState(false)
	const [stale, setStale] = useState(false)
	const [isSwitching, setIsSwitching] = useState(false)
	const [switchError, setSwitchError] = useState<string | null>(null)
	const guard = useRef<ReturnType<typeof installWorkspaceSessionGuard> | null>(null)
	const switching = useRef(false)
	useLayoutEffect(() => {
		const current = installWorkspaceSessionGuard(window, identity, () => setStale(true))
		guard.current = current
		setReady(true)
		return () => {
			current.stop()
			if (guard.current === current) guard.current = null
		}
	}, [identity.userId, identity.sessionId, identity.companyId])
	const query = useQuery({
		queryKey: ["client-workspaces", identity.userId, identity.sessionId, identity.companyId],
		enabled: ready && !stale,
		queryFn: ({ signal }) => loadClientWorkspaces(signal),
		staleTime: 30_000,
		retry: false,
	})
	const switchTo = useCallback(
		async (workspace: ClientWorkspace) => {
			if (switching.current || !workspace.canEnter || workspace.isArchived) return
			switching.current = true
			setSwitchError(null)
			setIsSwitching(true)
			try {
				const changed = await switchClientWorkspace(
					workspace.id,
					workspace.tradeName || workspace.name,
					{
						currentCompanyId: identity.companyId,
						confirm: message => window.confirm(message),
						online: () => navigator.onLine,
						offline: window.qacctgOffline,
						request: companyId =>
							clientWorkspaceRequest("/switch", { method: "POST", body: { companyId } }),
						broadcast: companyId => guard.current?.broadcast(companyId),
						pause: () => guard.current?.pause(),
						navigate: path => window.location.assign(path),
					}
				)
				if (!changed) setIsSwitching(false)
			} catch (cause) {
				setSwitchError(
					cause instanceof Error ? cause.message : "Unable to open this client workspace."
				)
				setIsSwitching(false)
			} finally {
				switching.current = false
			}
		},
		[identity.companyId]
	)
	if (!ready)
		return (
			<p role="status" className="text-muted-foreground p-6 text-sm">
				Preparing your workspace…
			</p>
		)
	return (
		<Context.Provider
			value={{
				identity,
				directory: query.data,
				isLoading: query.isPending,
				error: switchError ?? (query.isError ? query.error.message : null),
				isSwitching,
				reload: () => query.refetch(),
				switchTo,
			}}
		>
			<div inert={stale || isSwitching || undefined}>{children}</div>
			{stale || isSwitching ? (
				<div
					className="bg-background/95 fixed inset-0 z-[100] flex items-center justify-center p-6 backdrop-blur-sm"
					role="alertdialog"
					aria-modal="true"
					aria-labelledby="client-workspace-changed-title"
				>
					<div className="bg-card max-w-md space-y-4 rounded-xl border p-6 shadow-lg">
						<h2 id="client-workspace-changed-title" className="text-xl font-semibold">
							{isSwitching ? "Opening client workspace…" : "Your client workspace changed"}
						</h2>
						<p className="text-muted-foreground text-sm">
							{isSwitching
								? "Your saved records and offline drafts stay with their client."
								: "This session changed clients in another tab, or access changed. Reload before continuing so records go to the correct client."}
						</p>
						<Button onClick={() => window.location.assign("/accounting/client-workspaces")}>
							Reload client workspaces
						</Button>
					</div>
				</div>
			) : null}
		</Context.Provider>
	)
}

export function useClientWorkspaces() {
	const value = useContext(Context)
	if (!value) throw new Error("Client workspaces require an authenticated workspace.")
	return value
}

export function ClientWorkspaceSwitcher({ compact = false }: { compact?: boolean }) {
	const { directory, identity, isLoading, error, isSwitching, reload, switchTo } =
		useClientWorkspaces()
	const [expanded, setExpanded] = useState(false)
	const [search, setSearch] = useState("")
	const active = directory?.workspaces.find(workspace => workspace.id === identity.companyId)
	const workspaces = (directory?.workspaces ?? []).filter(
		workspace =>
			!workspace.isArchived &&
			workspace.canEnter &&
			`${workspace.name} ${workspace.tradeName ?? ""} ${workspace.tin ?? ""}`
				.toLowerCase()
				.includes(search.trim().toLowerCase())
	)
	return (
		<div
			className={`min-w-0 rounded-xl border p-2 ${compact ? "w-full sm:max-w-sm" : "group-data-[collapsible=icon]:hidden"}`}
		>
			<button
				type="button"
				className="hover:bg-muted flex w-full min-w-0 flex-col rounded-lg p-2 text-left"
				aria-expanded={expanded}
				aria-controls="client-workspace-options"
				onClick={() => setExpanded(value => !value)}
			>
				<span className="text-muted-foreground text-[10px] font-medium tracking-wide uppercase">
					{directory?.firm?.enabled ? "Client workspace" : "Company workspace"}
				</span>
				<span className="w-full truncate text-sm font-semibold">
					{active?.tradeName ||
						active?.name ||
						(isLoading ? "Loading company…" : "Choose a workspace")}
				</span>
				{active?.tradeName && active.tradeName !== active.name ? (
					<span className="text-muted-foreground w-full truncate text-xs">{active.name}</span>
				) : null}
			</button>
			{expanded ? (
				<div id="client-workspace-options" className="space-y-2 border-t pt-2">
					<input
						aria-label="Find client workspace"
						className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm"
						placeholder="Find a client…"
						value={search}
						onChange={event => setSearch(event.target.value)}
					/>
					<div className="max-h-56 space-y-1 overflow-y-auto">
						{workspaces.map(workspace => (
							<button
								key={workspace.id}
								type="button"
								disabled={isSwitching || workspace.id === identity.companyId}
								aria-current={workspace.id === identity.companyId ? "true" : undefined}
								className="hover:bg-muted disabled:bg-muted w-full rounded-md p-2 text-left text-sm disabled:opacity-70"
								onClick={() => void switchTo(workspace)}
							>
								<span className="block truncate font-medium">
									{workspace.tradeName || workspace.name}
								</span>
								<span className="text-muted-foreground block text-xs">
									{workspace.isHome
										? "Home company"
										: workspace.onboardingFinished
											? "Client"
											: "Continue setup"}
									{workspace.id === identity.companyId ? " · Current" : ""}
								</span>
							</button>
						))}
						{!isLoading && !error && !workspaces.length ? (
							<p className="text-muted-foreground p-2 text-xs">No matching client workspaces.</p>
						) : null}
					</div>
					{error ? (
						<div role="alert" className="text-destructive space-y-1 p-2 text-xs">
							<p>{error}</p>
							<button className="underline" onClick={() => void reload()}>
								Retry client list
							</button>
						</div>
					) : null}
					<Link
						href="/accounting/client-workspaces"
						className="text-primary block rounded-md border p-2 text-center text-xs font-medium"
					>
						Client Workspaces
					</Link>
				</div>
			) : null}
		</div>
	)
}
