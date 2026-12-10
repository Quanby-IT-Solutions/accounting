"use client"

import { useState, useSyncExternalStore } from "react"
import { useQuery } from "@tanstack/react-query"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { extractAppRole } from "@/core/lib/app-access"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import type { V1Outputs } from "@/services/orpc/contract-types"
import { useBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import type { SalesInvoice } from "../api/use-sales-invoice-official-receipt"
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
	isFetching: boolean
	isPending: boolean
	isPlaceholderData: boolean
	fetchStatus: string
}
/** A confirmed answer, possibly being refreshed in the background. */
function settled(query: ReadState) {
	return (
		!query.isError && !query.isPending && !query.isPlaceholderData && query.fetchStatus !== "paused"
	)
}
function fresh(query: ReadState) {
	return settled(query) && !query.isFetching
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
	const currentSearch = search.scope === scope ? search : { scope, draft: "", applied: "" }
	const selectedId = selection?.scope === scope ? selection.id : null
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
	// The confirmed branch scope. A background refresh of the same directory
	// keeps it, so the invoice list is not switched off and on (which aborted
	// the list request in flight). Nothing is shown until the refresh is done:
	// the screen still waits for `branchReady`.
	const branchKnown =
		connected &&
		settled(directory) &&
		Boolean(directory.data) &&
		(directory.data?.actorBranchId === null ||
			(Number.isSafeInteger(directory.data?.actorBranchId) &&
				Number(directory.data?.actorBranchId) > 0))
	const branchReady = branchKnown && !directory.isFetching
	const actorBranchId = branchKnown ? (workspace.branchId ?? directory.data!.actorBranchId) : null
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
		enabled: Boolean(branchKnown),
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: true,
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
		selectedId !== null && invoices.some(invoice => invoice.id === selectedId)
	const invoiceOptions = orpc.salesInvoices.get.queryOptions({ input: { id: selectedId ?? 0 } })
	const detail = useQuery({
		...invoiceOptions,
		queryKey: [
			...invoiceOptions.queryKey,
			{ companyId, userId, actorBranchId, selectedId, workspace: "credit-memo" },
		],
		queryFn: ({ signal }) =>
			readLive<SalesInvoice>(`/sales-invoice-official-receipt/invoices/${selectedId}`, signal),
		enabled: Boolean(listReady && selectionAvailable),
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: true,
	})
	const invoice =
		listReady &&
		selectionAvailable &&
		fresh(detail) &&
		detail.data?.id === selectedId &&
		eligible(detail.data)
			? detail.data
			: null

	return (
		<main className={styles.workspace} data-testid="credit-memo-workspace">
			<header>
				<p className={styles.eyebrow}>Invoice adjustments</p>
				<h1 className={styles.title}>Credit Memo</h1>
				<p className={styles.description}>
					A Credit Memo reduces an issued invoice for a sales return or agreed price reduction.
					Select the original invoice to request, approve and post the adjustment.
				</p>
				<p className={styles.hint}>
					This screen does not support withholding-tax-only (CWT) corrections. They need separate
					handling and must not reduce sales or output VAT.
				</p>
			</header>
			{!identityReady ? (
				<div className={styles.notice} role="status">
					{isPending
						? "Verifying your Credit Memo access…"
						: workspace.isSwitching
							? "Switching workspace…"
							: "Your session or workspace changed. Reload this page to continue."}
				</div>
			) : !online ? (
				<div className={styles.notice} role="status">
					Connect to the internet to load current invoices and credit memo history. Saved offline
					data is not shown here.
				</div>
			) : !branchReady ? (
				<div className={styles.notice} role={directory.isError ? "alert" : "status"}>
					<p>
						{directory.isError
							? "Your invoice branch access could not be verified. Retry before selecting an invoice."
							: "Verifying your current invoice branch access…"}
					</p>
					{directory.isError ? (
						<Button variant="outline" type="button" onClick={() => void directory.refetch()}>
							Retry invoice access
						</Button>
					) : null}
				</div>
			) : (
				<>
					<section className={styles.picker} aria-labelledby="credit-memo-source-title">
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
							<div role={list.isError ? "alert" : "status"} className={styles.notice}>
								<p>
									{list.isError
										? "Current invoices could not be loaded. Last-loaded invoices and credit details are hidden."
										: "Loading current issued invoices…"}
								</p>
								{list.isError ? (
									<Button type="button" variant="outline" onClick={() => void list.refetch()}>
										Retry invoices
									</Button>
								) : null}
							</div>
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
						<p className={styles.hint}>
							The original invoice remains unchanged. Refund records do not transfer money.
						</p>
					</section>
					{listReady && selectedId !== null ? (
						invoice ? (
							<section className={styles.selected} data-testid="credit-memo-selected-invoice">
								<div className={styles.selectedHeading}>
									<div>
										<p className={styles.eyebrow}>Selected original</p>
										<h2>{invoice.primaryDocumentNo || invoice.invoiceNo}</h2>
									</div>
									<span>{invoice.status.replaceAll("_", " ")}</span>
								</div>
								{readOnly ? (
									<p className={styles.hint}>
										Read-only access. You can review credit memo and refund history for this
										invoice.
									</p>
								) : null}
								<InvoiceCreditPanel
									key={`${userId}:${companyId}:${invoice.id}`}
									invoice={invoice}
									userId={userId}
									online={online}
									readOnly={readOnly}
								/>
							</section>
						) : (
							<div
								className={styles.notice}
								role={
									detail.isError || !selectionAvailable || (fresh(detail) && detail.data)
										? "alert"
										: "status"
								}
							>
								<p>
									{detail.isError
										? "The selected invoice could not be verified online. Credit details are hidden until a successful refresh."
										: !selectionAvailable || (fresh(detail) && detail.data)
											? "This invoice is no longer eligible in your current company and branch. Select another invoice or refresh the list."
											: "Loading the selected original invoice…"}
								</p>
								{selectionAvailable && detail.isError ? (
									<Button type="button" variant="outline" onClick={() => void detail.refetch()}>
										Retry selected invoice
									</Button>
								) : null}
							</div>
						)
					) : null}
				</>
			)}
		</main>
	)
}
