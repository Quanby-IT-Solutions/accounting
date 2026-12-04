"use client"

import { type ReactNode } from "react"
import Link from "next/link"
import { DashboardSquare01Icon, Invoice01Icon, Settings01Icon } from "@hugeicons/core-free-icons"

import type { AuthSession } from "@repo/auth"
import { PRODUCT_IDENTITY } from "@repo/contracts/product-identity"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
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
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { BranchWorkspaceSwitcher } from "@/features/branch-workspaces/components/branch-workspaces-provider"

import { INVOICE_NAVIGATION, INVOICE_SETUP_NAVIGATION } from "./invoice-navigation"
import { NavMain, type NavMainItem } from "./nav-main"
import { NavUser } from "./nav-user"
import styles from "./workspace-sidebar.module.css"

export function AppSidebar({
	session,
	allowedRoutes,
	workspaceSwitcher = <BranchWorkspaceSwitcher />,
}: {
	session: AuthSession
	allowedRoutes: readonly string[]
	workspaceSwitcher?: ReactNode
}) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const visibleItems: NavMainItem[] = INVOICE_NAVIGATION.filter(item =>
		canAccessRouteForUser(userRole, item.href, allowedRoutes)
	).map(item => ({
		title: item.title,
		url: item.href,
		description: item.description,
		icon: item.href === "/dashboard" ? DashboardSquare01Icon : Invoice01Icon,
	}))
	const setupItems: NavMainItem[] = INVOICE_SETUP_NAVIGATION.filter(item =>
		canAccessRouteForUser(userRole, item.href, allowedRoutes)
	).map(item => ({
		title: item.title,
		url: item.href,
		description: item.description,
		icon: Settings01Icon,
	}))
	if (setupItems.length)
		visibleItems.push({ title: "Setup", icon: Settings01Icon, items: setupItems })

	return (
		<Sidebar collapsible="icon" variant="sidebar" className={styles.sidebar}>
			<SidebarHeader className={`${styles.header} pr-12 lg:pr-4`}>
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className={styles.brandLink}
							render={<Link href="/accounting/sales-invoice" />}
							aria-label={PRODUCT_IDENTITY}
						>
							<QAccountingBrand className="gap-2.5 group-data-[collapsible=icon]:[&_[data-slot=brand-copy]]:hidden [&_[data-slot=brand-logo]]:size-10 [&_[data-slot=brand-logo]]:rounded-xl [&_[data-slot=brand-logo]]:p-1 group-data-[collapsible=icon]:[&_[data-slot=brand-logo]]:size-8 [&_[data-slot=brand-name]]:text-[13px] [&_[data-slot=brand-tagline]]:max-w-none [&_[data-slot=brand-tagline]]:text-[9px]" />
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
				{workspaceSwitcher}
			</SidebarHeader>
			<SidebarContent className={styles.content}>
				<NavMain items={visibleItems} label="Electronic invoicing" />
			</SidebarContent>
			<SidebarFooter className={styles.footer}>
				<NavUser session={session} allowedRoutes={allowedRoutes} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
