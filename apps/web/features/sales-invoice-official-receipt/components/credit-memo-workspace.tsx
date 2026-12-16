"use client"

import { useState, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"
import { toast } from "sonner"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Skeleton } from "@/core/components/ui/skeleton"
import { extractAppRole } from "@/core/lib/app-access"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"
import { useBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import type { SalesInvoice } from "../api/use-sales-invoice-official-receipt"
import { CreditMemoDocumentDialog } from "./credit-memo-document-dialog"
import { CreditMemoEditor } from "./credit-memo-editor"
import { CreditMemoRegister, type CreditMemoRecord } from "./credit-memo-register"
import { CreditMemoTemplatePreview } from "./credit-memo-template-preview"
import styles from "./credit-memo-workspace.module.css"
import { InvoiceCreditPanel, isCreditEligibleInvoice } from "./invoice-credit-panel"

type BranchDirectory = V1Outputs["einvoiceFunctional"]["branchDirectory"]
function subscribeConnection(change: () => void) {
	window.addEventListener("online", change)
	window.addEventListener("offline", change)
	return () => {
		window.removeEventListener("online", change)
		window.removeEventListener("offline", change)
	}
}
const connectionSnapshot = () => navigator.onLine
const serverConnectionSnapshot = () => false
type ReadState = {
	isError: boolean
	isPending: boolean
	isPlaceholderData: boolean
	fetchStatus: string
}
/**
 * Loaded live and not known to be wrong. A background refresh (every minute, on a
 * live update or on returning to the tab) keeps the last answer on screen until the
 * new one arrives; a failed or paused one hides it. The server rechecks every write.
 */
function fresh(query: ReadState) {
	return (
		!query.isError && !query.isPending && !query.isPlaceholderData && query.fetchStatus !== "paused"
	)
}

export function CreditMemoWorkspace({ companyId, userId }: { companyId: string; userId: string }) {
	const { data: session, isPending } = authClient.useSession()
	const workspace = useBranchWorkspaces()
	const online = useSyncExternalStore(
		subscribeConnection,
		connectionSnapshot,
		serverConnectionSnapshot
	)
	const scope = JSON.stringify({ companyId, userId, branchId: workspace.branchId })
	const [search, setSearch] = useState({ scope, draft: "", applied: "" })
	const [selection, setSelection] = useState<{ scope: string; id: number } | null>(null)
	const [workflow, setWorkflow] = useState<{ scope: string; invoiceId?: number } | null>(null)
	const [viewing, setViewing] = useState<{ scope: string; memo: CreditMemoRecord } | null>(null)
	const workflowOpen = workflow?.scope === scope
	const memoInvoiceId = workflowOpen ? workflow.invoiceId : undefined
	const currentSearch = search.scope === scope ? search : { scope, draft: "", applied: "" }
	const selectedId = memoInvoiceId ?? (selection?.scope === scope ? selection.id : null)
	const user = session?.user
	const identityReady = Boolean(
		companyId &&
		userId &&
		!isPending &&
		user?.id === userId &&
		"companyId" in user &&
		user.companyId === companyId &&
		workspace.identity.userId === userId &&
		workspace.identity.companyId === companyId &&
		!workspace.isSwitching &&
		!workspace.isStale
	)
	const connected = identityReady && online
	const readOnly =
		!identityReady ||
		!user ||
		("isReadOnlyWorkspace" in user && user.isReadOnlyWorkspace === true) ||
		("workspaceRole" in user && user.workspaceRole === "viewer") ||
		!(extractAppRole(user) === "accountant" || ("isAdmin" in user && user.isAdmin === true))

	async function readLive<T>(endpoint: string, signal: AbortSignal): Promise<T> {
		if (!navigator.onLine) throw new Error("A live connection is required.")
		const response = await fetch(`${getApiUrl()}${endpoint}`, {
			cache: "no-store",
			credentials: "include",
			headers: { "x-workspace-company-id": companyId, "x-workspace-user-id": userId },
			signal,
		})
		if (!response.ok || response.headers.get("X-QAcctg-Offline-Data") === "1")
			throw new Error("The current invoice scope could not be verified online.")
		return response.json() as Promise<T>
	}
	const branchOptions = orpc.einvoiceFunctional.branchDirectory.queryOptions()
	const directory = useQuery({
		...branchOptions,
		queryKey: [...branchOptions.queryKey, { companyId, userId, workspace: "credit-memo" }],
		queryFn: ({ signal }) => readLive<BranchDirectory>("/einvoice/branches", signal),
		enabled: connected,
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: true,
	})
	const branchReady =
		connected &&
		fresh(directory) &&
		Boolean(directory.data) &&
		(directory.data?.actorBranchId === null ||
			(Number.isSafeInteger(directory.data?.actorBranchId) &&
				Number(directory.data?.actorBranchId) > 0))
	const actorBranchId = branchReady ? (workspace.branchId ?? directory.data!.actorBranchId) : null
	const registerInput = actorBranchId ? { branchId: actorBranchId } : {}
	const registerOptions = orpc.invoiceCredits.listCreditMemos.queryOptions({ input: registerInput })
	const register = useQuery({
		...registerOptions,
		queryKey: [...registerOptions.queryKey, { scope, actorBranchId, view: "credit-memo-register" }],
		queryFn: async ({ signal }) => {
			const query = actorBranchId ? `?branchId=${actorBranchId}` : ""
			const rows = await readLive<CreditMemoRecord[]>(`/invoice-credits${query}`, signal)
			if (!Array.isArray(rows)) throw new Error("The credit memo register could not be verified.")
			return actorBranchId ? rows.filter(row => row.branchId === actorBranchId) : rows
		},
		enabled: branchReady && !workflowOpen,
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: true,
	})
	const listInput = {
		...(currentSearch.applied ? { search: currentSearch.applied } : {}),
		...(actorBranchId ? { branchId: actorBranchId } : {}),
	}
	const listOptions = orpc.salesInvoices.list.queryOptions({ input: listInput })
	const list = useQuery({
		...listOptions,
		queryKey: [
			...listOptions.queryKey,
			{ companyId, userId, actorBranchId, search: currentSearch.applied, workspace: "credit-memo" },
		],
		queryFn: async ({ signal }) => {
			const params = new URLSearchParams()
			if (currentSearch.applied) params.set("search", currentSearch.applied)
			if (actorBranchId) params.set("branchId", String(actorBranchId))
			const rows = await readLive<SalesInvoice[]>(
				`/sales-invoice-official-receipt/invoices${params.size ? `?${params}` : ""}`,
				signal
			)
			if (!Array.isArray(rows)) throw new Error("The invoice list could not be verified.")
			return rows
		},
		enabled: Boolean(branchReady && workflowOpen && memoInvoiceId === undefined),
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const listReady = branchReady && fresh(list) && Array.isArray(list.data)
	function eligible(invoice: SalesInvoice) {
		return (
			invoice &&
			invoice.companyId === companyId &&
			(!actorBranchId || invoice.branchId === actorBranchId) &&
			invoice.paymentStatus !== "unconfirmed" &&
			!invoice.manualSerial &&
			isCreditEligibleInvoice(invoice)
		)
	}
	const invoices = listReady ? list.data!.filter(eligible) : []
	const selectionAvailable =
		branchReady &&
		(memoInvoiceId !== undefined ||
			(listReady && selectedId !== null && invoices.some(invoice => invoice.id === selectedId)))
	const invoiceOptions = orpc.salesInvoices.get.queryOptions({ input: { id: selectedId ?? 0 } })
	const detail = useQuery({
		...invoiceOptions,
		queryKey: [
			...invoiceOptions.queryKey,
			{ companyId, userId, actorBranchId, selectedId, workspace: "credit-memo" },
		],
		queryFn: ({ signal }) =>
			readLive<SalesInvoice>(`/sales-invoice-official-receipt/invoices/${selectedId}`, signal),
		enabled: workflowOpen && selectionAvailable,
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const invoice =
		workflowOpen &&
		selectionAvailable &&
		fresh(detail) &&
		detail.data?.id === selectedId &&
		eligible(detail.data)
			? detail.data
			: null
	// Anyone who can create one gets the form with the document beside it.
	const creating = !readOnly && memoInvoiceId === undefined
	function closeWorkflow() {
		setSelection(null)
		setWorkflow(null)
	}
	const refreshRegister = (
		<Button
			type="button"
			variant="outline"
			size="sm"
			className="h-9 rounded-md"
			disabled={register.isFetching}
			onClick={() => void register.refetch()}
		>
			{register.isError ? "Retry register" : "Refresh register"}
		</Button>
	)

	const picker = (
		<section
			className={creating ? "grid gap-3" : styles.picker}
			aria-labelledby="credit-memo-source-title"
		>
			<div className={styles.pickerHeading}>
				<h2 id="credit-memo-source-title">Original invoice</h2>
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={list.isFetching}
					onClick={() => {
						void list.refetch()
						if (selectionAvailable) void detail.refetch()
					}}
				>
					Refresh invoices
				</Button>
			</div>
			<form
				className={styles.search}
				onSubmit={event => {
					event.preventDefault()
					setSelection(null)
					setSearch({
						scope,
						draft: currentSearch.draft,
						applied: currentSearch.draft.trim(),
					})
					if (currentSearch.applied === currentSearch.draft.trim()) void list.refetch()
				}}
			>
				<div>
					<Label htmlFor="credit-memo-search">Find an invoice</Label>
					<Input
						id="credit-memo-search"
						maxLength={100}
						value={currentSearch.draft}
						placeholder="Invoice number"
						onChange={event => setSearch({ ...currentSearch, draft: event.target.value })}
					/>
				</div>
				<Button type="submit" variant="outline">
					Search invoices
				</Button>
			</form>
			{!listReady ? (
				list.isError ? (
					<div role="alert" className={styles.notice}>
						<p>
							Current invoices could not be loaded. Last-loaded invoices and credit details are
							hidden.
						</p>
						<Button type="button" variant="outline" onClick={() => void list.refetch()}>
							Retry invoices
						</Button>
					</div>
				) : (
					<div
						role="status"
						aria-busy="true"
						aria-label="Loading issued invoices"
						className="space-y-2"
					>
						<Skeleton className="h-3 w-24" />
						<Skeleton className="h-10 w-full" />
					</div>
				)
			) : invoices.length === 0 ? (
				<p role="status" className={styles.hint}>
					No confirmed issued invoices match this selection. Drafts, historical records, paper
					sources and pending offline drafts are not offered.
				</p>
			) : (
				<div className={styles.selectField}>
					<Label htmlFor="credit-memo-invoice">Issued invoice</Label>
					<select
						id="credit-memo-invoice"
						value={selectionAvailable ? String(selectedId) : ""}
						onChange={event => {
							const id = Number(event.target.value)
							setSelection(
								Number.isSafeInteger(id) && invoices.some(item => item.id === id)
									? { scope, id }
									: null
							)
						}}
					>
						<option value="">Select the original invoice</option>
						{invoices.map(item => (
							<option key={item.id} value={String(item.id)}>
								{item.primaryDocumentNo || item.invoiceNo} ·{" "}
								{item.transactionDate || "Date not recorded"}
							</option>
						))}
					</select>
				</div>
			)}
		</section>
	)
	const verifyingAccess = (
		<div role="status" aria-busy="true" aria-label="Verifying invoice access">
			<Skeleton className="h-28 w-full" />
		</div>
	)
	const selectionState =
		detail.isError || !selectionAvailable || (fresh(detail) && detail.data) ? (
			<div className={styles.notice} role="alert">
				<p>
					{detail.isError
						? "The selected invoice could not be verified online. Credit details are hidden until a successful refresh."
						: "This invoice is no longer eligible in your current company and branch. Select another invoice or refresh the list."}
				</p>
				{selectionAvailable && detail.isError ? (
					<Button type="button" variant="outline" onClick={() => void detail.refetch()}>
						Retry selected invoice
					</Button>
				) : null}
			</div>
		) : (
			<div
				className={styles.selected}
				role="status"
				aria-busy="true"
				aria-label="Loading the selected invoice"
			>
				<Skeleton className="h-5 w-48 max-w-full" />
				<Skeleton className="h-4 w-72 max-w-full" />
				<div className="grid gap-4 sm:grid-cols-2">
					<Skeleton className="h-28 w-full" />
					<Skeleton className="h-28 w-full" />
				</div>
			</div>
		)

	return (
		<main className={styles.workspace} data-testid="credit-memo-workspace">
			<header className={styles.header}>
				<div className={styles.headerCopy}>
					<h1 className={styles.title}>Credit Memo</h1>
					<p className={styles.description}>
						Create and post credit memos against issued invoices. The original invoice never
						changes.
					</p>
					<p className={styles.hint}>
						Withholding-tax-only (CWT) corrections require separate handling and must not reduce
						sales or output VAT.
					</p>
				</div>
				<div className={styles.headerActions}>
					{connected && (
						<CreditMemoTemplatePreview key={scope} companyId={companyId} userId={userId} />
					)}
					{branchReady ? (
						<Button
							type="button"
							onClick={() => {
								setSelection(null)
								setWorkflow({ scope })
							}}
						>
							{readOnly ? "Find original invoice" : "New credit memo"}
						</Button>
					) : null}
				</div>
			</header>
			{isPending || workspace.isSwitching ? (
				<WorkspacePageSkeleton pathname="/accounting/credit-memo" contentOnly />
			) : !identityReady ? (
				<div className={styles.notice} role="status">
					Your session or workspace changed. Reload this page to continue.
				</div>
			) : !online ? (
				<div className={styles.notice} role="status">
					Connect to the internet to load current invoices and credit memo history. Saved offline
					data is not shown here.
				</div>
			) : directory.isError ? (
				<div className={styles.notice} role="alert">
					<p>
						Your invoice branch access could not be verified. Retry before selecting an invoice.
					</p>
					<Button variant="outline" type="button" onClick={() => void directory.refetch()}>
						Retry invoice access
					</Button>
				</div>
			) : !branchReady ? (
				<WorkspacePageSkeleton pathname="/accounting/credit-memo" contentOnly />
			) : (
				<section className={styles.register} aria-labelledby="credit-memo-register-title">
					<h2 className={styles.registerHeading} id="credit-memo-register-title">
						Credit memo register
					</h2>
					{fresh(register) && Array.isArray(register.data) ? (
						<CreditMemoRegister
							key={scope}
							memos={register.data}
							onView={memo => setViewing({ scope, memo })}
							onOpenInvoice={memo => setWorkflow({ scope, invoiceId: memo.salesInvoiceId })}
							toolbarAction={refreshRegister}
						/>
					) : register.isError ? (
						<div className={styles.registerToolbar}>
							<p role="alert" className={styles.hint}>
								Credit memos could not be loaded.
							</p>
							{refreshRegister}
						</div>
					) : (
						<WorkspacePageSkeleton pathname="/accounting/credit-memo" contentOnly />
					)}
				</section>
			)}
			{viewing?.scope === scope && connected && !directory.isError ? (
				<CreditMemoDocumentDialog
					key={viewing.memo.id}
					memo={viewing.memo}
					companyId={companyId}
					onClose={() => setViewing(null)}
					onManage={
						readOnly
							? undefined
							: () => {
									setViewing(null)
									setWorkflow({ scope, invoiceId: viewing.memo.salesInvoiceId })
								}
					}
				/>
			) : null}
			<Dialog
				open={workflowOpen && connected && !directory.isError}
				onOpenChange={open => {
					if (!open) closeWorkflow()
				}}
			>
				{workflowOpen ? (
					<DialogContent
						className={`flex h-[90dvh] max-h-[90dvh] min-h-0 flex-col gap-0 overflow-hidden p-0 ${creating ? "sm:max-w-[min(92vw,90rem)]" : "sm:max-w-[min(92vw,64rem)]"}`}
					>
						<DialogHeader className="shrink-0 border-b px-4 py-3 pr-10 text-left sm:px-6 sm:pr-10">
							<DialogTitle>
								{memoInvoiceId !== undefined
									? "Invoice credits and refunds"
									: !creating
										? "Find original invoice"
										: "New credit memo"}
							</DialogTitle>
						</DialogHeader>
						{creating ? (
							<CreditMemoEditor
								key={`${userId}:${companyId}:${selectedId ?? "none"}`}
								invoice={invoice}
								companyId={companyId}
								userId={userId}
								online={online}
								onCancel={closeWorkflow}
								onCreated={memo => {
									closeWorkflow()
									toast.success(
										`Credit memo ${memo.adjustmentDocumentNo || memo.returnNo} was created and posted.`
									)
								}}
							>
								{branchReady ? picker : verifyingAccess}
								{listReady && selectedId !== null && !invoice ? selectionState : null}
							</CreditMemoEditor>
						) : (
							<>
								<div className={styles.dialogBody}>
									<DialogDescription>
										The original invoice remains unchanged. Refund records do not transfer money.
									</DialogDescription>
									{branchReady ? (
										<>
											{memoInvoiceId === undefined ? picker : null}
											{(memoInvoiceId !== undefined || listReady) && selectedId !== null ? (
												invoice ? (
													<section
														className={styles.selected}
														data-testid="credit-memo-selected-invoice"
													>
														<div className={styles.selectedHeading}>
															<div>
																<p className={styles.eyebrow}>Selected original</p>
																<h2>{invoice.primaryDocumentNo || invoice.invoiceNo}</h2>
															</div>
															<span>{invoice.status.replaceAll("_", " ")}</span>
														</div>
														{readOnly ? (
															<p className={styles.hint}>
																Read-only access. You can review credit memo and refund history for
																this invoice.
															</p>
														) : null}
														<InvoiceCreditPanel
															key={`${userId}:${companyId}:${invoice.id}`}
															invoice={invoice}
															userId={userId}
															online={online}
															readOnly={readOnly}
															onNewCreditMemo={() => {
																setSelection({ scope, id: invoice.id })
																setWorkflow({ scope })
															}}
														/>
													</section>
												) : (
													selectionState
												)
											) : null}
										</>
									) : (
										verifyingAccess
									)}
								</div>
								<DialogFooter className="mx-0 mb-0 shrink-0 border-t px-4 py-3 sm:px-6">
									<Button type="button" variant="outline" onClick={closeWorkflow}>
										Back to credit memos
									</Button>
								</DialogFooter>
							</>
						)}
					</DialogContent>
				) : null}
			</Dialog>
		</main>
	)
}
