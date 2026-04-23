"use client"

import Image from "next/image"
import Link from "next/link"
import { BookOpen, ClipboardCheck, ClipboardList, TaskAdd01Icon } from "@hugeicons/core-free-icons"

import type { AuthSession } from "@repo/auth"
import type { AppCapability, AppRole } from "@repo/contracts"

import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
} from "@/core/components/ui/sidebar"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { getAccountingModulesByCategory } from "@/features/accounting-fmis/accounting-modules"
import { FINANCE_MODULES } from "@/features/finance-core/finance-config"

import {
	assetNavItems,
	endUserNavItems,
	inspectionNavItems,
	mainNavItems,
	NavMain,
	reportNavItems,
	sharedNavItems,
	superadminNavItems,
	supplyNavItems,
	type NavMainItem,
} from "./nav-main"
import { NavSecondary, secondaryNavItems } from "./nav-secondary"
import { NavUser } from "./nav-user"

// Slugs for dedicated static pages (take priority over [module] dynamic route)
const GL_DEDICATED_SLUG = "general-ledger"
const COA_DEDICATED_SLUG = "chart-of-accounts"
const GJ_DEDICATED_SLUG = "general-journal"
const TAX_DEDICATED_SLUG = "tax-management"
const TASK_MANAGER_DEDICATED_SLUG = "task-manager"
const PROCUREMENT_PLANNING_URLS = new Set(["/enduser/ppmp", "/enduser/app", "/reports/pr"])

type NavSection = {
	label: string
	items: NavMainItem[]
}

type AccountingNavSectionOptions = {
	includeWorkspaceLink?: boolean
}

type LguSectionOptions = {
	includeFinanceWorkspaceLink?: boolean
}

function filterNavItemsByRole(items: NavMainItem[], role: AppRole): NavMainItem[] {
	return items.filter(item => canAccessRouteUrl(role, item.url))
}

function getAccountingNavSections(
	role: AppRole,
	options: AccountingNavSectionOptions = {},
): NavSection[] {
	const sections: NavSection[] = []
	const { includeWorkspaceLink = true } = options

	const workspaceItems: NavMainItem[] = []

	if (includeWorkspaceLink && canAccessAnyCapability(role, ["workspace.accounting"])) {
		workspaceItems.push({
			title: "Accounting FMIS",
			url: "/accounting",
			icon: BookOpen,
			badge: "FMIS",
		})
	}

	// General Ledger — dedicated standalone page
	if (canAccessAnyCapability(role, ["module.accounting.general-ledger" as AppCapability])) {
		workspaceItems.push({
			title: "General Ledger",
			url: "/accounting/general-ledger",
			icon: ClipboardList,
			badge: "GL",
		})
	}

	// General Journal — book of original entry, feeds the GL
	if (canAccessAnyCapability(role, ["module.accounting.general-ledger" as AppCapability])) {
		workspaceItems.push({
			title: "General Journal",
			url: "/accounting/general-journal",
			icon: ClipboardList,
			badge: "GJ",
		})
	}

	// Chart of Accounts — dedicated standalone page (master data for GL account codes)
	if (canAccessAnyCapability(role, ["module.accounting.general-ledger" as AppCapability])) {
		workspaceItems.push({
			title: "Chart of Accounts",
			url: "/accounting/chart-of-accounts",
			icon: ClipboardList,
			badge: "COA",
		})
	}

	// Tax Management — dedicated standalone page
	if (canAccessAnyCapability(role, ["module.accounting.tax-management" as AppCapability])) {
		workspaceItems.push({
			title: "Tax Management",
			url: "/accounting/tax-management",
			icon: ClipboardList,
			badge: "TAX",
		})
	}

	if (workspaceItems.length > 0) {
		sections.push({ label: "Accounting FMIS", items: workspaceItems })
	}

	// Task Management — own section
	if (
		canAccessAnyCapability(role, [
			"module.accounting.workflow-task-management" as AppCapability,
		])
	) {
		sections.push({
			label: "Task Management",
			items: [
				{
					title: "Task Manager",
					url: "/accounting/task-manager",
					icon: TaskAdd01Icon,
					badge: "TM",
				},
			],
		})
	}

	for (const [category, modules] of getAccountingModulesByCategory()) {
		const items = modules
			.filter(module => !(role === "budget_officer" && module.slug === "budgeting-and-forecasting"))
			.filter(module => module.slug !== GL_DEDICATED_SLUG) // GL has its own dedicated page above
			.filter(module => module.slug !== COA_DEDICATED_SLUG) // COA has its own dedicated page above
			.filter(module => module.slug !== GJ_DEDICATED_SLUG) // GJ has its own dedicated page above
			.filter(module => module.slug !== TAX_DEDICATED_SLUG) // TAX has its own dedicated page above
			.filter(module => module.slug !== TASK_MANAGER_DEDICATED_SLUG) // TM has its own dedicated page above
			.filter(module =>
				canAccessAnyCapability(role, [
					(module.accessCapability ??
						(`module.accounting.${module.slug}` as AppCapability)) as AppCapability,
				])
			)
			.map<NavMainItem>(module => ({
				title: module.shortTitle,
				url: `/accounting/${module.slug}`,
				icon: ClipboardList,
				badge: module.prefix,
			}))
		if (items.length > 0) sections.push({ label: category, items })
	}

	return sections
}

function getLguSections(role: AppRole, options: LguSectionOptions = {}): NavSection[] {
	const items: NavMainItem[] = []
	const { includeFinanceWorkspaceLink = true } = options
	if (canAccessAnyCapability(role, ["workspace.lgu_permits"])) {
		items.push({
			title: "Permits & Clearances",
			url: "/lgu/permits",
			icon: ClipboardCheck,
			badge: "LGU",
		})
	}
	if (includeFinanceWorkspaceLink && canAccessAnyCapability(role, ["workspace.finance_core"])) {
		items.push({ title: "Financial Management", url: "/lgu/fms", icon: BookOpen, badge: "FMS" })
	}
	if (role === "budget_officer" || role === "accounting_officer") {
		items.push({
			title: "Monitoring & Reporting",
			url: "/lgu/fms/monitoring-reporting",
			icon: ClipboardList,
			badge: "MR",
		})
	}
	if (role === "accounting_officer") {
		items.push({
			title: "Revenue Collection",
			url: "/lgu/fms/revenue-collection",
			icon: ClipboardList,
			badge: "RC",
		})
		items.push({
			title: "Audit & Reconciliation",
			url: "/lgu/fms/audit-reconciliation",
			icon: ClipboardList,
			badge: "AR",
		})
		items.push({
			title: "Year-End Closing & Audit",
			url: "/lgu/fms/year-end-closing",
			icon: ClipboardList,
			badge: "YEC",
		})
	}
	items.push(
		...FINANCE_MODULES.filter(module =>
			canAccessAnyCapability(role, [`module.finance_core.${module.slug}` as AppCapability])
		).map<NavMainItem>(module => ({
			title: module.title,
			url: `/lgu/fms/${module.slug}`,
			icon: ClipboardList,
			badge: module.prefix,
		}))
	)
	return items.length > 0 ? [{ label: "LGU Services", items }] : []
}

function getNavSections(role: AppRole): NavSection[] {
	if (role === "department_user") {
		return [
			{ label: "End User", items: endUserNavItems },
			{ label: "Shared", items: sharedNavItems },
			...getLguSections(role),
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "procurement_bac_officer") {
		return [
			{ label: "Procurement", items: endUserNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "supply_property_officer") {
		return [
			{ label: "Supply and Property", items: supplyNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
			{ label: "Asset", items: assetNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "inspection_officer") {
		return [
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (
		role === "budget_officer" ||
		role === "accounting_officer" ||
		role === "treasury_collections_officer" ||
		role === "internal_auditor"
	) {
		const showProcurementPlanning =
			role === "budget_officer" || role === "treasury_collections_officer"
		const procurementPlanningNavItems = endUserNavItems.filter(item =>
			PROCUREMENT_PLANNING_URLS.has(item.url)
		)
		const accountingReportNavItems = reportNavItems.filter(
			item =>
				item.url !== "/reports/compile-reports" &&
				(!showProcurementPlanning || !PROCUREMENT_PLANNING_URLS.has(item.url))
		)

		return [
			{ label: "Overview", items: mainNavItems },
			...(showProcurementPlanning
				? [{ label: "Procurement Planning", items: procurementPlanningNavItems }]
				: []),
			{ label: "Reports", items: accountingReportNavItems },
			{ label: "Shared", items: sharedNavItems },
			...getAccountingNavSections(role, { includeWorkspaceLink: false }),
			...getLguSections(role, { includeFinanceWorkspaceLink: false }),
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "system_admin") {
		return [
			{ label: "Administration", items: superadminNavItems },
			{ label: "End User", items: endUserNavItems },
			{ label: "Supply and Property", items: supplyNavItems },
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Asset", items: assetNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
			...getAccountingNavSections(role),
			...getLguSections(role),
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	return [{ label: "Main", items: filterNavItemsByRole(mainNavItems, role) }].filter(
		section => section.items.length > 0
	)
}

export function AppSidebar({ session }: { session: AuthSession }) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const sections = getNavSections(userRole)

	return (
		<Sidebar collapsible="icon" variant="inset" className="border-sidebar-border/70 border-r">
			<SidebarHeader className="p-3">
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className="border-sidebar-border/70 bg-sidebar/85 hover:bg-sidebar-accent h-14 rounded-xl border px-3 shadow-sm"
							render={<Link href="/dashboard" />}
						>
							<div className="flex aspect-square items-center justify-center p-2">
								<Image src="/hsi.png" alt="HSI" width={40} height={40} className="rounded-md" />
							</div>
							<div className="grid flex-1 text-left text-lg leading-tight">
								<span className="truncate font-semibold">HSI</span>
								<span className="truncate text-xs font-extralight">Financial Management</span>
							</div>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>
			<SidebarContent>
				{sections.map(section => (
					<NavMain key={section.label} items={section.items} label={section.label} />
				))}
				<NavSecondary items={secondaryNavItems} />
			</SidebarContent>
			<SidebarFooter>
				<NavUser session={session} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
