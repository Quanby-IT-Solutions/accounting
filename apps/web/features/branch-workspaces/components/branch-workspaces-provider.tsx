"use client"

import {
	createContext,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
} from "react"
import { QueryClientProvider } from "@tanstack/react-query"

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Button } from "@/core/components/ui/button"
import { createQueryClient } from "@/services/tanstack-query/query-client"
import type { WorkspaceIdentity } from "@/features/client-workspaces/lib/workspace-session"
import { startOfflineRuntime } from "@/features/offline/lib/offline-runtime"

import { loadBranchWorkspaces, type BranchWorkspaceDirectory } from "../api/branch-workspaces"
import {
	branchWorkspaceKey,
	initialAdminBranchSelection,
	installBranchWorkspaceGuard,
	type BranchSelection,
} from "../lib/branch-workspace-session"

type BranchWorkspaceContext = {
	identity: WorkspaceIdentity
	branches: BranchWorkspaceDirectory["branches"]
	branchId: BranchSelection
	assignedBranchId: number | null
	isAdmin: boolean
	isLoading: boolean
	isSwitching: boolean
	isStale: boolean
	error: string | null
	scopeKey: string
	reload: () => void
	switchTo: (branchId: BranchSelection) => void
}
const Context = createContext<BranchWorkspaceContext | null>(null)
export function useOptionalBranchWorkspaces() {
	return useContext(Context)
}
export function useBranchWorkspaces() {
	const value = useOptionalBranchWorkspaces()
	if (!value) throw new Error("Branch workspaces require an authenticated company.")
	return value
}

export function BranchWorkspacesProvider({
	identity,
	canSelectClients = false,
	children,
}: {
	identity: WorkspaceIdentity
	canSelectClients?: boolean
	children: ReactNode
}) {
	const [directory, setDirectory] = useState<BranchWorkspaceDirectory | null>(null)
	const [branchId, setBranchId] = useState<BranchSelection>(null)
	const [loaded, setLoaded] = useState(!identity.companyId)
	const [error, setError] = useState<string | null>(null)
	const [isStale, setStale] = useState(false)
	const [isSwitching, setSwitching] = useState(false)
	const [confirmation, setConfirmation] = useState<{ branchId: BranchSelection } | null>(null)
	const [attempt, setAttempt] = useState(0)
	const selection = useRef<BranchSelection | undefined>(undefined)
	const switching = useRef(false)
	const preferenceKey = `qei:branch-workspace:${identity.userId}:${identity.companyId ?? "none"}`
	const scopeKey = branchWorkspaceKey(identity, branchId)
	const client = useMemo(() => createQueryClient(scopeKey), [scopeKey])
	useLayoutEffect(() => {
		return installBranchWorkspaceGuard(
			window,
			identity,
			() => selection.current,
			() => setStale(true)
		)
	}, [identity.userId, identity.sessionId, identity.companyId])
	useLayoutEffect(() => {
		if (!identity.companyId) return
		let cancelled = false
		const controller = new AbortController()
		setLoaded(false)
		setError(null)
		void (async () => {
			try {
				const result = await loadBranchWorkspaces(controller.signal)
				if (cancelled) return
				if (result.companyId !== identity.companyId)
					throw new Error("Your company workspace changed. Reload before continuing.")
				let preference: unknown
				try {
					const saved = sessionStorage.getItem(preferenceKey)
					if (saved !== null) preference = JSON.parse(saved)
				} catch {
					/* Unavailable browser preferences never grant access. */
				}
				const next = result.isAdmin
					? initialAdminBranchSelection(preference, result.branches)
					: result.assignedBranchId
				if (!result.isAdmin && (!next || !result.branches.some(branch => branch.id === next)))
					throw new Error(
						"Ask your company administrator to assign an active branch before continuing."
					)
				// Validate restored and default administrator selections before mounting the workspace.
				if (result.isAdmin && next !== null) await loadBranchWorkspaces(controller.signal, next)
				if (cancelled) return
				selection.current = next
				setDirectory(result)
				setBranchId(next)
				setLoaded(true)
			} catch (cause) {
				if (cancelled) return
				// A prepared, unexpired offline context keeps its captured branch; never infer another.
				const saved = await startOfflineRuntime()
					.getState()
					.catch(() => null)
				if (cancelled) return
				if (
					!navigator.onLine &&
					saved?.context?.userId === identity.userId &&
					saved.context.companyId === identity.companyId &&
					Object.hasOwn(saved.context, "branchId") &&
					Date.parse(saved.context.expiresAt) > Date.now()
				) {
					const captured = saved.context.branchId ?? null
					selection.current = captured
					setBranchId(captured)
					setDirectory({
						companyId: identity.companyId,
						isAdmin: captured === null,
						assignedBranchId: captured,
						branches: captured
							? [{ id: captured, code: "", name: `Branch ${captured}`, isHeadOffice: false }]
							: [],
					})
					setLoaded(true)
				} else
					setError(cause instanceof Error ? cause.message : "Branch access could not be verified.")
			}
		})()
		return () => {
			cancelled = true
			controller.abort()
		}
	}, [identity.userId, identity.companyId, preferenceKey, attempt])
	const switchTo = useCallback(
		(next: BranchSelection) => {
			if (!directory?.isAdmin || isStale || switching.current || next === selection.current) return
			if (next !== null && !directory.branches.some(branch => branch.id === next)) return
			setConfirmation({ branchId: next })
		},
		[directory, isStale]
	)
	async function confirmSwitch() {
		if (!confirmation || switching.current) return
		const next = confirmation.branchId
		switching.current = true
		setSwitching(true)
		setConfirmation(null)
		setError(null)
		let suspended = false
		let prior: Awaited<ReturnType<NonNullable<Window["qacctgOffline"]>["getState"]>> | undefined
		try {
			if (!navigator.onLine)
				throw new Error("Connect to the internet before changing branch workspaces.")
			const verified = await loadBranchWorkspaces(undefined, next)
			if (
				verified.companyId !== identity.companyId ||
				!verified.isAdmin ||
				(next !== null && !verified.branches.some(branch => branch.id === next))
			)
				throw new Error("This branch is no longer available in your company.")
			prior = await window.qacctgOffline?.getState()
			if (prior?.syncing)
				throw new Error("Wait for saved drafts to finish syncing before changing branches.")
			await window.qacctgOffline?.suspend()
			suspended = true
			await client.cancelQueries()
			client.clear()
			selection.current = next
			setDirectory(verified)
			setBranchId(next)
			try {
				sessionStorage.setItem(preferenceKey, JSON.stringify(next))
			} catch {
				/* Selection remains valid for this tab. */
			}
		} catch (cause) {
			if (suspended && prior?.context)
				await window.qacctgOffline?.activate(prior.context).catch(() => undefined)
			setError(cause instanceof Error ? cause.message : "The branch could not be opened.")
		} finally {
			switching.current = false
			setSwitching(false)
		}
	}
	const value: BranchWorkspaceContext = {
		identity,
		branches: directory?.branches ?? [],
		branchId,
		assignedBranchId: directory?.assignedBranchId ?? null,
		isAdmin: directory?.isAdmin ?? false,
		isLoading: !loaded,
		isSwitching,
		isStale,
		error,
		scopeKey,
		reload: () => setAttempt(value => value + 1),
		switchTo,
	}
	return (
		<Context.Provider value={value}>
			{loaded && !isStale ? (
				<QueryClientProvider client={client}>
					<div key={scopeKey} inert={isSwitching || undefined}>
						{children}
					</div>
				</QueryClientProvider>
			) : (
				<div
					role={error ? "alert" : "status"}
					className="text-muted-foreground space-y-3 p-6 text-sm"
				>
					<p>
						{error ??
							(isStale
								? "Your company access changed. Reload before continuing."
								: "Verifying your branch workspace…")}
					</p>
					{canSelectClients && (error || isStale) ? (
						<a className="block underline" href="/accounting/client-workspaces">
							Choose a client workspace
						</a>
					) : null}
					{error || isStale ? (
						<Button variant="outline" onClick={() => window.location.reload()}>
							Reload workspace
						</Button>
					) : null}
				</div>
			)}
			{loaded && error ? (
				<div role="alert" className="text-destructive px-4 py-2 text-sm">
					{error}
				</div>
			) : null}
			<AlertDialog
				open={confirmation !== null}
				onOpenChange={open => {
					if (!open) setConfirmation(null)
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Change branch workspace?</AlertDialogTitle>
						<AlertDialogDescription>
							Save any changes in open forms first. Unsaved forms will close. Saved drafts keep
							their original branch and are never moved.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction onClick={() => void confirmSwitch()}>
							Change branch
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</Context.Provider>
	)
}

export function BranchWorkspaceSwitcher({ compact = false }: { compact?: boolean }) {
	const workspace = useBranchWorkspaces()
	if (!workspace.identity.companyId)
		return <span className="text-muted-foreground text-xs">Company setup</span>
	const current = workspace.branches.find(branch => branch.id === workspace.branchId)
	return (
		<div className={compact ? "min-w-0" : "px-1 py-2 group-data-[collapsible=icon]:hidden"}>
			<label
				className="text-muted-foreground mb-1 block text-xs"
				htmlFor={compact ? "branch-workspace-compact" : "branch-workspace"}
			>
				Branch workspace
			</label>
			{workspace.isAdmin ? (
				<select
					id={compact ? "branch-workspace-compact" : "branch-workspace"}
					aria-label="Branch workspace"
					className="bg-background w-full rounded-lg border px-3 py-2 text-sm"
					value={workspace.branchId ?? "all"}
					disabled={workspace.isSwitching || workspace.isStale}
					onChange={event =>
						workspace.switchTo(event.target.value === "all" ? null : Number(event.target.value))
					}
				>
					<option value="all">All branches · reporting</option>
					{workspace.branches.map(branch => (
						<option key={branch.id} value={branch.id}>
							{branch.code ? `${branch.code} · ` : ""}
							{branch.name}
						</option>
					))}
				</select>
			) : (
				<p className="bg-muted/30 rounded-lg border px-3 py-2 text-sm font-medium">
					{current?.name ?? "Assigned branch"}
				</p>
			)}
		</div>
	)
}
