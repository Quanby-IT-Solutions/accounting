"use client"

import Image from "next/image"
import Link from "next/link"
import { LayoutDashboard } from "@hugeicons/core-free-icons"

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
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { getAccountingModulesByCategory } from "@/features/accounting-fmis/accounting-modules"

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

function getQuanbySections(role: AppRole): NavSection[] {
	const sections: NavSection[] = []

	if (canAccessRouteUrl(role, dashboardItem.url)) {
		sections.push({ label: "Overview", items: [dashboardItem] })
	}

	for (const [category, modules] of getAccountingModulesByCategory()) {
		const items = modules
			.filter(module => canAccessAnyCapability(role, [module.accessCapability]))
			.map<NavMainItem>(module => ({
				title: module.shortTitle,
				url: `/accounting/${module.slug}`,
				icon: LayoutDashboard,
				badge: module.prefix,
			}))
			.filter(item => canAccessRouteUrl(role, item.url))

		if (items.length > 0) {
			sections.push({ label: category, items })
		}
	}

	return sections
}

export function AppSidebar({ session }: { session: AuthSession }) {
	const userRole = extractAppRoleOrDefault(session?.user)
	const sections = getQuanbySections(userRole)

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
									src="/quanby.png"
									alt="Quanby"
									width={42}
									height={42}
									className="rounded-md object-contain"
								/>
							</div>
							<div className="grid flex-1 text-left leading-tight">
								<span className="truncate text-lg font-semibold">Quanby</span>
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
