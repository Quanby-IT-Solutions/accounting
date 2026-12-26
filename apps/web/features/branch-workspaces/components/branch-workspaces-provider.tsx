"use client"

import {
	createContext,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useTransition,
	type ReactNode,
} from "react"
import {
	Analytics01Icon,
	Globe02Icon,
	Location01Icon,
	Store01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { QueryClientProvider } from "@tanstack/react-query"

import { WorkspaceRouteSkeleton } from "@/core/components/loading/workspace-route-skeleton"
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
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
import styles from "./branch-workspace-switcher.module.css"

type BranchWorkspaceContext = {
	identity: WorkspaceIdentity
	branches: BranchWorkspaceDirectory["branches"]
	storeChannels: BranchWorkspaceDirectory["storeChannels"]
	branchId: BranchSelection
	assignedBranchId: number | null
	isAdmin: boolean
	isLoading: boolean
	isSwitching: boolean
	isStale: boolean
	error: string | null
	scopeKey: string
	reload: () => void
	refreshDirectory: () => Promise<void>
	switchTo: (branchId: BranchSelection, trigger?: HTMLElement | null) => void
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
	const [isVerifyingSwitch, setVerifyingSwitch] = useState(false)
	const [isApplyingBranch, applyBranch] = useTransition()
	const isSwitching = isVerifyingSwitch || isApplyingBranch
	const [confirmation, setConfirmation] = useState<{ branchId: BranchSelection } | null>(null)
	const [attempt, setAttempt] = useState(0)
	const selection = useRef<BranchSelection | undefined>(undefined)
	const switchTrigger = useRef<HTMLElement | null>(null)
	const switching = useRef(false)
	const preferenceKey = `qei:branch-workspace:${identity.userId}:${identity.companyId ?? "none"}`
	const scopeKey = branchWorkspaceKey(identity, branchId)
	const client = useMemo(() => createQueryClient(scopeKey), [scopeKey])
	const refreshScope = useMemo(
		() => ({ active: false, revision: 0 }),
		[scopeKey, identity.sessionId, attempt]
	)
	useLayoutEffect(() => {
		refreshScope.active = true
		return () => {
			refreshScope.active = false
			refreshScope.revision++
		}
	}, [refreshScope])
	async function refreshDirectory() {
		if (!loaded || isStale || isSwitching || switching.current || !refreshScope.active) return
		const revision = ++refreshScope.revision
		const selected = selection.current
		const result = await loadBranchWorkspaces()
		if (
			!refreshScope.active ||
			refreshScope.revision !== revision ||
			selected !== selection.current
		)
			return
		if (
			result.companyId !== identity.companyId ||
			(typeof selected === "number" && !result.branches.some(branch => branch.id === selected)) ||
			(!result.isAdmin && (typeof selected !== "number" || result.assignedBranchId !== selected))
		) {
			setStale(true)
			throw new Error("Branch access changed. Reload your workspace.")
		}
		setDirectory(result)
	}
	useLayoutEffect(() => {
		return installBranchWorkspaceGuard(
			window,
			identity,
			() => selection.current,
			() => {
				refreshScope.revision++
				setStale(true)
			}
		)
	}, [identity.userId, identity.sessionId, identity.companyId, refreshScope])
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
		(next: BranchSelection, trigger?: HTMLElement | null) => {
			if (
				!directory?.isAdmin ||
				isStale ||
				isSwitching ||
				switching.current ||
				next === selection.current
			)
				return
			if (next !== null && !directory.branches.some(branch => branch.id === next)) return
			switchTrigger.current = trigger ?? null
			setConfirmation({ branchId: next })
		},
		[directory, isStale, isSwitching]
	)
	async function confirmSwitch() {
		if (!confirmation || switching.current) return
		const next = confirmation.branchId
		switchTrigger.current = null
		switching.current = true
		refreshScope.revision++
		setVerifyingSwitch(true)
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
			// Update Next's search params in the same transition as the workspace remount.
			applyBranch(() => {
				const { pathname, search, hash } = window.location
				if (search || hash) window.history.replaceState(null, "", pathname)
				selection.current = next
				setDirectory(verified)
				setBranchId(next)
			})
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
			setVerifyingSwitch(false)
		}
	}
	const value: BranchWorkspaceContext = {
		identity,
		branches: directory?.branches ?? [],
		storeChannels: directory?.storeChannels,
		branchId,
		assignedBranchId: directory?.assignedBranchId ?? null,
		isAdmin: directory?.isAdmin ?? false,
		isLoading: !loaded,
		isSwitching,
		isStale,
		error,
		scopeKey,
		reload: () => setAttempt(value => value + 1),
		refreshDirectory,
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
			) : !error && !isStale ? (
				<WorkspaceRouteSkeleton fullScreen />
			) : (
				<div
					role={error ? "alert" : "status"}
					className="text-muted-foreground space-y-3 p-6 text-sm"
				>
					<p>{error ?? "Your company access changed. Reload before continuing."}</p>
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
				<AlertDialogContent finalFocus={switchTrigger}>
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

export function BranchWorkspaceSwitcher({
	placement = "header",
}: {
	placement?: "header" | "onboarding" | "sidebar"
}) {
	const workspace = useBranchWorkspaces()
	const trigger = useRef<HTMLButtonElement>(null)
	if (!workspace.identity.companyId)
		return <span className="text-muted-foreground text-xs">Company setup</span>
	const inHeader = placement === "header"
	const storeChannels = workspace.storeChannels
	const current = workspace.branches.find(branch => branch.id === workspace.branchId)
	const reporting = workspace.isAdmin && workspace.branchId === null
	const currentName = reporting ? "All branches" : (current?.name ?? "Assigned branch")
	const summary = (
		<>
			<span className={styles.icon} aria-hidden="true">
				<HugeiconsIcon icon={reporting ? Analytics01Icon : Location01Icon} className="size-4" />
			</span>
			<span className={styles.summary}>
				{inHeader ? null : <span className={styles.caption}>Branch workspace</span>}
				<span className={styles.current}>{currentName}</span>
			</span>
		</>
	)
	return (
		<div
			className={styles[placement]}
			// The page tour points here.
			data-tour={placement === "sidebar" ? "branch" : undefined}
		>
			{workspace.isAdmin ? (
				<Select<number | "all">
					modal={false}
					value={workspace.branchId ?? "all"}
					disabled={workspace.isSwitching || workspace.isStale}
					onValueChange={value => {
						if (value !== null) workspace.switchTo(value === "all" ? null : value, trigger.current)
					}}
				>
					<SelectTrigger
						ref={trigger}
						className={styles.control}
						aria-label={`Branch workspace, ${currentName}`}
						title={currentName}
					>
						<SelectValue className={styles.value}>{summary}</SelectValue>
					</SelectTrigger>
					<SelectContent className={styles.popup} align={inHeader ? "end" : "start"} sideOffset={6}>
						<SelectItem value="all" label="All branches" className={styles.option}>
							<span className={styles.optionIcon} aria-hidden="true">
								<HugeiconsIcon icon={Analytics01Icon} className="size-4" />
							</span>
							<span className={styles.optionCopy}>
								<span className={styles.optionName}>All branches</span>
								<span className={styles.caption}>Reporting only</span>
							</span>
						</SelectItem>
						{workspace.branches.length > 0 && <SelectSeparator className={styles.separator} />}
						{workspace.branches.map(branch => (
							<SelectItem
								key={branch.id}
								value={branch.id}
								label={branch.name}
								className={styles.option}
							>
								<span className={styles.optionIcon} aria-hidden="true">
									<HugeiconsIcon icon={Location01Icon} className="size-4" />
								</span>
								<span className={styles.optionCopy}>
									<span className={styles.optionName}>{branch.name}</span>
									{branch.code && <span className={styles.caption}>{branch.code}</span>}
								</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			) : (
				<div className={styles.control}>{summary}</div>
			)}
			{!inHeader && (storeChannels?.physicalStore || storeChannels?.onlineStore) ? (
				<ul role="list" aria-label="Store channels" className={styles.storeChannels}>
					{storeChannels.physicalStore && (
						<li>
							<HugeiconsIcon icon={Store01Icon} className="size-3.5" aria-hidden="true" />
							Physical Store
						</li>
					)}
					{storeChannels.onlineStore && (
						<li>
							<HugeiconsIcon icon={Globe02Icon} className="size-3.5" aria-hidden="true" />
							Online Store
						</li>
					)}
				</ul>
			) : null}
		</div>
	)
}
