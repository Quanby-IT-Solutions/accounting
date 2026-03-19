"use client"

import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import {
	BadgeCheck,
	LogoutIcon,
	Settings01Icon,
	UnfoldMoreIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AuthSession } from "@repo/auth"

import { useSignOutMutation } from "@/features/auth/api/session.hooks"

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
import { getInitials } from "@/core/lib/utils"

export function NavUser({ session }: { session: AuthSession }) {
	const { isMobile } = useSidebar()
	const router = useRouter()
	const { theme, resolvedTheme, setTheme } = useTheme()
	const signOutMutation = useSignOutMutation()
	const avatarUrl = session.user?.image || undefined
	const displayName = session.user?.name ?? ""
	const isDarkMode = theme === "system" ? resolvedTheme === "dark" : theme === "dark"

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
									className="rounded-xl border border-sidebar-border/70 bg-sidebar/85 data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
								/>
							}
						>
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
						<HugeiconsIcon icon={UnfoldMoreIcon} className="ml-auto size-4" strokeWidth={2} />
					</DropdownMenuTrigger>

							<DropdownMenuContent
								className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-xl border-border/70 shadow-[0_20px_40px_-30px_rgba(20,26,78,0.4)]"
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
								<DropdownMenuItem onClick={() => router.push("/settings")}>
									<HugeiconsIcon icon={Settings01Icon} strokeWidth={2} />
									Settings
								</DropdownMenuItem>
							</DropdownMenuGroup>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuItem onClick={() => setTheme(isDarkMode ? "light" : "dark")}>
									<HugeiconsIcon icon={Settings01Icon} strokeWidth={2} />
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
