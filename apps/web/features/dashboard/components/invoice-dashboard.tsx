"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { useBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
import { InvoiceReportPanel } from "@/features/sales-invoice-official-receipt/components/invoice-report-panel"

import styles from "./invoice-dashboard.module.css"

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

export function InvoiceDashboard({ companyId, userId }: { companyId: string; userId: string }) {
	const { data: session, isPending } = authClient.useSession()
	const workspace = useBranchWorkspaces()
	const online = useSyncExternalStore(
		subscribeConnection,
		connectionSnapshot,
		serverConnectionSnapshot
	)
	const activeCompanyId =
		session?.user && "companyId" in session.user ? session.user.companyId : null
	const identityReady = Boolean(
		companyId &&
		userId &&
		!isPending &&
		session?.user.id === userId &&
		activeCompanyId === companyId &&
		workspace.identity.userId === userId &&
		workspace.identity.companyId === companyId &&
		!workspace.isSwitching &&
		!workspace.isStale
	)
	const branchOptions = orpc.einvoiceFunctional.branchDirectory.queryOptions()
	const directory = useQuery({
		...branchOptions,
		queryKey: [...branchOptions.queryKey, { companyId, userId, branchId: workspace.branchId }],
		enabled: identityReady && online,
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: true,
	})
	const branchesReady = Boolean(
		identityReady &&
		online &&
		directory.data &&
		!directory.isError &&
		!directory.isFetching &&
		!directory.isPending &&
		!directory.isPlaceholderData &&
		directory.fetchStatus !== "paused"
	)
	const activeBranchId = workspace.branchId ?? directory.data?.actorBranchId
	const branches = branchesReady
		? directory.data!.branches.filter(branch => !activeBranchId || branch.id === activeBranchId)
		: []

	return (
		<main className={styles.dashboard} data-testid="invoice-dashboard">
			<header className={styles.header}>
				<div>
					<p className={styles.eyebrow}>Workspace overview</p>
					<h1 className={styles.title}>Invoice dashboard</h1>
					<p className={styles.description}>
						Track invoiced amounts, credits and outstanding balances in one place.
					</p>
				</div>
				<Button render={<Link href="/accounting/sales-invoice" />} size="lg">
					View invoices <span aria-hidden="true">→</span>
				</Button>
			</header>
			{!identityReady && (isPending || workspace.isSwitching) ? (
				<WorkspacePageSkeleton pathname="/dashboard" contentOnly />
			) : !identityReady ? (
				<div className={styles.notice} role="status">
					{isPending
						? "Verifying your dashboard access…"
						: workspace.isSwitching
							? "Switching workspace…"
							: "Your session or workspace changed. Reload this page to view the current dashboard."}
				</div>
			) : (
				<>
					{online && directory.isError ? (
						<div className={styles.branchNotice} role="alert">
							<p>
								Branch filters could not be loaded. The overview still follows your authorized
								invoice scope.
							</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={directory.isFetching}
								onClick={() => void directory.refetch()}
							>
								Retry branch filters
							</Button>
						</div>
					) : null}
					<InvoiceReportPanel
						key={`${userId}:${companyId}:${workspace.branchId ?? "all"}`}
						companyId={companyId}
						userId={userId}
						workspaceBranchId={workspace.branchId}
						branches={branches}
						branchesReady={branchesReady}
					/>
				</>
			)}
		</main>
	)
}
