"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
	Award,
	BookOpen,
	ChartHistogramIcon,
	ClipboardCheck,
	ClipboardList,
	File01Icon,
	Invoice01Icon,
	LayoutDashboard,
	PlusSignIcon,
	Settings02Icon,
	Wallet01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import { flushSync } from "react-dom"

import type { AuthSession } from "@repo/auth"
import type { AppRole } from "@repo/contracts"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
	useSidebar,
} from "@/core/components/ui/sidebar"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { pendingSetupRoutes } from "@/core/lib/setup-progress"
import { getAccountingModulesByCategory } from "@/features/accounting-fmis/accounting-modules"
import { birFormPath, getCompanyBirFormGroups } from "@/features/accounting-fmis/bir-form-catalog"
import { ClientWorkspaceSwitcher } from "@/features/client-workspaces/components/client-workspaces-provider"
import { useNotificationsQuery } from "@/features/notifications/api/use-notifications"
import { STATUTORY_SALES_BOOKS } from "@/features/statutory-sales-books/statutory-books"
import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

import { NavMain, type NavMainItem } from "./nav-main"
import { NavUser } from "./nav-user"
import styles from "./workspace-sidebar.module.css"

type NavSection = {
	label: string
	items: NavMainItem[]
}

const dashboardItem: NavMainItem = {
	title: "Dashboard",
	url: "/dashboard",
	icon: LayoutDashboard,
}

const biAnalyticsItem: NavMainItem & { url: string } = {
	title: "BI Analytics",
	url: "/accounting/bi-analytics",
	icon: Award,
	badge: "BI",
}

function getQuanbySections(
	role: AppRole,
	primaryInvoiceTitle: string,
	allowedRoutes: readonly string[],
	pendingRoutes: readonly string[],
	registeredBirForms: readonly string[] = [],
	reminderFormTypes: ReadonlySet<string> = new Set()
): NavSection[] {
	const visibleModules = getAccountingModulesByCategory().flatMap(([, modules]) =>
		modules
			.filter(module => canAccessAnyCapability(role, [module.accessCapability]))
			.map(module => ({
				module,
				item: {
					title:
						module.slug === "sales-invoice"
							? primaryInvoiceTitle
							: module.slug === "receipt-template"
								? `${primaryInvoiceTitle} Template`
								: module.shortTitle,
					url: `/accounting/${module.slug}`,
					icon: Award,
					badge: module.prefix,
					description: module.description,
					needsSetup: pendingRoutes.includes(`/accounting/${module.slug}`),
				} satisfies NavMainItem,
			}))
			.filter(({ item }) => canAccessRouteForUser(role, item.url, allowedRoutes))
	)
	const visibleModuleItems = new Map(visibleModules.map(({ module, item }) => [module.slug, item]))
	// The server returns platform-only paths exclusively to platform operators.
	const hasPlatformAccess = allowedRoutes.includes("/superadmin/audit-trails")

	function takeModule(slug: string, title: string) {
		const item = visibleModuleItems.get(slug)
		if (!item) return null
		return { ...item, title }
	}

	function routeItem(title: string, url: string, description: string) {
		const [pathname] = url.split(/[?#]/, 1)
		if (!pathname || !canAccessRouteForUser(role, pathname, allowedRoutes)) return null
		return { title, url, icon: Award, description } satisfies NavMainItem
	}

	function platformItem(title: string, url: string, description: string) {
		return hasPlatformAccess ? routeItem(title, url, description) : null
	}

	const setup = [
		routeItem(
			"Client Workspaces",
			"/accounting/client-workspaces",
			"Choose a client or manage separate client workspaces and staff access."
		),
		takeModule("company-profile", "Company Profile"),
		takeModule("chart-of-accounts", "Chart of Accounts"),
		takeModule("tax-configuration", "Tax Configuration"),
		takeModule("adjustment-series", "Adjustment Series"),
		takeModule("pos-terminals", "POS Terminals"),
		takeModule("receipt-template", `${primaryInvoiceTitle} Template`),
		routeItem(
			"Suppliers",
			"/shared/suppliers-directory",
			"Maintain the supplier directory used by purchase invoices."
		),
		takeModule("opening-trial-balance", "Opening Trial Balance"),
		takeModule("user-management", "User Management"),
		routeItem("Branches", "/settings/branches", "Maintain company branches and issuing locations."),
	].filter(item => item !== null)

	const sourceDocuments = [
		takeModule("sales-invoice", primaryInvoiceTitle),
		platformItem(
			"Billing & Collections",
			"/accounting/billing-collections",
			"Manage billing records and collections."
		),
		routeItem(
			"Purchase Invoice",
			"/accounting/accounts-payable",
			"Record supplier purchases with their cash disbursement."
		),
		routeItem(
			"Purchase Orders",
			"/accounting/purchase-orders",
			"Record unpaid supplier purchases and settle them later through Payments."
		),
		routeItem(
			"Accounts Receivable",
			"/accounting/accounts-receivable",
			"Review customer balances, adjustments and aging."
		),
		routeItem(
			"Orders of Payment",
			"/accounting/accounts-receivable?view=orders-of-payment",
			"Download orders of payment for outstanding charge invoices."
		),
		routeItem(
			"Source Documents",
			"/accounting/source-documents",
			"Review accounting source records."
		),
	].filter(item => item !== null)

	const payments = [
		takeModule("payments", "Payments and Vouchers"),
		routeItem(
			"Voucher Approvals",
			"/accounting/accounts-payable?tab=vouchers",
			"Review and approve draft disbursement vouchers."
		),
		routeItem(
			"Check Register",
			"/accounting/payments?instrument=check",
			"Review and export check payments."
		),
		routeItem(
			"ADA Register",
			"/accounting/payments?instrument=ada",
			"Review and export authority-to-debit payments."
		),
		routeItem(
			"Receipts",
			"/accounting/receipts",
			"Review customer receipts recorded against sales invoices."
		),
	].filter(item => item !== null)

	const cashAndBanking = [
		routeItem(
			"Daily Cash Receipts",
			"/accounting/cash-receipts-journal?view=daily",
			"Review daily collections by payment method."
		),
		platformItem("Treasury", "/accounting/treasury", "Review bank balances and cash positions."),
		platformItem(
			"Bank Accounts",
			"/accounting/treasury?tab=bank-accounts",
			"Maintain bank accounts and their ledger mappings."
		),
		platformItem(
			"Bank Transactions",
			"/accounting/treasury?tab=transactions",
			"Record deposits, transfers and other bank movements."
		),
		platformItem(
			"Bank Reconciliation",
			"/accounting/reconciliation",
			"Import bank statements, match book entries and export reconciliation reports."
		),
		platformItem(
			"Bank Reconciliation Reports",
			"/accounting/reconciliation?tab=history",
			"Review closed reconciliations and export their reports."
		),
		platformItem(
			"Release Utilization",
			"/accounting/treasury?tab=release-utilization",
			"Review treasury releases and utilization."
		),
	].filter(item => item !== null)

	const books = [
		routeItem(
			"Sales Book Journal",
			"/accounting/sales-book-journal",
			"Review vatable, tax-exempt, and zero-rated sales."
		),
		...STATUTORY_SALES_BOOKS.flatMap(book => {
			if (!canAccessRouteForUser(role, "/accounting/statutory-sales-books", allowedRoutes))
				return []
			return [
				{
					title: book.title,
					url: `/accounting/statutory-sales-books/${book.slug}`,
					icon: Award,
					description: book.description,
				} satisfies NavMainItem,
			]
		}),
		routeItem(
			"Manual Invoices During Downtime",
			"/accounting/manual-invoices",
			"Record and review pre-printed invoices issued while the system was down."
		),
		routeItem(
			"Offline Official Numbers",
			"/accounting/offline-official-numbers",
			"Historical reserved number blocks. New offline invoices are numbered on sync."
		),
		routeItem(
			"Offline Invoice Reconciliation",
			"/accounting/offline-reconciliation",
			"Provisional offline numbers, final serials, and sync status."
		),
		routeItem(
			"Cash Receipts Journal",
			"/accounting/cash-receipts-journal",
			"Review VAT-exclusive receipts and output VAT."
		),
		routeItem(
			"Purchases Book Journal",
			"/accounting/purchases-book-journal",
			"Review vatable and VAT-exempt purchases."
		),
		routeItem(
			"Cash Disbursements Journal",
			"/accounting/cash-disbursements-journal",
			"Review VAT-exclusive disbursements and input VAT."
		),
		routeItem(
			"Check Disbursements Journal",
			"/accounting/cash-disbursements-journal?instrument=check",
			"Review the posted journal entries for check payments."
		),
		takeModule("x-reading", "X Reading"),
		takeModule("z-reading", "Z Reading"),
		takeModule("general-journal", "General Journal and JEV"),
		takeModule("general-ledger", "General Ledger"),
		routeItem(
			"Subsidiary Ledger",
			"/accounting/general-ledger?view=subsidiary-ledger",
			"Filter posted entries by branch, customer or supplier."
		),
	].filter(item => item !== null)

	const financialReports = [
		routeItem("Finance Overview", "/accounting/finance", "Open the finance module directory."),
		routeItem(
			"Expense Tracking",
			"/accounting/accounts-payable?view=expenses",
			"Review posted supplier invoice expenses and reversals by account and period."
		),
		routeItem(
			"Payables Aging",
			"/accounting/accounts-payable?view=aging",
			"Review the age of outstanding posted supplier invoices."
		),
		routeItem(
			"Receivables Aging",
			"/accounting/accounts-receivable?view=aging",
			"Review outstanding customer balances by age."
		),
		takeModule("trial-balance", "Trial Balance"),
		routeItem(
			"Invoices Issued During Downtime (Offline)",
			"/accounting/reports/invoices-issued-during-downtime",
			"Offline and paper invoices issued while the system was down, with final serials and adjustment notices."
		),
		takeModule("financial-statements", "Financial Statements"),
		takeModule("adjustment-summary", "Summary of Adjustments"),
		routeItem(
			"2307 Withholding Tax - Sales",
			"/accounting/bir-forms/2307-sales",
			"Record customer certificates received for creditable withholding on sales."
		),
		routeItem(
			"2307 Withholding Tax - Purchases",
			"/accounting/bir-forms/2307-purchases",
			"Prepare supplier certificates issued for actual creditable withholding on purchases."
		),
		canAccessAnyCapability(role, ["module.accounting.business-intelligence-and-analytics"]) &&
		canAccessRouteForUser(role, biAnalyticsItem.url, allowedRoutes)
			? biAnalyticsItem
			: null,
		routeItem(
			"Schedules",
			"/accounting/schedules",
			"Prepare recurring financial and compliance schedules."
		),
	].filter(item => item !== null)

	const inventoryAndProperty = [
		routeItem(
			"Inventory Listing",
			"/accounting/inventory-listing",
			"Stock counts, valuation, and reconciliation."
		),
		routeItem(
			"Inventory Item",
			"/supply/inventory-item",
			"Register stock, record receipts and issues, and review the inventory ledger."
		),
		routeItem(
			"Inventory Ledger",
			"/supply/inventory-item?tab=ledger",
			"Review and export recorded stock movements."
		),
		routeItem(
			"Property, Plant and Equipment",
			"/accounting/property-equipment",
			"Manage asset custody, depreciation and disposals."
		),
		routeItem(
			"Depreciation Schedules",
			"/accounting/property-equipment?tab=depreciation",
			"Review and post depreciation against registered assets."
		),
		routeItem(
			"PPE Ledger Cards",
			"/accounting/property-equipment?tab=ledger",
			"View and export asset ledger cards."
		),
	].filter(item => item !== null)

	const payroll = [
		routeItem(
			"Employee Masterfile",
			"/accounting/payroll?tab=employees",
			"Maintain employee records used in payroll."
		),
		routeItem(
			"Payroll Runs",
			"/accounting/payroll",
			"Maintain employees and post payroll and remittances."
		),
		routeItem(
			"Payroll Remittances",
			"/accounting/payroll?tab=remittances",
			"Review posted deductions and record remittances."
		),
		routeItem("Payroll Planning", "/accounting/payroll/planning", "Plan and review pay periods."),
		routeItem("Time Sheets", "/accounting/time-sheets", "Record and review employee time sheets."),
	].filter(item => item !== null)

	const birForms: NavMainItem[] = getCompanyBirFormGroups(registeredBirForms).flatMap(category =>
		category.forms.flatMap(form => {
			const item = routeItem(
				`BIR ${form.formNo}`,
				birFormPath(form.slug),
				`${category.title}. ${form.frequency}. ${form.description}`
			)
			return item
				? [
						{
							...item,
							badge: form.frequency,
							sectionTitle: category.shortTitle,
							hasReminder: reminderFormTypes.has(form.formNo),
						},
					]
				: []
		})
	)

	const birCompliance = [
		takeModule("products-services", "Products and Services"),
		takeModule("customers", "Customers"),
		takeModule("discounts", "Discounts"),
		takeModule("void-transactions", "Void Transactions"),
		takeModule("refund-transactions", "Refund Transactions"),
		takeModule("sales-return", "Sales Return"),
		routeItem("Debit Memo", "/accounting/debit-memo", "Review debit memo adjustments."),
		takeModule("audit-trail", "Audit Trail"),
		takeModule("backup-disaster-recovery", "Backup and Disaster Recovery"),
		platformItem(
			"Tax Management",
			"/accounting/tax-management",
			"Compute taxes and track returns and filing schedules."
		),
		routeItem(
			"Tax Reconciliation",
			"/accounting/tax-management?tab=source-lines",
			"Review posted tax source lines and download reconciliation reports."
		),
		routeItem(
			"Electronic Sales Report",
			"/accounting/sales-invoice?view=electronic-sales-report",
			"Review EIS submissions, acknowledgments and transmission attempts."
		),
		routeItem(
			"Transition Export",
			"/accounting/transition-export",
			"Export accounting records for transition and audit review."
		),
		routeItem("Release Log", "/accounting/release-log", "Record application releases."),
		routeItem("Own Billing", "/accounting/own-billing", "Separate Quanby subscription invoices."),
		routeItem(
			"Incident Reports",
			"/accounting/incident-reports",
			"Record incidents and the BIR deadline."
		),
		routeItem("Platform Notices", "/accounting/platform-notices", "Broadcast operational notices."),
		routeItem("Support Tickets", "/accounting/support-tickets", "Workspace support requests."),
	].filter(item => item !== null)

	const support = [
		platformItem(
			"Task Manager",
			"/accounting/task-manager",
			"Review workflow tasks and due dates."
		),
		routeItem(
			"Support Settings",
			"/accounting/support-settings",
			"Manage support contact and service settings."
		),
	].filter(item => item !== null)

	const formsDirectory = routeItem(
		"BIR Forms Directory",
		"/accounting/bir-forms",
		"Open the BIR return and certificate directory."
	)
	const dueDateSchedules = routeItem(
		"BIR Due Date Schedules",
		"/accounting/bir-due-date-schedules",
		"Set custom due dates for BIR withholding tax forms."
	)

	const group = (
		title: string,
		items: NavMainItem[],
		icon: IconSvgElement,
		hasReminder = false
	): NavMainItem => ({
		title,
		icon,
		categorySlug: title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, ""),
		items,
		needsSetup: items.some(item => item.needsSetup),
		hasReminder: hasReminder || items.some(item => item.hasReminder),
	})

	return [
		{
			label: "Workspace",
			items: [
				...(dashboardItem.url && canAccessRouteForUser(role, dashboardItem.url, allowedRoutes)
					? [dashboardItem]
					: []),
				group("Setup", setup, Settings02Icon),
				group("Source Documents", sourceDocuments, ClipboardList),
				group("Payments", payments, Wallet01Icon),
				group("Cash and Banking", cashAndBanking, Wallet01Icon),
				group("Books", books, BookOpen),
				group("Financial Reports", financialReports, ChartHistogramIcon),
				group("Inventory and Property", inventoryAndProperty, ClipboardList),
				group("Payroll", payroll, Wallet01Icon),
				group("BIR Compliance", birCompliance, ClipboardCheck),
				group("BIR Forms", [...(formsDirectory ? [formsDirectory] : []), ...birForms], File01Icon),
				...(dueDateSchedules ? [group("Due Date Schedules", [dueDateSchedules], File01Icon)] : []),
				group("Workflow and Support", support, Settings02Icon),
			].filter(item => item.url || item.items?.length),
		},
	]
}

function QuickSourceDocumentAction({
	role,
	allowedRoutes,
}: {
	role: AppRole
	allowedRoutes: readonly string[]
}) {
	const { isMobile, state, setOpenMobile } = useSidebar()
	const router = useRouter()
	const isCollapsed = state === "collapsed" && !isMobile
	const [open, setOpen] = useState(false)
	const sourceDocumentActions = (
		[
			{
				title: "Invoice",
				description: "Create customer invoices that feed the Sales Book Journal.",
				manualHref: "/accounting/sales-invoice?create=1",
				icon: Invoice01Icon,
				iconClassName: styles.sourceInvoiceIcon,
			},
			{
				title: "Purchase Invoice",
				description: "Record a supplier invoice and its cash disbursement together.",
				manualHref: "/accounting/accounts-payable?tab=invoices&create=1",
				icon: File01Icon,
				iconClassName: styles.sourcePurchaseIcon,
			},
			{
				title: "Purchase Order",
				description: "Record an unpaid supplier purchase for a later manual payment.",
				manualHref: "/accounting/purchase-orders?create=1",
				icon: File01Icon,
				iconClassName: styles.sourcePurchaseIcon,
			},
		] as const
	).filter(action => canAccessRouteForUser(role, action.manualHref.split("?")[0]!, allowedRoutes))
	if (!sourceDocumentActions.length) return null

	return (
		<>
			<SidebarMenu className={styles.quickActionMenu}>
				<SidebarMenuItem>
					<SidebarMenuButton
						type="button"
						onClick={() => setOpen(true)}
						aria-label="Add source document"
						tooltip={isCollapsed ? { children: "Add source document" } : undefined}
						className={styles.quickAction}
					>
						<HugeiconsIcon icon={PlusSignIcon} className="size-4 shrink-0" strokeWidth={2.3} />
						{!isCollapsed ? (
							<span className={styles.quickActionLabel}>Add source document</span>
						) : null}
					</SidebarMenuButton>
				</SidebarMenuItem>
			</SidebarMenu>

			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>Add Source Document</DialogTitle>
						<DialogDescription>
							Choose the source document type you want to add or review.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-3 pt-2 sm:grid-cols-3">
						{sourceDocumentActions.map(action => (
							<div key={action.title} className="rounded-xl border p-4">
								<div className="flex items-start gap-3">
									<span
										className={`grid size-10 shrink-0 place-items-center rounded-lg ${action.iconClassName}`}
									>
										<HugeiconsIcon icon={action.icon} className="size-5" />
									</span>
									<span className="min-w-0 flex-1">
										<span className="font-semibold">{action.title}</span>
										<span className="text-muted-foreground mt-1 block text-xs leading-relaxed">
											{action.description}
										</span>
									</span>
								</div>
								<div className="mt-4">
									<Button
										type="button"
										size="sm"
										variant="outline"
										aria-label={`Manual entry for ${action.title}`}
										className="w-full"
										onClick={() => {
											flushSync(() => {
												setOpen(false)
												if (isMobile) setOpenMobile(false)
											})
											router.push(action.manualHref)
										}}
									>
										Manual entry
									</Button>
								</div>
							</div>
						))}
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}

export function AppSidebar({
	session,
	allowedRoutes,
	workspaceSwitcher = <ClientWorkspaceSwitcher />,
}: {
	session: AuthSession
	allowedRoutes: readonly string[]
	workspaceSwitcher?: ReactNode
}) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const primaryInvoiceTitle = "Invoice"
	const { state: setupState } = useSetupProgress()
	const notificationsQuery = useNotificationsQuery()
	const reminderFormTypes = new Set(
		(notificationsQuery.data ?? [])
			.filter(notification => {
				const context = notification.context as { formType?: unknown } | undefined
				const formType = typeof context?.formType === "string" ? context.formType : null
				if (!formType) return false
				const userId = session?.user?.id
				if (userId && (notification.readByUserIds ?? []).includes(userId)) return false
				return true
			})
			.map(notification => (notification.context as { formType: string }).formType)
	)
	const sections = getQuanbySections(
		userRole,
		primaryInvoiceTitle,
		allowedRoutes,
		pendingSetupRoutes(setupState),
		setupState.registeredBirForms ?? [],
		reminderFormTypes
	)

	return (
		<Sidebar collapsible="icon" variant="sidebar" className={styles.sidebar}>
			<SidebarHeader className={`${styles.header} pr-12 lg:pr-4`}>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className={styles.brandLink}
							render={<Link href="/dashboard" />}
							aria-label="Quanby Computerized Accounting System dashboard"
						>
							<QAccountingBrand className="gap-2.5 group-data-[collapsible=icon]:[&_[data-slot=brand-copy]]:hidden [&_[data-slot=brand-logo]]:size-10 [&_[data-slot=brand-logo]]:rounded-xl [&_[data-slot=brand-logo]]:p-1 group-data-[collapsible=icon]:[&_[data-slot=brand-logo]]:size-8 [&_[data-slot=brand-name]]:text-[13px] [&_[data-slot=brand-tagline]]:max-w-none [&_[data-slot=brand-tagline]]:text-[9px]" />
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
				{workspaceSwitcher}
				<QuickSourceDocumentAction role={userRole} allowedRoutes={allowedRoutes} />
			</SidebarHeader>
			<SidebarContent className={styles.content}>
				{sections.map(section => (
					<NavMain key={section.label} items={section.items} label={section.label} />
				))}
			</SidebarContent>
			<SidebarFooter className={styles.footer}>
				<NavUser session={session} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
