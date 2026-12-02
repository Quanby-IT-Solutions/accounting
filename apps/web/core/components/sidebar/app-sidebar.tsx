"use client"

import { type ReactNode } from "react"
import Link from "next/link"
import {
	DashboardSquare01Icon,
	Invoice01Icon,
	PlusSignIcon,
	Settings02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
	useSidebar,
} from "@/core/components/ui/sidebar"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { pendingSetupRoutes } from "@/core/lib/setup-progress"
import { ClientWorkspaceSwitcher } from "@/features/client-workspaces/components/client-workspaces-provider"
import { useSetupProgress } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"

import { INVOICE_NAVIGATION } from "./invoice-navigation"
import { NavMain, type NavMainItem } from "./nav-main"
import { NavUser } from "./nav-user"
import styles from "./workspace-sidebar.module.css"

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
	const { isMobile, state, setOpenMobile } = useSidebar()
	const { state: setupState } = useSetupProgress()
	const pendingRoutes: readonly string[] = pendingSetupRoutes(setupState)
	const isCollapsed = state === "collapsed" && !isMobile
	const visibleItems: NavMainItem[] = INVOICE_NAVIGATION.filter(item =>
		canAccessRouteForUser(userRole, item.href, allowedRoutes)
	).map(item => ({
		title: item.title,
		url: item.href,
		description: item.description,
		icon:
			item.href === "/dashboard"
				? DashboardSquare01Icon
				: item.section === "invoice"
					? Invoice01Icon
					: Settings02Icon,
		needsSetup: pendingRoutes.includes(item.href),
	}))
	const invoiceItems = visibleItems.filter(item =>
		INVOICE_NAVIGATION.some(page => page.href === item.url && page.section === "invoice")
	)
	const setupItems = visibleItems.filter(item => !invoiceItems.includes(item))
	const canCreateInvoice = visibleItems.some(item => item.url === "/accounting/sales-invoice")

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
				{canCreateInvoice ? (
					<SidebarMenu className={styles.quickActionMenu}>
						<SidebarMenuItem>
							<SidebarMenuButton
								render={<Link href="/accounting/sales-invoice?create=1" />}
								onClick={() => {
									if (isMobile) setOpenMobile(false)
								}}
								aria-label="Create invoice"
								tooltip={isCollapsed ? { children: "Create invoice" } : undefined}
								className={styles.quickAction}
							>
								<HugeiconsIcon icon={PlusSignIcon} className="size-4 shrink-0" strokeWidth={2.3} />
								{!isCollapsed ? (
									<span className={styles.quickActionLabel}>Create invoice</span>
								) : null}
							</SidebarMenuButton>
						</SidebarMenuItem>
					</SidebarMenu>
				) : null}
			</SidebarHeader>
			<SidebarContent className={styles.content}>
				<NavMain items={invoiceItems} label="Electronic invoicing" />
				{setupItems.length ? (
					<NavMain
						label="Settings"
						items={[
							{
								title: "Invoice setup",
								icon: Settings02Icon,
								categorySlug: "invoice-setup",
								items: setupItems,
								needsSetup: setupItems.some(item => item.needsSetup),
							},
						]}
					/>
				) : null}
			</SidebarContent>
			<SidebarFooter className={styles.footer}>
				<NavUser session={session} allowedRoutes={allowedRoutes} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}
