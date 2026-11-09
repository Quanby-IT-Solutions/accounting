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
import { ArrowDown01Icon, ArrowRight01Icon, Building03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/core/components/ui/command"
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverTitle,
	PopoverTrigger,
} from "@/core/components/ui/popover"

import {
	clientWorkspaceRequest,
	loadClientWorkspaces,
	type ClientWorkspace,
} from "../api/client-workspaces"
import { clientWorkspaceSelector } from "../lib/client-workspace-selector"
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
	const selector = clientWorkspaceSelector(directory)
	const active = directory?.workspaces.find(workspace => workspace.id === identity.companyId)
	if (!selector.visible) return null
	const activeName = active?.tradeName || active?.name || "Select a client"
	function changeOpen(next: boolean) {
		setExpanded(next)
		if (!next) setSearch("")
	}
	function option(workspace: ClientWorkspace) {
		const current = workspace.id === identity.companyId
		return (
			<CommandItem
				key={workspace.id}
				value={`${workspace.id} ${workspace.name} ${workspace.tradeName ?? ""} ${workspace.tin ?? ""}`}
				data-checked={current}
				aria-current={current ? "true" : undefined}
				disabled={isSwitching}
				className="data-[checked=true]:bg-primary/5 gap-2.5 rounded-lg px-2.5 py-2.5"
				onSelect={() => {
					if (current) changeOpen(false)
					else void switchTo(workspace)
				}}
			>
				<span
					aria-hidden="true"
					className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${current ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
				>
					{(workspace.tradeName || workspace.name).trim().slice(0, 2).toUpperCase()}
				</span>
				<span className="min-w-0 flex-1">
					<span className="flex items-center gap-2">
						<span className="truncate text-sm font-medium">
							{workspace.tradeName || workspace.name}
						</span>
						{current ? (
							<span className="text-primary shrink-0 text-[10px] font-medium">Current</span>
						) : null}
					</span>
					<span className="text-muted-foreground mt-0.5 block truncate text-[11px]">
						{workspace.isHome
							? "Firm workspace"
							: workspace.tradeName && workspace.tradeName !== workspace.name
								? workspace.name
								: workspace.tin
									? `TIN ${workspace.tin}`
									: workspace.onboardingFinished
										? "Client workspace"
										: "Continue setup"}
					</span>
				</span>
			</CommandItem>
		)
	}
	return (
		<div
			className={`min-w-0 ${compact ? "w-full sm:max-w-sm" : "group-data-[collapsible=icon]:hidden"}`}
		>
			<Popover open={expanded} onOpenChange={changeOpen}>
				<PopoverTrigger
					render={
						<Button
							type="button"
							variant="ghost"
							role="combobox"
							aria-expanded={expanded}
							aria-label={`Select client workspace, current ${activeName}`}
							disabled={isSwitching}
							className="border-sidebar-border/80 bg-sidebar-accent/30 hover:bg-sidebar-accent flex h-auto min-h-16 w-full justify-start gap-2.5 rounded-xl border px-3 py-2.5 text-left shadow-none"
						/>
					}
				>
					<span
						aria-hidden="true"
						className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg"
					>
						<HugeiconsIcon icon={Building03Icon} strokeWidth={1.8} className="size-4.5" />
					</span>
					<span className="min-w-0 flex-1">
						<span className="text-muted-foreground block text-[10px] leading-4 font-medium tracking-wider uppercase">
							Select client
						</span>
						<span className="block truncate text-[13px] leading-5 font-semibold">{activeName}</span>
					</span>
					<HugeiconsIcon
						icon={ArrowDown01Icon}
						strokeWidth={2}
						aria-hidden="true"
						className={`text-muted-foreground size-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
					/>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					sideOffset={6}
					className="w-[var(--anchor-width)] min-w-72 gap-0 overflow-hidden rounded-xl p-0 shadow-xl"
				>
					<div className="px-3.5 pt-3 pb-2">
						<PopoverTitle className="text-sm font-semibold">Choose a client</PopoverTitle>
						<PopoverDescription className="mt-0.5 text-[11px]">
							{selector.clients.length} active{" "}
							{selector.clients.length === 1 ? "client" : "clients"}{" "}
							{selector.mode === "firm_admin" ? "managed by your firm" : "assigned to you"}
						</PopoverDescription>
					</div>
					<Command className="rounded-none! p-1.5">
						<CommandInput
							aria-label="Search client workspaces"
							placeholder="Search client name or TIN…"
							value={search}
							onValueChange={setSearch}
						/>
						<CommandList aria-label="Client workspaces" className="max-h-72 py-1.5">
							<CommandEmpty>No matching clients.</CommandEmpty>
							{selector.home ? (
								<CommandGroup heading="Firm workspace">{option(selector.home)}</CommandGroup>
							) : null}
							<CommandGroup heading="Clients">{selector.clients.map(option)}</CommandGroup>
						</CommandList>
					</Command>
					{isLoading ? (
						<p role="status" className="text-muted-foreground px-3.5 pb-3 text-xs">
							Updating client list…
						</p>
					) : null}
					{error ? (
						<div role="alert" className="text-destructive space-y-2 border-t px-3.5 py-3 text-xs">
							<p>{error}</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={isLoading}
								onClick={() => void reload()}
							>
								Retry client list
							</Button>
						</div>
					) : null}
					<div className="border-t p-2">
						<Link
							href="/accounting/client-workspaces"
							onClick={() => changeOpen(false)}
							className="text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium"
						>
							{directory?.canManage ? "Manage clients" : "View assigned clients"}
							<HugeiconsIcon
								icon={ArrowRight01Icon}
								strokeWidth={1.8}
								className="size-3.5"
								aria-hidden="true"
							/>
						</Link>
					</div>
				</PopoverContent>
			</Popover>
		</div>
	)
}
