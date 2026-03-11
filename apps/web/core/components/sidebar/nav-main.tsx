"use client"

import Link from "next/link"
import type { Route } from "next"
import { usePathname } from "next/navigation"
import {
	Award,
	Bell,
	BookOpen,
	Building,
	ClipboardCheck,
	ClipboardList,
	Inbox,
	LayoutDashboard,
	Settings,
	Task01Icon,
	User,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import {
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@/core/components/ui/sidebar"

export interface NavMainItem {
	title: string
	url: string
	icon: IconSvgElement
	isNew?: boolean
}

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()

	return (
		<SidebarGroup className="group-data-[collapsible=icon]:hidden px-3">
			{label && (
				<SidebarGroupLabel className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground/65">
					{label}
				</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className="gap-1.5">
					{items.map(item => {
						const isActive = pathname === item.url
						return (
							<SidebarMenuItem key={item.title}>
								<Link href={item.url as Route}>
									<SidebarMenuButton
										isActive={isActive}
										tooltip={item.title}
										className="group/item relative h-10 w-full rounded-xl border border-transparent px-3 transition-all duration-200 hover:border-primary/10 hover:bg-accent/45 data-[active=true]:border-primary/20 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-sm"
									>
										<HugeiconsIcon
											icon={item.icon}
											strokeWidth={isActive ? 2.5 : 2}
											className="shrink-0 transition-all duration-200 group-hover/item:scale-110"
										/>
										<span className="font-medium">{item.title}</span>
											{item.isNew && (
												<Badge className="ml-auto h-5 bg-orange-500/90 px-1.5 py-0 text-[10px] text-white">
													beta
												</Badge>
											)}
										</SidebarMenuButton>
								</Link>
							</SidebarMenuItem>
						)
					})}
				</SidebarMenu>
			</SidebarGroupContent>
		</SidebarGroup>
	)
}

export const endUserNavItems: NavMainItem[] = [
	{ title: "Purchase Request", url: "/reports/pr", icon: ClipboardList, isNew: true },
	{ title: "Request Item", url: "/enduser/request-item", icon: Inbox },
]

export const supplyNavItems: NavMainItem[] = [
	{ title: "Inventory Item", url: "/supply/inventory-item", icon: BookOpen },
	{ title: "Batch & Expiry", url: "/supply/batch-expiry-monitoring", icon: Bell, isNew: true },
	{ title: "Picking Criteria", url: "/supply/picking-criteria", icon: Settings, isNew: true },
	{ title: "Barcode Ops", url: "/inventory/barcode-operations", icon: ClipboardList, isNew: true },
]

export const inspectionNavItems: NavMainItem[] = [
	{ title: "IAR", url: "/reports/iar", icon: ClipboardCheck, isNew: true },
	{ title: "RPCI", url: "/reports/rpci", icon: ClipboardList },
	{ title: "RPCPPE", url: "/reports/rpcppe", icon: ClipboardList },
	{ title: "IIRUP", url: "/reports/iirup", icon: Award, isNew: true },
	{ title: "IIRUSP", url: "/reports/iirusp", icon: Award, isNew: true },
	{ title: "RPCSP", url: "/reports/rpcsp", icon: ClipboardList, isNew: true },
]

export const assetNavItems: NavMainItem[] = [
	{ title: "Asset & Property", url: "/asset/asset-property", icon: Building },
	{ title: "Depreciation Tracking", url: "/asset/depreciation-tracking", icon: Bell },
]

export const reportNavItems: NavMainItem[] = [
	{ title: "PR", url: "/reports/pr", icon: ClipboardList, isNew: true },
	{ title: "RIS", url: "/reports/ris", icon: ClipboardList, isNew: true },
	{ title: "Stock Card", url: "/reports/stock-card", icon: ClipboardList, isNew: true },
	{ title: "Property Card", url: "/reports/property-card", icon: ClipboardList, isNew: true },
	{ title: "IAR", url: "/reports/iar", icon: ClipboardList, isNew: true },
	{ title: "RSMI", url: "/reports/rsmi", icon: ClipboardList, isNew: true },
	{ title: "WMR", url: "/reports/wmr", icon: ClipboardList, isNew: true },
	{ title: "PTR", url: "/reports/ptr", icon: ClipboardList, isNew: true },
	{ title: "IIRUP", url: "/reports/iirup", icon: ClipboardList, isNew: true },
	{ title: "PPELC", url: "/reports/ppelc", icon: ClipboardList, isNew: true },
	{ title: "SPC", url: "/reports/spc", icon: ClipboardList, isNew: true },
	{ title: "SPLC", url: "/reports/splc", icon: ClipboardList, isNew: true },
	{ title: "RegSPI", url: "/reports/regspi", icon: ClipboardList, isNew: true },
	{ title: "ITR", url: "/reports/itr", icon: ClipboardList, isNew: true },
	{ title: "RRSP", url: "/reports/rrsp", icon: ClipboardList, isNew: true },
	{ title: "RSPI", url: "/reports/rspi", icon: ClipboardList, isNew: true },
	{ title: "RPCSP", url: "/reports/rpcsp", icon: ClipboardList, isNew: true },
	{ title: "RLSDDSP", url: "/reports/rlsddsp", icon: ClipboardList, isNew: true },
	{ title: "IIRUSP", url: "/reports/iirusp", icon: ClipboardList, isNew: true },
	{ title: "PAR", url: "/reports/par", icon: ClipboardList },
	{ title: "ICS", url: "/reports/ics", icon: ClipboardList },
	{ title: "RPCI", url: "/reports/rpci", icon: ClipboardList },
	{ title: "RPCPPE", url: "/reports/rpcppe", icon: ClipboardList },
	{ title: "RLSDDP", url: "/reports/rlsddp", icon: ClipboardList },
	{ title: "Compile Reports", url: "/reports/compile-reports", icon: BookOpen },
]

export const sharedNavItems: NavMainItem[] = [
	{ title: "Suppliers Directory", url: "/shared/suppliers-directory", icon: User },
]

export const superadminNavItems: NavMainItem[] = [
	{ title: "User Management", url: "/superadmin/user-management", icon: User },
	{ title: "Department", url: "/superadmin/department", icon: Building },
	{ title: "Product Type", url: "/superadmin/product-type", icon: BookOpen },
	{ title: "Property Type", url: "/superadmin/property-type", icon: ClipboardList },
	{ title: "Procurement Process", url: "/superadmin/procurement-process", icon: Settings },
	{ title: "Audit Trails", url: "/superadmin/audit-trails", icon: Award },
	{ title: "Manage Task", url: "/superadmin/manage-task", icon: Task01Icon },
	{ title: "Manage Asset", url: "/superadmin/manage-asset", icon: ClipboardCheck },
]

export const mainNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
]
