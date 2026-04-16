"use client"

import Image from "next/image"
import Link from "next/link"

import type { AuthSession } from "@repo/auth"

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

import {
	accountingNavItems,
	assetNavItems,
	endUserNavItems,
	inspectionNavItems,
	lguNavItems,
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

type AppRole = "enduser" | "supply" | "inspection" | "accounting" | "superadmin"

type NavSection = {
	label: string
	items: NavMainItem[]
}

const ALL_AUTH_ROLES: AppRole[] = ["enduser", "supply", "inspection", "accounting", "superadmin"]

const navItemAccess: Record<string, AppRole[]> = {
	"/dashboard": ALL_AUTH_ROLES,
	"/superadmin/dashboard": ["superadmin"],
	"/superadmin/approval-sequence": ["superadmin"],
	"/superadmin/user-management": ["superadmin"],
	"/superadmin/department": ["superadmin"],
	"/superadmin/audit-trails": ["superadmin"],
	"/reports/pr": ["enduser", "supply", "superadmin"],
	"/reports/ris": ["enduser", "supply", "superadmin"],
	"/enduser/my-items": ["enduser"],
	"/enduser/delivery-tracking": ["enduser"],
	"/enduser/ppmp": ["enduser", "supply"],
	"/enduser/app": ["enduser", "supply"],
	"/supply/inventory-item": ["supply", "superadmin"],
	"/supply/batch-expiry-monitoring": ["supply", "superadmin"],
	"/supply/depreciation": ["supply", "accounting", "superadmin"],
	"/inventory/barcode-operations": ["supply", "superadmin"],
	"/supply/issued-items": ["supply", "inspection"],
	"/supply/delivery-tracking": ["supply", "superadmin"],
	"/supply/audit-trails": ["supply", "superadmin"],
	"/reports/iar": ["supply", "inspection", "accounting", "superadmin"],
	"/reports/rpci": ["supply", "superadmin"],
	"/reports/rpcppe": ["inspection", "superadmin"],
	"/reports/iirup": ["inspection", "superadmin"],
	"/reports/iirusp": ["inspection", "superadmin"],
	"/reports/rpcsp": ["inspection", "superadmin"],
	"/accounting": ["accounting", "superadmin"],
	"/accounting/general-ledger": ["accounting", "superadmin"],
	"/accounting/accounts-payable": ["accounting", "superadmin"],
	"/accounting/accounts-receivable": ["accounting", "superadmin"],
	"/accounting/finance": ["accounting", "superadmin"],
	"/accounting/budgeting-and-forecasting": ["accounting", "superadmin"],
	"/accounting/tax-management": ["accounting", "superadmin"],
	"/accounting/reconciliation": ["accounting", "superadmin"],
	"/accounting/billing-and-collections": ["accounting", "superadmin"],
	"/accounting/financial-reporting-other-reports-generation": ["accounting", "superadmin"],
	"/reports/compile-reports": ["accounting", "superadmin"],
	"/reports/wmr": ["supply", "superadmin"],
	"/asset/asset-property": ["superadmin"],
	"/asset/depreciation-tracking": ["superadmin"],
	"/reports/stock-card": ["supply", "superadmin"],
	"/reports/property-card": ["supply", "superadmin"],
	"/reports/rsmi": ["supply", "superadmin"],
	"/reports/ptr": ["supply", "superadmin"],
	"/reports/ppelc": ["supply", "superadmin"],
	"/reports/spc": ["supply", "superadmin"],
	"/reports/splc": ["supply", "superadmin"],
	"/reports/regspi": ["supply", "superadmin"],
	"/reports/itr": ["supply", "superadmin"],
	"/reports/rrsp": ["supply", "superadmin"],
	"/reports/rspi": ["supply", "superadmin"],
	"/reports/rlsddsp": ["supply", "superadmin"],
	"/reports/par": ["supply", "superadmin"],
	"/reports/ics": ["supply", "superadmin"],
	"/reports/rlsddp": ["supply", "superadmin"],
	"/shared/suppliers-directory": ALL_AUTH_ROLES,
	"/lgu/permits": ["enduser", "supply", "superadmin"],
	"/lgu/fms": ["enduser", "supply", "superadmin"],
	"/lgu/fms/budget-proposals": ["enduser", "supply", "superadmin"],
	"/lgu/fms/budget-allocations": ["enduser", "supply", "superadmin"],
	"/lgu/fms/fund-releases": ["enduser", "supply", "superadmin"],
	"/lgu/fms/revenue-collections": ["enduser", "supply", "superadmin"],
	"/lgu/fms/expenditure-reports": ["enduser", "supply", "superadmin"],
	"/lgu/fms/audit-reports": ["enduser", "supply", "superadmin"],
}

function filterNavItemsByRole(items: NavMainItem[], role?: string): NavMainItem[] {
	if (!role) return items
	return items.filter(item => {
		const allowedRoles = navItemAccess[item.url]
		if (!allowedRoles) return true
		return allowedRoles.includes(role as AppRole)
	})
}

function extractRole(user: AuthSession["user"] | undefined): string | undefined {
	if (!user || typeof user !== "object" || !("role" in user)) return undefined
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : undefined
}

function getNavSections(role?: string): NavSection[] {
	if (role === "enduser") {
		return [
			{ label: "End User", items: endUserNavItems },
			{ label: "LGU Services", items: lguNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "supply") {
		return [
			{ label: "Supply", items: supplyNavItems },
			{ label: "LGU Services", items: lguNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "inspection") {
		return [
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "accounting") {
		return [
			{ label: "Accounting", items: accountingNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	if (role === "superadmin") {
		return [
			{ label: "Administration", items: superadminNavItems },
			{ label: "End User", items: endUserNavItems },
			{ label: "Supply", items: supplyNavItems },
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Accounting", items: accountingNavItems },
			{ label: "Asset", items: assetNavItems },
			{ label: "LGU Services", items: lguNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
			.map(section => ({ ...section, items: filterNavItemsByRole(section.items, role) }))
			.filter(section => section.items.length > 0)
	}

	return [{ label: "Main", items: filterNavItemsByRole(mainNavItems, role) }].filter(
		section => section.items.length > 0
	)
}

export function AppSidebar({ session }: { session: AuthSession }) {
	const userRole = extractRole(session?.user)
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
								<Image src="/HSI.png" alt="HSI" width={40} height={40} className="rounded-md" />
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
