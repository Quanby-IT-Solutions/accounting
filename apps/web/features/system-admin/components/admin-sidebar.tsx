"use client"

import type { Route } from "next"
import Link from "next/link"
import {
	Building03Icon,
	ClipboardIcon,
	DashboardSquare01Icon,
	Invoice01Icon,
	LogoutIcon,
	Moon02Icon,
	Settings01Icon,
	Store01Icon,
	Sun03Icon,
	TaskDone01Icon,
	UnfoldMoreIcon,
	UserGroupIcon,
	UserMultiple02Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useTheme } from "next-themes"

import { BRANCH_REQUESTS_ROUTE, ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"
import { BRAND_IDENTITY } from "@repo/contracts/product-identity"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { NavMain, type NavMainItem } from "@/core/components/sidebar/nav-main"
import styles from "@/core/components/sidebar/workspace-sidebar.module.css"
import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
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
import { cn, getInitials } from "@/core/lib/utils"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

const reviewItems: NavMainItem[] = [
	{
		title: "Applications",
		url: ONBOARDING_APPLICATIONS_ROUTE,
		exact: true,
		icon: TaskDone01Icon,
	},
	{ title: "Branch requests", url: BRANCH_REQUESTS_ROUTE, icon: Store01Icon },
]

export const SYSTEM_DATA_NAVIGATION: NavMainItem[] = [
	{ title: "Companies", url: "/system-admin/companies", icon: Building03Icon },
	{ title: "Invoices", url: "/system-admin/invoices", icon: Invoice01Icon },
	{ title: "Customers", url: "/system-admin/customers", icon: UserMultiple02Icon },
	{ title: "Users", url: "/system-admin/users", icon: UserGroupIcon },
	{ title: "Audit trail", url: "/system-admin/audit-trail", icon: ClipboardIcon },
]

export interface AdminAccount {
	name: string
	email: string
	image?: string | null
}

export function AdminSidebar({
	account,
	canViewSystemData,
	showPlatformTools,
}: {
	account: AdminAccount
	canViewSystemData: boolean
	showPlatformTools: boolean
}) {
	const home = canViewSystemData ? "/system-admin" : ONBOARDING_APPLICATIONS_ROUTE
	const items: NavMainItem[] = canViewSystemData
		? [
				{ title: "Overview", url: "/system-admin", exact: true, icon: DashboardSquare01Icon },
				...reviewItems,
				...SYSTEM_DATA_NAVIGATION,
			]
		: [...reviewItems]
	if (showPlatformTools)
		items.push({
			title: "Platform tools",
			url: "/accounting/client-workspaces",
			icon: Settings01Icon,
		})

	return (
		<Sidebar
			collapsible="icon"
			variant="floating"
			className={cn(
				styles.sidebar,
				"max-xl:[&_[data-sidebar=menu-button]]:min-h-11 max-xl:[&_[data-slot=sheet-close]]:size-11"
			)}
		>
			<SidebarHeader className={cn(styles.header, "max-xl:pr-14!")}>
				<SidebarMenu className={styles.brandRow}>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className={styles.brandLink}
							render={<Link href={home as Route} />}
							aria-label={BRAND_IDENTITY}
							data-invoice-loader-target=""
						>
							<QAccountingBrand collapseWithSidebar priority />
						</SidebarMenuButton>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>
			<SidebarContent className={styles.content}>
				<NavMain items={items} label="Administration" />
			</SidebarContent>
			<SidebarFooter className={styles.footer}>
				<AdminAccountMenu account={account} />
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	)
}

function AdminAccountMenu({ account }: { account: AdminAccount }) {
	const { isMobile } = useSidebar()
	const { resolvedTheme, setTheme } = useTheme()
	const signOut = useSignOutMutation()
	const dark = resolvedTheme === "dark"

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<SidebarMenuButton
								size="lg"
								className={styles.userButton}
								aria-label={`Account menu for ${account.name}`}
							/>
						}
					>
						<Avatar className="size-8 shrink-0">
							<AvatarImage src={account.image ?? undefined} alt="" />
							<AvatarFallback className="text-sidebar-foreground bg-(--sidebar-accent) text-xs font-semibold">
								{getInitials(account.name) || "A"}
							</AvatarFallback>
						</Avatar>
						<div className={styles.userCopy}>
							<span className={styles.userName}>{account.name}</span>
							<span className={styles.userEmail}>{account.email}</span>
						</div>
						<HugeiconsIcon
							icon={UnfoldMoreIcon}
							aria-hidden="true"
							className="text-muted-foreground ml-auto size-3.5"
							strokeWidth={1.8}
						/>
					</DropdownMenuTrigger>
					<DropdownMenuContent
						className={styles.accountMenu}
						side={isMobile ? "bottom" : "right"}
						align="end"
						sideOffset={4}
					>
						<DropdownMenuItem onClick={() => setTheme(dark ? "light" : "dark")}>
							<HugeiconsIcon icon={dark ? Sun03Icon : Moon02Icon} strokeWidth={2} />
							{dark ? "Switch to light mode" : "Switch to dark mode"}
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={() => signOut.mutate()} disabled={signOut.isPending}>
							<HugeiconsIcon icon={LogoutIcon} strokeWidth={2} />
							{signOut.isPending ? "Signing out…" : "Sign out"}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
		</SidebarMenu>
	)
}
