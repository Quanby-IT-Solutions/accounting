"use client"

import { useSyncExternalStore, type ReactNode } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { InvoiceLogoLoader } from "@/core/components/loading/invoice-logo-loader"
import { Button } from "@/core/components/ui/button"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { useBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
import {
	dashboardReport,
	formatInvoiceReportMoney,
	InvoiceReportPanel,
} from "@/features/sales-invoice-official-receipt/components/invoice-report-panel"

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
const serverConnectionSnapshot = () => null

const INVOICES = "/accounting/sales-invoice"
const SUPPORT_EMAIL = "support@invoices.ph"

const icons = {
	alert:
		"M12 9v4m0 3.5v.01M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0Z",
	arrow: "m9 6 6 6-6 6",
	box: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm-8 4 8 4 8-4M12 11v10",
	branch:
		"M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16M15 9h3a2 2 0 0 1 2 2v10M2.5 21h19M8 8h3M8 12h3M8 16h3",
	check: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-12.5.2 2.4 2.4 4.8-5",
	clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l3.2 2",
	credit: "M9 14 4.5 9.5 9 5M5 9.5h9a5.5 5.5 0 0 1 0 11h-3",
	help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9.7 9.5a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.8m0 2.8v.01",
	invoice: "M6 3h12v18l-2.4-1.6L13.2 21l-2.4-1.6L8.4 21 6 19.4V3Zm3.5 5h5m-5 4h5",
	mail: "M4 5.5h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Zm-.5 1.2L12 13l8.5-6.3",
	paper: "M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm7 0v5h5",
	people:
		"M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 20a6 6 0 0 1 12 0M16 5a3.5 3.5 0 0 1 0 6.5M17.5 14.6A6 6 0 0 1 21 20",
	plus: "M12 5v14M5 12h14",
	sales: "M4 20V4m0 16h16M8 15l3.5-4 3 2.5L20 7",
	shield: "M12 3 5 5.8v5.4c0 4.4 2.9 7.9 7 9.8 4.1-1.9 7-5.4 7-9.8V5.8L12 3Z",
	star: "m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.3l-4.8 2.6 1-5.4-4-3.8 5.4-.7L12 4Z",
	template: "M4 4h16v16H4V4Zm0 5h16M10 9v11",
	wallet:
		"M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V17a2.5 2.5 0 0 0 2.5 2.5H20V8H6.5A2.5 2.5 0 0 1 4 7.5ZM16.5 13.7v.01",
} as const

function Icon({ name }: { name: keyof typeof icons }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.7"
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			<path d={icons[name]} />
		</svg>
	)
}

const invoiceStatuses = {
	draft: "Draft",
	posted: "Unpaid",
	paid: "Paid",
	partially_paid: "Partly paid",
	voided: "Voided",
	refunded: "Refunded",
	cancelled: "Cancelled",
} as const

const setupSteps = [
	{ key: "company", label: "Company profile" },
	{ key: "tax", label: "Tax settings" },
	{ key: "template", label: "Invoice template" },
] as const

/**
 * `audience` picks the actions that fit the work. The dashboard itself needs the invoice
 * grant, which also opens the other pages here; `grant` marks a page with its own grant.
 */
const quickActions = [
	{
		href: `${INVOICES}?create=1`,
		icon: "invoice",
		title: "Create invoice",
		text: "Start a new invoice for a customer.",
		audience: "everyone",
	},
	{
		href: "/accounting/credit-memo",
		icon: "credit",
		title: "Credit memo",
		text: "Correct or return an issued invoice.",
		audience: "everyone",
	},
	{
		href: "/accounting/customers",
		grant: "/accounting/customers",
		icon: "people",
		title: "Customers",
		text: "Add or update a customer’s details.",
		audience: "staff",
	},
	{
		href: "/accounting/products-services",
		grant: "/accounting/products-services",
		icon: "box",
		title: "Products and services",
		text: "Add or update what you sell.",
		audience: "staff",
	},
	{
		href: "/accounting/invoice-setup",
		icon: "template",
		title: "Invoice template",
		text: "Review how your invoice looks.",
		audience: "administrator",
	},
	{
		href: "/settings/branches",
		icon: "branch",
		title: "Branches and numbering",
		text: "Check your branches and number ranges.",
		audience: "administrator",
	},
	{
		href: "/accounting/manual-invoices",
		icon: "paper",
		title: "Paper invoices",
		text: "View invoices issued on paper.",
		audience: "everyone",
	},
] as const

export function dashboardActions(isAdmin: boolean, allowedRoutes: readonly string[] = []) {
	return quickActions.filter(
		action =>
			(action.audience === "everyone" ||
				action.audience === (isAdmin ? "administrator" : "staff")) &&
			(!("grant" in action) || allowedRoutes.includes(action.grant))
	)
}

function initials(name: string) {
	const words = name.split(/\s+/).filter(Boolean)
	const letters =
		words.length > 1 ? `${words[0]![0]}${words.at(-1)![0]}` : (words[0] ?? "").slice(0, 2)
	return letters.toUpperCase()
}

/** Splits a saved calendar day without a time zone, so it never shifts. */
function dateParts(day: string) {
	const date = new Date(`${day}T00:00:00Z`)
	const part = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat("en-PH", { ...options, timeZone: "UTC" }).format(date)
	return {
		month: part({ month: "short" }),
		day: part({ day: "numeric" }),
		weekday: part({ weekday: "short" }),
	}
}

function SummaryCard({
	tone,
	icon,
	label,
	value,
	children,
}: {
	tone: "red" | "blue" | "purple" | "green"
	icon: keyof typeof icons
	label: string
	value: string
	children: ReactNode
}) {
	return (
		<Link href={INVOICES} className={styles.summaryCard} data-tone={tone}>
			<span className={styles.summaryHeading}>
				<span className={styles.summaryIcon}>
					<Icon name={icon} />
				</span>
				<span>{label}</span>
				<span className={styles.summaryArrow}>
					<Icon name="arrow" />
				</span>
			</span>
			<strong className={styles.summaryValue}>{value}</strong>
			<span className={styles.chips}>{children}</span>
		</Link>
	)
}

function DashboardOverview({
	companyId,
	userId,
	workspaceBranchId,
	online,
	isAdmin,
}: {
	companyId: string
	userId: string
	workspaceBranchId: number | null
	online: boolean
	/** The server's verified company administrator flag, never a role name. */
	isAdmin: boolean
}) {
	const options = orpc.invoiceReports.overview.queryOptions({
		input: dashboardReport(workspaceBranchId),
	})
	const report = useQuery({
		...options,
		queryKey: [...options.queryKey, { companyId, userId }],
		enabled: online,
		retry: false,
		networkMode: "always",
		staleTime: 0,
		refetchOnWindowFocus: false,
	})
	const setup = useQuery({
		queryKey: ["dashboard-setup", { companyId, userId }],
		// Only an administrator can finish the setup.
		enabled: online && isAdmin,
		retry: false,
		queryFn: async () => {
			const response = await fetch("/api/v1/setup/state", { cache: "no-store" })
			if (!response.ok) throw new Error("Setup status could not be loaded.")
			const state = (await response.json()) as {
				companyId?: string | null
				setupSteps?: Record<string, boolean>
			}
			if (state.companyId !== companyId) throw new Error("The company workspace changed.")
			return state.setupSteps ?? {}
		},
	})
	const access = useQuery({
		queryKey: ["dashboard-pages", { companyId, userId }],
		enabled: online && !isAdmin,
		retry: false,
		queryFn: async () => {
			const response = await fetch("/api/v1/workspace-data/route-access", { cache: "no-store" })
			if (!response.ok) throw new Error("Page access could not be loaded.")
			const loaded = (await response.json()) as { userId?: string; allowedRoutes?: string[] }
			if (loaded.userId !== userId) throw new Error("The signed-in account changed.")
			return loaded.allowedRoutes ?? []
		},
	})
	// Last-loaded figures are never shown as current while offline or after a failed refresh.
	const data = online && !report.isError ? report.data : undefined
	const steps = online && !setup.isError ? setup.data : undefined
	const waiting = !online
		? "Connect to the internet to see this."
		: report.isError
			? "This could not be loaded. Reload the page to try again."
			: "Loading…"
	const counted = data?.rows.filter(row => row.includedInTotals) ?? []
	const unpaid = counted.filter(row => row.outstanding !== "0.00").slice(0, 3)
	const recent = data?.rows.slice(0, 3) ?? []
	const drafts = data?.totals.draftCount ?? 0
	const count = (value: number | undefined) => value?.toLocaleString("en-PH") ?? "—"
	const money = (value: string | undefined) => (value ? formatInvoiceReportMoney(value) : "—")

	return (
		<>
			<section aria-label="The last 12 months at a glance" className={styles.summary}>
				<SummaryCard
					tone="red"
					icon="alert"
					label="Action required"
					value={count(data?.totals.draftCount)}
				>
					<span className={styles.plainNote}>
						{!data
							? waiting
							: drafts
								? `${drafts === 1 ? "Draft" : "Drafts"} still to issue`
								: "You’re all caught up."}
					</span>
				</SummaryCard>
				<SummaryCard
					tone="blue"
					icon="invoice"
					label="Invoices issued"
					value={count(data?.totals.issuedCount)}
				>
					{data?.analytics ? (
						<>
							<span className={styles.chip}>
								<b>{count(data.analytics.fullySettledCount)}</b> no balance due
							</span>
							<span className={styles.chip}>
								<b>{count(data.analytics.openBalanceCount)}</b> with a balance
							</span>
						</>
					) : (
						<span className={styles.plainNote}>{data ? "Last 12 months" : waiting}</span>
					)}
				</SummaryCard>
				<SummaryCard
					tone="purple"
					icon="sales"
					label="Sales"
					value={money(data?.totals.netInvoiced)}
				>
					<span className={styles.plainNote}>
						{data ? "Last 12 months, after credits" : waiting}
					</span>
				</SummaryCard>
				<SummaryCard
					tone="green"
					icon="wallet"
					label="To collect"
					value={money(data?.totals.outstanding)}
				>
					<span className={styles.plainNote}>{data ? "Unpaid, last 12 months" : waiting}</span>
				</SummaryCard>
			</section>

			<div className={styles.lists}>
				<section className={styles.card} aria-labelledby="dashboard-unpaid-title">
					<div className={styles.cardHeading}>
						<h2 id="dashboard-unpaid-title">
							<Icon name="clock" /> Waiting for payment
						</h2>
						<Button
							nativeButton={false}
							render={<Link href={INVOICES} aria-label="View all unpaid and paid invoices" />}
							variant="outline"
							size="sm"
						>
							View all
						</Button>
					</div>
					{unpaid.length ? (
						<ul className={styles.rows}>
							{unpaid.map(row => {
								const date = dateParts(row.issueDate)
								return (
									<li key={row.id}>
										<time dateTime={row.issueDate} className={styles.dateTile}>
											<span>{date.month}</span>
											<b>{date.day}</b>
											<span>{date.weekday}</span>
										</time>
										<span className={styles.rowCopy}>
											<strong>{row.customerName || "Customer not recorded"}</strong>
											<span>Invoice {row.invoiceNo || "not numbered"}</span>
										</span>
										<span className={styles.rowAmount}>
											{formatInvoiceReportMoney(row.outstanding)}
										</span>
										<Button
											nativeButton={false}
											render={
												<Link
													href={`${INVOICES}?invoice=${row.id}`}
													aria-label={`Open invoice ${row.invoiceNo}`}
												/>
											}
											size="sm"
										>
											Open
										</Button>
									</li>
								)
							})}
						</ul>
					) : (
						<p className={styles.empty}>
							{!data
								? waiting
								: data.analytics?.openBalanceCount
									? "Your unpaid invoices are older. View all to see them."
									: "No unpaid invoices in the last 12 months."}
						</p>
					)}
				</section>

				<section className={styles.card} aria-labelledby="dashboard-recent-title">
					<div className={styles.cardHeading}>
						<h2 id="dashboard-recent-title">
							<Icon name="invoice" /> Recent invoices
						</h2>
						<Button
							nativeButton={false}
							render={<Link href={INVOICES} aria-label="View all invoices" />}
							variant="outline"
							size="sm"
						>
							View all
						</Button>
					</div>
					{recent.length ? (
						<ul className={styles.rows}>
							{recent.map(row => {
								const date = dateParts(row.issueDate)
								return (
									<li key={row.id}>
										<Link
											// A draft has no saved PDF to open, so show it in the list where it can be edited.
											href={
												row.status === "draft"
													? `${INVOICES}?search=${encodeURIComponent(row.invoiceNo)}`
													: `${INVOICES}?invoice=${row.id}`
											}
											className={styles.rowLink}
										>
											<span className={styles.tile}>
												<Icon name="paper" />
											</span>
											<span className={styles.rowCopy}>
												<strong>{row.customerName || "Customer not recorded"}</strong>
												<span>
													{date.month} {date.day} · {row.invoiceNo || "No number yet"}
												</span>
											</span>
											<span className={styles.rowEnd}>
												<span className={styles.status} data-status={row.status}>
													{invoiceStatuses[row.status]}
												</span>
												<span className={styles.rowAmount}>
													{formatInvoiceReportMoney(
														row.includedInTotals ? row.netAmount : row.originalAmount
													)}
												</span>
											</span>
											<Icon name="arrow" />
										</Link>
									</li>
								)
							})}
						</ul>
					) : (
						<p className={styles.empty}>
							{data ? "No invoices in the last 12 months yet." : waiting}
						</p>
					)}
				</section>
			</div>

			<div className={styles.tools} data-setup={isAdmin}>
				{isAdmin ? (
					<section className={styles.card} aria-labelledby="dashboard-setup-title">
						<div className={styles.cardHeading}>
							<h2 id="dashboard-setup-title">
								<Icon name="shield" /> Setup status
							</h2>
						</div>
						<ul className={styles.checks}>
							{setupSteps.map(step => {
								const ready = steps?.[step.key] === true
								return (
									<li key={step.key} data-ready={ready}>
										<Icon name={ready ? "check" : "clock"} />
										<span>{step.label}</span>
										<b>
											{steps
												? ready
													? "Ready"
													: "Needs setup"
												: setup.isError
													? "Not loaded"
													: "—"}
										</b>
									</li>
								)
							})}
						</ul>
					</section>
				) : null}

				<section className={styles.card} aria-labelledby="dashboard-actions-title">
					<div className={styles.cardHeading}>
						<h2 id="dashboard-actions-title">
							<Icon name="star" /> Quick actions
						</h2>
					</div>
					<div className={styles.actions}>
						{dashboardActions(isAdmin, access.data).map(action => (
							<Link key={action.href} href={action.href} className={styles.action}>
								<span className={styles.tile}>
									<Icon name={action.icon} />
								</span>
								<span className={styles.rowCopy}>
									<strong>{action.title}</strong>
									<span>{action.text}</span>
								</span>
								<Icon name="arrow" />
							</Link>
						))}
					</div>
				</section>

				<section className={styles.card} aria-labelledby="dashboard-help-title">
					<div className={styles.cardHeading}>
						<h2 id="dashboard-help-title">
							<Icon name="help" /> Need help?
						</h2>
					</div>
					<p className={styles.helpText}>
						Questions about an invoice, your numbering or your account? Send us an email.
					</p>
					<Button
						nativeButton={false}
						render={<a href={`mailto:${SUPPORT_EMAIL}`} />}
						size="lg"
						className="w-full"
					>
						Contact support
					</Button>
					<a href={`mailto:${SUPPORT_EMAIL}`} className={styles.helpEmail}>
						<Icon name="mail" /> {SUPPORT_EMAIL}
					</a>
				</section>
			</div>
		</>
	)
}

export function InvoiceDashboard({ companyId, userId }: { companyId: string; userId: string }) {
	const { data: session, isPending } = authClient.useSession()
	const workspace = useBranchWorkspaces()
	const online = useSyncExternalStore<boolean | null>(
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
		enabled: identityReady && online === true,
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

	if (isPending || workspace.isSwitching || online === null) return <InvoiceLogoLoader />
	const name = session?.user.name?.trim() ?? ""
	const isAdmin = Boolean(
		session?.user && "isAdmin" in session.user && session.user.isAdmin === true
	)

	return (
		<main className={styles.dashboard} data-testid="invoice-dashboard">
			<header className={styles.header}>
				<div className={styles.welcome}>
					{name ? (
						<span aria-hidden="true" className={styles.avatar}>
							{initials(name)}
						</span>
					) : null}
					<div className="min-w-0">
						<p className={styles.eyebrow}>Invoice dashboard</p>
						<h1 className={styles.title}>Welcome back{name ? `, ${name.split(/\s+/)[0]}` : ""}!</h1>
						<p className={styles.description}>
							Manage your invoices, payments and balances in one place.
						</p>
					</div>
				</div>
				<div className={styles.headerActions}>
					<Button
						nativeButton={false}
						render={<Link href="/accounting/sales-invoice" />}
						variant="outline"
						size="lg"
					>
						View invoices
					</Button>
					<Button nativeButton={false} render={<Link href={`${INVOICES}?create=1`} />} size="lg">
						<Icon name="plus" /> Create invoice
					</Button>
				</div>
			</header>
			{!identityReady ? (
				<div className={styles.notice} role="status">
					Your session or workspace changed. Reload this page to view the current dashboard.
				</div>
			) : (
				<>
					<DashboardOverview
						key={`overview:${userId}:${companyId}:${workspace.branchId ?? "all"}`}
						companyId={companyId}
						userId={userId}
						workspaceBranchId={workspace.branchId}
						online={online}
						isAdmin={isAdmin}
					/>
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
						initialPeriod="twelve-months"
						initialLoadingFallback={<InvoiceLogoLoader />}
					/>
				</>
			)}
		</main>
	)
}
