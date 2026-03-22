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
	mainNavItems,
	NavMain,
	reportNavItems,
	sharedNavItems,
	supplyNavItems,
	superadminNavItems,
	type NavMainItem,
} from "./nav-main"
import { NavSecondary, secondaryNavItems } from "./nav-secondary"
import { NavUser } from "./nav-user"

type NavSection = {
	label: string
	items: NavMainItem[]
}

function getNavSections(role?: string): NavSection[] {
	if (role === "enduser") {
		return [
			{ label: "End User", items: endUserNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
	}

	if (role === "supply") {
		return [
			{ label: "Supply", items: supplyNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
	}

	if (role === "inspection") {
		return [
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
	}

	if (role === "accounting") {
		return [
			{ label: "Accounting", items: accountingNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
	}

	if (role === "superadmin") {
		return [
			{ label: "Administration", items: superadminNavItems },
			{ label: "End User", items: endUserNavItems },
			{ label: "Supply", items: supplyNavItems },
			{ label: "Inspection", items: inspectionNavItems },
			{ label: "Accounting", items: accountingNavItems },
			{ label: "Asset", items: assetNavItems },
			{ label: "Reports", items: reportNavItems },
			{ label: "Shared", items: sharedNavItems },
		]
	}

	return [{ label: "Main", items: mainNavItems }]
}

export function AppSidebar({ session }: { session: AuthSession }) {
	const userRole = (session?.user as any)?.role as string | undefined
	const sections = getNavSections(userRole)

	return (
		<Sidebar collapsible="icon" variant="inset" className="border-r border-sidebar-border/70">
			<SidebarHeader className="p-3">
				<SidebarMenu>
					<SidebarMenuItem>
						<SidebarMenuButton
							size="xl"
							className="h-14 rounded-xl border border-sidebar-border/70 bg-sidebar/85 px-3 shadow-sm hover:bg-sidebar-accent"
							render={<Link href="/dashboard" />}
						>
							<div className="flex aspect-square items-center justify-center  p-2">
								<Image src="/pcic.png" alt="PCIC" width={40} height={40} className="rounded-md" />
							</div>
							<div className="grid flex-1 text-left text-lg leading-tight">
								<span className="truncate font-semibold">PCIC</span>
								<span className="truncate text-xs font-extralight">Inventory Management</span>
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
