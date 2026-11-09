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
import { ArrowRight01Icon, Building03Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons"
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
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"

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
	isStale: boolean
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
				isStale: stale,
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
	const { directory, identity, isLoading, error, isSwitching, isStale, reload, switchTo } =
		useClientWorkspaces()
	const [expanded, setExpanded] = useState(false)
	const [search, setSearch] = useState("")
	const selector = clientWorkspaceSelector(directory)
	const active = directory?.workspaces.find(workspace => workspace.id === identity.companyId)
	const canChooseClients = selector.visible
	if (!canChooseClients && (!active?.canEnter || active.isArchived)) return null
	const activeName = active?.tradeName || active?.name || "Select workspace"
	const modalTitle = canChooseClients ? "Switch workspace" : "Company workspace"
	const blocked = isSwitching || isStale
	function changeOpen(next: boolean) {
		// Preserve the chooser and any error/search when a cancelled switch resumes.
		if (blocked) return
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
				disabled={blocked}
				className="data-[checked=true]:bg-primary/5! my-1 gap-3 px-3 py-3 data-[selected=false]:data-[checked=false]:bg-transparent! [[data-slot=dialog-content]_&]:rounded-[10px]!"
				onSelect={() => {
					if (blocked) return
					if (current) changeOpen(false)
					else if (canChooseClients) void switchTo(workspace)
				}}
			>
				<span
					aria-hidden="true"
					className={`flex size-10 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${current ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
				>
					{(workspace.tradeName || workspace.name).trim().slice(0, 2).toUpperCase()}
				</span>
				<span className="min-w-0 flex-1">
					<span className="block text-sm leading-5 font-medium break-words whitespace-normal">
						{workspace.tradeName || workspace.name}
					</span>
					<span className="text-muted-foreground mt-0.5 block text-xs leading-5 break-words whitespace-normal">
						{!canChooseClients
							? "Current company"
							: workspace.isHome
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
				{current ? (
					<span className="bg-primary/10 text-primary shrink-0 rounded-md px-2 py-1 text-[10px] leading-4 font-medium">
						Current
					</span>
				) : null}
			</CommandItem>
		)
	}
	return (
		<div className={`min-w-0 ${compact ? "w-full sm:max-w-sm" : "mt-3"}`}>
			<Dialog open={expanded && !blocked} onOpenChange={changeOpen}>
				<DialogTrigger
					render={
						<Button
							type="button"
							variant="ghost"
							aria-haspopup="dialog"
							aria-expanded={expanded && !blocked}
							aria-label={`${canChooseClients ? "Switch workspace" : "Open company workspace"}, current ${activeName}`}
							title={activeName}
							disabled={blocked}
							className="border-border/70 bg-muted/20 hover:bg-accent hover:border-border flex h-12 w-full min-w-0 justify-start gap-2.5 rounded-[10px] border px-2.5 text-left shadow-none group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0"
						/>
					}
				>
					<span
						aria-hidden="true"
						className="bg-primary/10 text-primary flex size-8 shrink-0 items-center justify-center rounded-[7px]"
					>
						<HugeiconsIcon icon={Building03Icon} strokeWidth={1.8} className="size-4" />
					</span>
					<span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
						<span className="block truncate text-[13px] leading-5 font-semibold">{activeName}</span>
						<span className="text-muted-foreground block text-[11px] leading-4">{modalTitle}</span>
					</span>
					<HugeiconsIcon
						icon={UnfoldMoreIcon}
						strokeWidth={1.8}
						aria-hidden="true"
						className="text-muted-foreground size-3.5 shrink-0 group-data-[collapsible=icon]:hidden"
					/>
				</DialogTrigger>
				<DialogContent className="flex max-h-[min(640px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-xl">
					<DialogHeader className="border-b px-6 pt-6 pb-4">
						<DialogTitle className="text-lg font-semibold tracking-tight">{modalTitle}</DialogTitle>
						<DialogDescription className="text-[13px] leading-5">
							{canChooseClients ? (
								<>
									Choose a company to continue. {selector.clients.length} active{" "}
									{selector.clients.length === 1 ? "client" : "clients"}{" "}
									{selector.mode === "firm_admin" ? "managed by your firm" : "assigned to you"}.
								</>
							) : (
								"You are working in this company workspace."
							)}
						</DialogDescription>
					</DialogHeader>
					<Command
						shouldFilter={canChooseClients}
						className="h-auto min-h-0 flex-1 rounded-none! bg-transparent p-3"
					>
						{canChooseClients ? (
							<CommandInput
								aria-label="Search client workspaces"
								placeholder="Search company name or TIN…"
								value={search}
								onValueChange={setSearch}
							/>
						) : null}
						<CommandList aria-label="Client workspaces" className="max-h-[min(360px,45dvh)] py-2">
							{canChooseClients ? (
								<CommandEmpty>
									<p className="font-medium">No matching workspaces</p>
									<p className="text-muted-foreground mt-1 text-xs">
										Try another company name or TIN.
									</p>
								</CommandEmpty>
							) : null}
							{canChooseClients ? (
								<>
									{selector.home ? (
										<CommandGroup heading="Your firm">{option(selector.home)}</CommandGroup>
									) : null}
									<CommandGroup heading="Client workspaces">
										{selector.clients.map(option)}
									</CommandGroup>
								</>
							) : active ? (
								<CommandGroup heading="Current company">{option(active)}</CommandGroup>
							) : null}
						</CommandList>
					</Command>
					{isLoading ? (
						<p role="status" className="text-muted-foreground px-6 pb-3 text-xs">
							Updating client list…
						</p>
					) : null}
					{error ? (
						<div
							role="alert"
							className="text-destructive border-destructive/20 bg-destructive/5 mx-4 mb-4 space-y-2 rounded-lg border p-3 text-xs"
						>
							<p>{error}</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={isLoading || blocked}
								onClick={() => void reload()}
							>
								Retry client list
							</Button>
						</div>
					) : null}
					<div className="bg-muted/20 shrink-0 border-t px-4 py-3">
						<Link
							href="/accounting/client-workspaces"
							onClick={() => changeOpen(false)}
							className="text-muted-foreground hover:text-foreground focus-visible:ring-ring flex min-h-9 items-center justify-between gap-3 rounded-lg px-2 text-xs font-medium outline-none focus-visible:ring-2"
						>
							{directory?.canManage
								? "Manage clients"
								: canChooseClients
									? "View assigned clients"
									: "View workspaces"}
							<HugeiconsIcon
								icon={ArrowRight01Icon}
								strokeWidth={1.8}
								className="size-4"
								aria-hidden="true"
							/>
						</Link>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	)
}
