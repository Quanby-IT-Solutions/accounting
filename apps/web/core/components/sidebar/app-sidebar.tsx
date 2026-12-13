"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
	Award,
	BookOpen,
	ClipboardCheck,
	ClipboardList,
	File01Icon,
	Invoice01Icon,
	LayoutDashboard,
	NoteIcon,
	PlusSignIcon,
	Settings02Icon,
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
import { birFormPath, getBirFormGroups } from "@/features/accounting-fmis/bir-form-catalog"
import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

import { NavMain, type NavMainItem } from "./nav-main"
import { NavUser } from "./nav-user"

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

const PLACEHOLDER_ITEM_DESCRIPTION = "Reserved for this accounting workflow."

function placeholderItem(title: string): NavMainItem {
	return {
		title,
		icon: Award,
		description: PLACEHOLDER_ITEM_DESCRIPTION,
	}
}

function getQuanbySections(
	role: AppRole,
	primaryInvoiceTitle: string,
	allowedRoutes: readonly string[],
	pendingRoutes: readonly string[]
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

	function takeModule(slug: string, title: string) {
		const item = visibleModuleItems.get(slug)
		if (!item) return null
		return { ...item, title }
	}

	function routeItem(title: string, url: string, description: string) {
		if (!canAccessRouteForUser(role, url, allowedRoutes)) return null
		return { title, url, icon: Award, description } satisfies NavMainItem
	}

	const setup = [
		takeModule("company-profile", "Company Profile"),
		takeModule("chart-of-accounts", "Chart of Accounts"),
		takeModule("tax-configuration", "Tax Configuration"),
		takeModule("receipt-template", `${primaryInvoiceTitle} Template`),
		routeItem(
			"Suppliers",
			"/shared/suppliers-directory",
			"Maintain the supplier directory used by purchase invoices."
		),
		takeModule("opening-trial-balance", "Opening Trial Balance"),
		takeModule("user-management", "User Management"),
	].filter(item => item !== null)

	const sourceDocuments = [
		takeModule("sales-invoice", "Invoice"),
		routeItem(
			"Purchase Invoice",
			"/accounting/accounts-payable",
			"Create and manage supplier purchase invoices."
		),
	].filter(item => item !== null)

	const payments = [
		takeModule("payments", "Payments"),
		routeItem(
			"Receipts",
			"/accounting/receipts",
			"Review customer receipts recorded against sales invoices."
		),
	].filter(item => item !== null)

	const books = [
		routeItem(
			"Sales Book Journal",
			"/accounting/sales-book-journal",
			"Review vatable, tax-exempt, and zero-rated sales."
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
		takeModule("general-journal", "General Journal"),
		takeModule("general-ledger", "General Ledger"),
	].filter(item => item !== null)

	const financialReports = [
		takeModule("trial-balance", "Trial Balance"),
		takeModule("financial-statements", "Financial Statements"),
		takeModule("bir-reports", "Tax Returns"),
		routeItem(
			"Schedules",
			"/accounting/schedules",
			"Prepare recurring financial and compliance schedules."
		) ?? placeholderItem("Schedules"),
	].filter(item => item !== null)

	const birForms: NavMainItem[] = [
		...[
			routeItem(
				"All BIR Forms",
				"/accounting/bir-forms",
				"Browse BIR forms by tax type and filing frequency."
			),
		].filter(item => item !== null),
		...getBirFormGroups().flatMap(category =>
			category.forms.flatMap(form => {
				const item = routeItem(
					`BIR ${form.formNo}`,
					birFormPath(form.slug),
					`${category.title}. ${form.frequency}. ${form.description}`
				)
				return item ? [{ ...item, badge: form.frequency, sectionTitle: category.shortTitle }] : []
			})
		),
	]

	const birCompliance = [
		takeModule("company-profile", "Company"),
		takeModule("products-services", "Products and Services"),
		routeItem(
			"Inventory Listing",
			"/accounting/inventory-listing",
			"Stock counts, valuation, and reconciliation."
		),
		takeModule("customers", "Customers"),
		takeModule("pos-terminals", "POS Terminals"),
		takeModule("discounts", "Discounts"),
		takeModule("void-transactions", "Void Transactions"),
		takeModule("refund-transactions", "Refund Transactions"),
		takeModule("sales-return", "Sales Return"),
		takeModule("x-reading", "X Reading"),
		takeModule("z-reading", "Z Reading"),
		takeModule("task-manager", "Task Manager"),
		takeModule("audit-trail", "Audit Trail"),
		takeModule("backup-disaster-recovery", "Backup and Disaster Recovery"),
		canAccessAnyCapability(role, ["module.accounting.business-intelligence-and-analytics"]) &&
		biAnalyticsItem.url &&
		canAccessRouteForUser(role, biAnalyticsItem.url, allowedRoutes)
			? biAnalyticsItem
			: null,
	].filter(item => item !== null)

	const payroll = [
		routeItem("My Payslips", "/accounting/payroll/my-payslips", "View released employee payslips."),
		routeItem("Payroll Runs", "/accounting/payroll/runs", "Create and review payroll run periods."),
		routeItem(
			"Payroll Imports",
			"/accounting/payroll/imports",
			"Validate opening balance workbooks."
		),
		routeItem(
			"Absence Disputes",
			"/accounting/payroll/absence-disputes",
			"Review and follow employee absence disputes."
		),
		routeItem(
			"Dispute Review Inbox",
			"/accounting/payroll/dispute-review",
			"Review submitted payroll disputes."
		),
		routeItem(
			"Employee Pay Records",
			"/accounting/payroll/employee-pay-records",
			"Review loans, increments, and final pay."
		),
		routeItem(
			"Service Records",
			"/accounting/payroll/service-records",
			"Prepare service records and signatures."
		),
		routeItem(
			"Reports & Settings",
			"/accounting/payroll/reports-settings",
			"Review payroll setup, exports, and audit."
		),
	].filter(item => item !== null)

	const group = (title: string, items: NavMainItem[], icon: IconSvgElement): NavMainItem => ({
		title,
		icon,
		categorySlug: title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, ""),
		items,
		needsSetup: items.some(item => item.needsSetup),
	})

	return [
		{
			label: "Workspace",
			items: [
				...(dashboardItem.url && canAccessRouteForUser(role, dashboardItem.url, allowedRoutes)
					? [dashboardItem]
					: []),
				group("Setup", setup, Settings02Icon),
				group("SOURCE DOCUMENTS", sourceDocuments, ClipboardList),
				group("Payments", payments, NoteIcon),
				group("Books", books, BookOpen),
				group("Financial Reports", financialReports, NoteIcon),
				group("Payroll", payroll, Award),
				group("BIR Compliance", birCompliance, ClipboardCheck),
				group("BIR Forms", birForms, NoteIcon),
			],
		},
	]
}

function QuickSourceDocumentAction() {
	const { isMobile, state, setOpenMobile } = useSidebar()
	const router = useRouter()
	const isCollapsed = state === "collapsed" && !isMobile
	const [open, setOpen] = useState(false)
	const sourceDocumentActions = [
		{
			title: "Invoice",
			description: "Create customer invoices that feed the Sales Book Journal.",
			manualHref: "/accounting/sales-invoice?create=1",
			icon: Invoice01Icon,
			iconClassName: "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300",
		},
		{
			title: "Purchase Invoice",
			description: "Create supplier invoices that feed the Purchases Book Journal.",
			manualHref: "/accounting/accounts-payable?tab=invoices&create=1",
			icon: File01Icon,
			iconClassName: "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300",
		},
	] as const

	return (
		<>
			<SidebarMenu className="border-sidebar-border/70 mt-3 border-t pt-3">
				<SidebarMenuItem>
					<SidebarMenuButton
						type="button"
						onClick={() => setOpen(true)}
						aria-label="Add source document"
						tooltip={isCollapsed ? { children: "Add source document" } : undefined}
						className="bg-primary text-primary-foreground hover:bg-primary/90 h-9 w-full rounded-md px-3 transition-colors"
					>
						<HugeiconsIcon icon={PlusSignIcon} className="size-4 shrink-0" strokeWidth={2.3} />
						{!isCollapsed ? (
							<span className="truncate text-[13px] font-semibold">Add Source Document</span>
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
					<div className="grid gap-3 pt-2 sm:grid-cols-2">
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
}: {
	session: AuthSession
	allowedRoutes: readonly string[]
}) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const primaryInvoiceTitle = "Invoice"
	const { state: setupState } = useSetupProgress()
	const sections = getQuanbySections(
		userRole,
		primaryInvoiceTitle,
		allowedRoutes,
		pendingSetupRoutes(setupState)
	)

	return (
		<Sidebar collapsible="icon" variant="inset" className="border-sidebar-border/70 border-r">
			<SidebarHeader className="p-3 pr-12 lg:pr-3">
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className="border-sidebar-border/70 bg-sidebar/85 hover:bg-sidebar-accent h-14 rounded-xl border px-3 shadow-sm"
							render={<Link href="/dashboard" />}
							aria-label="QAccounting dashboard"
						>
							<QAccountingBrand className="gap-2.5 group-data-[collapsible=icon]:[&_[data-slot=brand-copy]]:hidden [&_[data-slot=brand-logo]]:size-9 [&_[data-slot=brand-logo]]:rounded-lg [&_[data-slot=brand-logo]]:p-1 group-data-[collapsible=icon]:[&_[data-slot=brand-logo]]:size-8 [&_[data-slot=brand-name]]:text-base [&_[data-slot=brand-tagline]]:max-w-36 [&_[data-slot=brand-tagline]]:text-[9px]" />
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
				{canAccessRouteForUser(userRole, "/accounting/source-documents", allowedRoutes) ? (
					<QuickSourceDocumentAction />
				) : null}
			</SidebarHeader>
			<SidebarContent>
				{sections.map(section => (
					<NavMain key={section.label} items={section.items} label={section.label} />
				))}
			</SidebarContent>
			<SidebarFooter>
				<NavUser session={session} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
