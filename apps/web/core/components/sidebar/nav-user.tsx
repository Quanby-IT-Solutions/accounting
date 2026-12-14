"use client"

import { useRouter } from "next/navigation"
import {
	BadgeCheck,
	HelpCircleIcon,
	LogoutIcon,
	Moon02Icon,
	Settings01Icon,
	Sun03Icon,
	UnfoldMoreIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useTheme } from "next-themes"

import type { AuthSession } from "@repo/auth"
import { SERVICE_NOTICES_ROUTE, SUPPORT_TICKETS_ROUTE } from "@repo/contracts"

import { Avatar, AvatarFallback, AvatarImage } from "@/core/components/ui/avatar"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import {
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	useSidebar,
} from "@/core/components/ui/sidebar"
import { extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { getInitials } from "@/core/lib/utils"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"

import styles from "./workspace-sidebar.module.css"

export function NavUser({
	session,
	allowedRoutes,
}: {
	session: AuthSession
	allowedRoutes: readonly string[]
}) {
	const { isMobile } = useSidebar()
	const router = useRouter()
	const { theme, resolvedTheme, setTheme } = useTheme()
	const signOutMutation = useSignOutMutation()
	const avatarUrl = session.user?.image || undefined
	const displayName = session.user?.name ?? ""
	const accountSubtitle = session.user.isBusinessOwner ? "Business Owner" : session.user.email
	const isDarkMode = theme === "system" ? resolvedTheme === "dark" : theme === "dark"
	const canViewInvoiceSetup = canAccessRouteForUser(
		extractAppRoleOrDefault(session.user),
		"/accounting/invoice-setup",
		allowedRoutes
	)
	const canManageTeam = canAccessRouteForUser(
		extractAppRoleOrDefault(session.user),
		"/accounting/user-management",
		allowedRoutes
	)
	const canManageBranches = canAccessRouteForUser(
		extractAppRoleOrDefault(session.user),
		"/settings/branches",
		allowedRoutes
	)

	const handleLogout = async () => {
		signOutMutation.mutate()
	}

	return (
		<SidebarMenu>
			<SidebarMenuItem>
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<SidebarMenuButton
								size="lg"
								className={styles.userButton}
								aria-label={`Account menu for ${displayName || "your account"}`}
							/>
						}
					>
						<Avatar className="size-8 shrink-0">
							<AvatarImage src={avatarUrl} alt={displayName} />
							<AvatarFallback className="text-sidebar-foreground bg-(--sidebar-accent) text-xs font-semibold">
								{getInitials(session.user?.name ?? "") || "CN"}
							</AvatarFallback>
						</Avatar>
						<div className={styles.userCopy}>
							<span className={styles.userName}>{session.user?.name ?? ""}</span>
							<span className={styles.userEmail}>{accountSubtitle}</span>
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
						<DropdownMenuGroup>
							<DropdownMenuLabel className="p-0 font-normal">
								<div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
									<Avatar className="h-8 w-8 rounded-lg">
										<AvatarImage src={avatarUrl} alt={displayName} />
										<AvatarFallback className="rounded-lg">
											{getInitials(session.user?.name ?? "") || "CN"}
										</AvatarFallback>
									</Avatar>
									<div className="grid flex-1 text-left text-sm leading-tight">
										<span className="truncate font-medium">{session.user?.name ?? ""}</span>
										<span className="truncate text-xs">{session.user?.email ?? ""}</span>
									</div>
								</div>
							</DropdownMenuLabel>
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuGroup>
							<DropdownMenuItem onClick={() => router.push("/account")}>
								<HugeiconsIcon icon={BadgeCheck} strokeWidth={2} />
								Account
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => router.push(SUPPORT_TICKETS_ROUTE)}>
								<HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} />
								Support
							</DropdownMenuItem>
							<DropdownMenuItem onClick={() => router.push(SERVICE_NOTICES_ROUTE)}>
								<HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} />
								Service Notices
							</DropdownMenuItem>
							{canViewInvoiceSetup ? (
								<DropdownMenuItem onClick={() => router.push("/accounting/invoice-setup")}>
									<HugeiconsIcon icon={Settings01Icon} strokeWidth={2} />
									Invoice Setup
								</DropdownMenuItem>
							) : null}
							{canManageBranches ? (
								<DropdownMenuItem onClick={() => router.push("/settings/branches")}>
									Branches
								</DropdownMenuItem>
							) : null}
							{canManageTeam ? (
								<DropdownMenuItem onClick={() => router.push("/accounting/user-management")}>
									Team
								</DropdownMenuItem>
							) : null}
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuGroup>
							<DropdownMenuItem onClick={() => setTheme(isDarkMode ? "light" : "dark")}>
								<HugeiconsIcon icon={isDarkMode ? Sun03Icon : Moon02Icon} strokeWidth={2} />
								{isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
							</DropdownMenuItem>
						</DropdownMenuGroup>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={handleLogout} disabled={signOutMutation.isPending}>
							<HugeiconsIcon icon={LogoutIcon} strokeWidth={2} />
							{signOutMutation.isPending ? "Logging out..." : "Log out"}
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</SidebarMenuItem>
		</SidebarMenu>
	)
}
