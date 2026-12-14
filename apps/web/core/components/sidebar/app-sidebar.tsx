"use client"

import { type ReactNode } from "react"
import Link from "next/link"
import { DashboardSquare01Icon, Invoice01Icon, Settings01Icon } from "@hugeicons/core-free-icons"

import type { AuthSession } from "@repo/auth"
import {
	INCIDENT_REPORTS_ROUTE,
	ONBOARDING_APPLICATIONS_ROUTE,
	OPERATIONS_REPORT_ROUTE,
	RELEASE_LOG_ROUTE,
	TAXPAYER_EXPORT_ROUTE,
} from "@repo/contracts"
import { BRAND_IDENTITY } from "@repo/contracts/product-identity"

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

import { INVOICE_NAVIGATION, INVOICE_SETUP_NAVIGATION } from "./invoice-navigation"
import { NavMain, type NavMainItem } from "./nav-main"
import { NavUser } from "./nav-user"
import styles from "./workspace-sidebar.module.css"

export function AppSidebar({
	session,
	allowedRoutes,
	workspaceSwitcher,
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
	if (
		"isAdmin" in session.user &&
		session.user.isAdmin === true &&
		canAccessRouteForUser(userRole, TAXPAYER_EXPORT_ROUTE, allowedRoutes)
	) {
		setupItems.push({
			title: "Taxpayer Data Export",
			url: TAXPAYER_EXPORT_ROUTE,
			description: "Download records for the active company.",
			icon: Settings01Icon,
		})
	}
	if ("canReviewOnboarding" in session.user && session.user.canReviewOnboarding === true)
		setupItems.push({
			title: "Onboarding Applications",
			url: ONBOARDING_APPLICATIONS_ROUTE,
			description: "Review submitted applications and approve workspace access.",
			icon: Settings01Icon,
		})
	if ("isPlatformAdmin" in session.user && session.user.isPlatformAdmin === true)
		setupItems.push(
			{
				title: "Release Log",
				url: RELEASE_LOG_ROUTE,
				description: "Record and review platform deployments.",
				icon: Settings01Icon,
			},
			{
				title: "Incident Reports",
				url: INCIDENT_REPORTS_ROUTE,
				description: "Record, resolve and export incidents for this workspace.",
				icon: Settings01Icon,
			},
			{
				title: "Operations Report",
				url: OPERATIONS_REPORT_ROUTE,
				description: "Review measured service activity and operational evidence.",
				icon: Settings01Icon,
			}
		)
	if (setupItems.length)
		visibleItems.push({ title: "Setup", icon: Settings01Icon, items: setupItems })

	return (
		<Sidebar collapsible="icon" variant="floating" className={styles.sidebar}>
			<SidebarHeader className={styles.header}>
				<SidebarMenu className={styles.brandRow}>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className={styles.brandLink}
							render={<Link href="/accounting/sales-invoice" />}
							aria-label={BRAND_IDENTITY}
							data-invoice-loader-target=""
						>
							<QAccountingBrand collapseWithSidebar priority />
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
				{workspaceSwitcher ? <div className={styles.switchers}>{workspaceSwitcher}</div> : null}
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
