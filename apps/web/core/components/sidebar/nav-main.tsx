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
	Home,
	Inbox,
	LayoutDashboard,
	MessageSquare,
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
		<SidebarGroup className="group-data-[collapsible=icon]:hidden">
			{label && (
				<SidebarGroupLabel className="text-xs font-semibold uppercase tracking-wider text-muted-foreground/70 px-2 mb-2">
					{label}
				</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className="gap-1">
					{items.map(item => {
						const isActive = pathname === item.url
						return (
							<SidebarMenuItem key={item.title}>
								<Link href={item.url as Route}>
									<SidebarMenuButton
										isActive={isActive}
										tooltip={item.title}
										className="group/item relative h-10 px-3 transition-all duration-200 hover:bg-accent/50 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground data-[active=true]:shadow-sm w-full"
									>
										<HugeiconsIcon
											icon={item.icon}
											strokeWidth={isActive ? 2.5 : 2}
											className="shrink-0 transition-all duration-200 group-hover/item:scale-110"
										/>
										<span className="font-medium">{item.title}</span>
										{item.isNew && (
											<Badge className="ml-auto bg-orange-500/90 text-white text-[10px] px-1.5 py-0 h-5">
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
	{ title: "PPMP", url: "/enduser/ppmp", icon: ClipboardList },
	{ title: "Purchase Order", url: "/enduser/purchase-order", icon: ClipboardCheck },
	{ title: "Delivery Tracking", url: "/enduser/delivery-tracking", icon: Bell },
	{ title: "Request Item", url: "/enduser/request-item", icon: Inbox },
	//{ title: "CA Certificates", url: "/enduser/ca-certificates", icon: Award },
	//{ title: "Obligation Requests", url: "/enduser/obligation-requests", icon: BookOpen },
	{ title: "Inventory Items", url: "/enduser/inventory-items", icon: Building },
]

export const supplyNavItems: NavMainItem[] = [
	{ title: "Purchase Order", url: "/supply/purchase-order", icon: ClipboardCheck },
	{ title: "Delivery Receipts", url: "/supply/delivery-receipts", icon: ClipboardList },
	{ title: "Supply Stocking", url: "/supply/supply-stocking", icon: Building },
	{ title: "Special Receiving", url: "/supply/special-receiving", icon: Award },
	{ title: "Request Item", url: "/supply/request-item", icon: Inbox },
	{ title: "Delivery Tracking", url: "/supply/delivery-tracking", icon: Bell },
	{ title: "Inventory Item", url: "/supply/inventory-item", icon: BookOpen },
	{ title: "Manage Warehouse", url: "/supply/manage-warehouse", icon: Settings },
]

export const inspectionNavItems: NavMainItem[] = [
	{ title: "Purchase Order", url: "/inspection/purchase-order", icon: ClipboardCheck },
	{ title: "Receipt Approval", url: "/inspection/receipt-approval", icon: Award },
]

export const assetNavItems: NavMainItem[] = [
	{ title: "Asset & Property", url: "/asset/asset-property", icon: Building },
	{ title: "Asset Lifecycle", url: "/asset/asset-lifecycle", icon: LayoutDashboard },
	{ title: "Asset Acquisition", url: "/asset/asset-acquisition", icon: Inbox },
	{ title: "Asset Classification", url: "/asset/asset-classification", icon: ClipboardList },
	{ title: "Depreciation Tracking", url: "/asset/depreciation-tracking", icon: Bell },
	{ title: "Asset Issuance", url: "/asset/asset-issuance", icon: BookOpen },
	{ title: "Asset Transfer", url: "/asset/asset-transfer", icon: MessageSquare },
	{ title: "Asset Return", url: "/asset/asset-return", icon: Home },
	{ title: "Asset Pullout", url: "/asset/asset-pullout", icon: ClipboardCheck },
	{ title: "Asset Disposal", url: "/asset/asset-disposal", icon: Settings },
	{ title: "Asset Audit Trail", url: "/asset/asset-audit-trail", icon: Award },
]

export const reportNavItems: NavMainItem[] = [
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
