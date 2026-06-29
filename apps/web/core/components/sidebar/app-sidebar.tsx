"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import {
	Award,
	BookOpen,
	Building,
	ClipboardList,
	LayoutDashboard,
	NoteIcon,
	Settings02Icon,
	Shield01Icon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"

import type { AuthSession } from "@repo/auth"
import type { AppRole } from "@repo/contracts"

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
import { birDocumentTitleForScope, DEFAULT_ISSUING_SCOPE } from "@/core/lib/bir-document-labels"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import {
	getAccountingCategorySlug,
	getAccountingModulesByCategory,
	type AccountingModuleCategory,
} from "@/features/accounting-fmis/accounting-modules"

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

const categoryIcons: Record<AccountingModuleCategory, IconSvgElement> = {
	"Setup": Building,
	"Optional": Settings02Icon,
	"Sales": ClipboardList,
	"Books of Accounts": BookOpen,
	"Reports": NoteIcon,
	"Audit and Compliance": Shield01Icon,
}

const popupCategoryTitles = new Set<AccountingModuleCategory>([
	"Setup",
	"Optional",
	"Sales",
	"Books of Accounts",
	"Reports",
])

const biAnalyticsItem: NavMainItem & { url: string } = {
	title: "BI Analytics",
	url: "/accounting/bi-analytics",
	icon: Award,
	badge: "BI",
}

function getQuanbySections(
	role: AppRole,
	primaryInvoiceTitle: string,
	allowedRoutes: readonly string[]
): NavSection[] {
	const workspaceItems: NavMainItem[] = []

	if (dashboardItem.url && canAccessRouteForUser(role, dashboardItem.url, allowedRoutes)) {
		workspaceItems.push(dashboardItem)
	}

	for (const [category, modules] of getAccountingModulesByCategory()) {
		const children = modules
			.filter(module => canAccessAnyCapability(role, [module.accessCapability]))
			.map<NavMainItem>(module => ({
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
			}))
			.filter((item): item is NavMainItem & { url: string } =>
				Boolean(item.url && canAccessRouteForUser(role, item.url, allowedRoutes))
			)

		if (
			category === "Audit and Compliance" &&
			biAnalyticsItem.url &&
			canAccessAnyCapability(role, ["module.accounting.business-intelligence-and-analytics"]) &&
			canAccessRouteForUser(role, biAnalyticsItem.url, allowedRoutes)
		) {
			children.push(biAnalyticsItem)
		}

		if (children.length > 0) {
			const categorySlug = getAccountingCategorySlug(category)
			workspaceItems.push({
				title: category,
				url: popupCategoryTitles.has(category) ? undefined : `/accounting?category=${categorySlug}`,
				icon: categoryIcons[category],
				categorySlug,
				items: children,
			})
		}
	}

	return [{ label: "Workspace", items: workspaceItems }]
}

export function AppSidebar({
	session,
	allowedRoutes,
}: {
	session: AuthSession
	allowedRoutes: readonly string[]
}) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const [primaryInvoiceTitle, setPrimaryInvoiceTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const sections = getQuanbySections(userRole, primaryInvoiceTitle, allowedRoutes)

	useEffect(() => {
		let cancelled = false
		fetch("/api/setup/issuing-scope", { cache: "no-store" })
			.then(response => (response.ok ? response.json() : null))
			.then((data: { documentTitle?: string } | null) => {
				if (!cancelled && data?.documentTitle) setPrimaryInvoiceTitle(data.documentTitle)
			})
			.catch(() => {
				if (!cancelled) setPrimaryInvoiceTitle(birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE))
			})
		return () => {
			cancelled = true
		}
	}, [])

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
							<div className="flex aspect-square items-center justify-center p-1">
								<Image
									src="/qaccounting.png"
									alt="QAcctg"
									width={42}
									height={42}
									className="rounded-md object-contain"
								/>
							</div>
							<div className="grid flex-1 text-left leading-tight">
								<span className="truncate text-lg font-semibold">QAcctg</span>
								<span className="truncate text-xs font-extralight">POS + Accounting</span>
							</div>
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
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
