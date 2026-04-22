"use client"

import type { Route } from "next"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
	Award,
	Bell,
	BookOpen,
	Building,
	ClipboardCheck,
	ClipboardList,
	LayoutDashboard,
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
	useSidebar,
} from "@/core/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

export interface NavMainItem {
	title: string
	url: string
	icon: IconSvgElement
	badge?: string
}

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()
	const { isMobile, state } = useSidebar()
	const isCollapsed = state === "collapsed" && !isMobile

	return (
		<SidebarGroup className="px-3">
			{label && !isCollapsed && (
				<SidebarGroupLabel className="text-muted-foreground/65 mb-2 px-2 text-xs font-semibold uppercase tracking-wider">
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
										tooltip={{ children: `Click to Go to ${item.title}` }}
										className="group/item hover:border-primary/10 hover:bg-accent/45 data-[active=true]:border-primary/20 data-[active=true]:bg-primary relative h-10 w-full rounded-xl border border-transparent px-3 transition-all duration-200 data-[active=true]:text-white data-[active=true]:shadow-sm dark:data-[active=true]:text-white"
									>
										<HugeiconsIcon
											icon={item.icon}
											strokeWidth={isActive ? 2.5 : 2}
											className="shrink-0 transition-all duration-200 group-hover/item:scale-110"
										/>
										{!isCollapsed && (
											<Tooltip>
												<TooltipTrigger
													render={
														<span className="min-w-0 flex-1 truncate text-[13px] font-medium leading-5" />
													}
												>
													{item.title}
												</TooltipTrigger>
												<TooltipContent>Click to Go to {item.title}</TooltipContent>
											</Tooltip>
										)}
										{!isCollapsed && item.badge && (
											<Badge className="border-primary/70 bg-primary ml-auto h-5 px-1.5 py-0 text-[10px] text-white">
												{item.badge}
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
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
	{ title: "Budget Planning", url: "/enduser/ppmp", icon: ClipboardList, badge: "BP" },
	{ title: "Annual Budget", url: "/enduser/app", icon: ClipboardList, badge: "AB" },
	{ title: "Purchase Request", url: "/reports/pr", icon: ClipboardList, badge: "PR" },
	{ title: "Requisition and Issue Slip", url: "/reports/ris", icon: ClipboardList, badge: "RIS" },
	{ title: "My Issued Items", url: "/enduser/my-items", icon: BookOpen },
	{ title: "Delivery Tracking", url: "/enduser/delivery-tracking", icon: Bell },
]

export const supplyNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
	{ title: "Budget Planning", url: "/enduser/ppmp", icon: ClipboardList, badge: "BP" },
	{ title: "Annual Budget", url: "/enduser/app", icon: ClipboardList, badge: "AB" },
	{ title: "Inventory Item", url: "/supply/inventory-item", icon: BookOpen },
	{ title: "Batch and Expiry Monitoring", url: "/supply/batch-expiry-monitoring", icon: Bell },
	{ title: "Inventory Depreciation", url: "/supply/depreciation", icon: ClipboardList },
	{ title: "Barcode Operations", url: "/inventory/barcode-operations", icon: ClipboardList },
	{ title: "Issued Items Tracker", url: "/supply/issued-items", icon: ClipboardList },
	{ title: "Return Delivery Tracking", url: "/supply/delivery-tracking", icon: Bell },
	{ title: "Audit Trails", url: "/supply/audit-trails", icon: Award },
]

export const inspectionNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
	{ title: "Issued Items Tracker", url: "/supply/issued-items", icon: ClipboardList },
	{
		title: "Inspection and Acceptance Report",
		url: "/reports/iar",
		icon: ClipboardCheck,
		badge: "IAR",
	},
	{
		title: "Report on the Physical Count of Inventories",
		url: "/reports/rpci",
		icon: ClipboardList,
		badge: "RPCI",
	},
	{
		title: "Report on the Physical Count of PPE",
		url: "/reports/rpcppe",
		icon: ClipboardList,
		badge: "RPCPPE",
	},
	{
		title: "Inventory and Inspection Report of Unserviceable Property",
		url: "/reports/iirup",
		icon: Award,
		badge: "IIRUP",
	},
	{
		title: "Inventory and Inspection Report of Unserviceable Semi-Expendable Property",
		url: "/reports/iirusp",
		icon: Award,
		badge: "IIRUSP",
	},
	{
		title: "Report on the Physical Count of Semi-Expendable Property",
		url: "/reports/rpcsp",
		icon: ClipboardList,
		badge: "RPCSP",
	},
]

export const accountingNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
	{ title: "Accounting FMIS", url: "/accounting", icon: BookOpen, badge: "FMIS" },
	{ title: "General Ledger", url: "/accounting/general-ledger", icon: ClipboardList, badge: "GL" },
	{
		title: "Accounts Payable",
		url: "/accounting/accounts-payable",
		icon: ClipboardList,
		badge: "AP",
	},
	{
		title: "Accounts Receivable",
		url: "/accounting/accounts-receivable",
		icon: ClipboardList,
		badge: "AR",
	},
	{ title: "Finance & Treasury", url: "/accounting/treasury", icon: ClipboardList, badge: "FIN" },
	{
		title: "Budgeting & Forecasting",
		url: "/accounting/budgeting-and-forecasting",
		icon: ClipboardList,
		badge: "BUD",
	},
	{ title: "Tax Management", url: "/accounting/tax-management", icon: ClipboardList, badge: "TAX" },
	{ title: "Reconciliation", url: "/accounting/reconciliation", icon: ClipboardList, badge: "REC" },
	{
		title: "Billing & Collections",
		url: "/accounting/billing-collections",
		icon: ClipboardList,
		badge: "BC",
	},
	{
		title: "Financial Reporting",
		url: "/accounting/financial-reporting-other-reports-generation",
		icon: BookOpen,
		badge: "FR",
	},
	{ title: "Inventory Depreciation", url: "/supply/depreciation", icon: ClipboardList },
	{ title: "Compile Reports", url: "/reports/compile-reports", icon: BookOpen },
	{
		title: "Inspection and Acceptance Report",
		url: "/reports/iar",
		icon: ClipboardCheck,
		badge: "IAR",
	},
	{ title: "Waste Material Report", url: "/reports/wmr", icon: ClipboardList, badge: "WMR" },
]

export const assetNavItems: NavMainItem[] = [
	{ title: "Asset & Property", url: "/asset/asset-property", icon: Building },
	{ title: "Depreciation Tracking", url: "/asset/depreciation-tracking", icon: Bell },
]

export const reportNavItems: NavMainItem[] = [
	{ title: "Purchase Request", url: "/reports/pr", icon: ClipboardList, badge: "PR" },
	{ title: "Requisition and Issue Slip", url: "/reports/ris", icon: ClipboardList, badge: "RIS" },
	{ title: "Stock Card", url: "/reports/stock-card", icon: ClipboardList, badge: "SC" },
	{ title: "Property Card", url: "/reports/property-card", icon: ClipboardList, badge: "PC" },
	{
		title: "Inspection and Acceptance Report",
		url: "/reports/iar",
		icon: ClipboardList,
		badge: "IAR",
	},
	{
		title: "Report of Supplies and Materials Issued",
		url: "/reports/rsmi",
		icon: ClipboardList,
		badge: "RSMI",
	},
	{ title: "Waste Material Report", url: "/reports/wmr", icon: ClipboardList, badge: "WMR" },
	{ title: "Property Transfer Report", url: "/reports/ptr", icon: ClipboardList, badge: "PTR" },
	{
		title: "Inventory and Inspection Report of Unserviceable Property",
		url: "/reports/iirup",
		icon: ClipboardList,
		badge: "IIRUP",
	},
	{
		title: "Property, Plant and Equipment Ledger Card",
		url: "/reports/ppelc",
		icon: ClipboardList,
		badge: "PPELC",
	},
	{
		title: "Semi-Expendable Property Card",
		url: "/reports/spc",
		icon: ClipboardList,
		badge: "SPC",
	},
	{
		title: "Semi-Expendable Property Ledger Card",
		url: "/reports/splc",
		icon: ClipboardList,
		badge: "SPLC",
	},
	{
		title: "Registry of Semi-Expendable Property Issued",
		url: "/reports/regspi",
		icon: ClipboardList,
		badge: "RegSPI",
	},
	{ title: "Inventory Transfer Report", url: "/reports/itr", icon: ClipboardList, badge: "ITR" },
	{
		title: "Receipt of Returned Semi-Expendable Property",
		url: "/reports/rrsp",
		icon: ClipboardList,
		badge: "RRSP",
	},
	{
		title: "Report of Semi-Expendable Property Issued",
		url: "/reports/rspi",
		icon: ClipboardList,
		badge: "RSPI",
	},
	{
		title: "Report on the Physical Count of Semi-Expendable Property",
		url: "/reports/rpcsp",
		icon: ClipboardList,
		badge: "RPCSP",
	},
	{
		title: "Report of Lost, Stolen, Damaged or Destroyed Semi-Expendable Property",
		url: "/reports/rlsddsp",
		icon: ClipboardList,
		badge: "RLSDDSP",
	},
	{
		title: "Inventory and Inspection Report of Unserviceable Semi-Expendable Property",
		url: "/reports/iirusp",
		icon: ClipboardList,
		badge: "IIRUSP",
	},
	{
		title: "Property Acknowledgement Receipt",
		url: "/reports/par",
		icon: ClipboardList,
		badge: "PAR",
	},
	{ title: "Inventory Custodian Slip", url: "/reports/ics", icon: ClipboardList, badge: "ICS" },
	{
		title: "Report on the Physical Count of Inventories",
		url: "/reports/rpci",
		icon: ClipboardList,
		badge: "RPCI",
	},
	{
		title: "Report on the Physical Count of Property, Plant and Equipment",
		url: "/reports/rpcppe",
		icon: ClipboardList,
		badge: "RPCPPE",
	},
	{
		title: "Report of Lost, Stolen, Damaged or Destroyed Property",
		url: "/reports/rlsddp",
		icon: ClipboardList,
		badge: "RLSDDP",
	},
	{ title: "Compile Reports", url: "/reports/compile-reports", icon: BookOpen },
]

export const sharedNavItems: NavMainItem[] = [
	{ title: "For Approvals", url: "/shared/for-approvals", icon: ClipboardCheck, badge: "APR" },
	{ title: "Suppliers Directory", url: "/shared/suppliers-directory", icon: User },
]

export const superadminNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/superadmin/dashboard", icon: LayoutDashboard },
	{ title: "Approval Sequence", url: "/superadmin/approval-sequence", icon: ClipboardCheck },
	{ title: "User Management", url: "/superadmin/user-management", icon: User },
	{ title: "Department", url: "/superadmin/department", icon: Building },
	{ title: "Accounts Maintenance", url: "/superadmin/accounts-maintenance", icon: ClipboardList },
	{ title: "Audit Trails", url: "/superadmin/audit-trails", icon: Award },
]

export const lguNavItems: NavMainItem[] = [
	{ title: "Permits & Clearances", url: "/lgu/permits", icon: ClipboardCheck, badge: "LGU" },
	{ title: "Financial Management", url: "/lgu/fms", icon: BookOpen, badge: "FMS" },
	{
		title: "Budget Proposals",
		url: "/lgu/fms/budget-proposals",
		icon: ClipboardList,
		badge: "FMS",
	},
	{
		title: "Budget Allocations",
		url: "/lgu/fms/budget-allocations",
		icon: ClipboardList,
		badge: "FMS",
	},
	{ title: "Fund Releases", url: "/lgu/fms/fund-releases", icon: ClipboardList, badge: "FMS" },
	{
		title: "Revenue Collections",
		url: "/lgu/fms/revenue-collections",
		icon: ClipboardList,
		badge: "FMS",
	},
	{
		title: "Expenditure Reports",
		url: "/lgu/fms/expenditure-reports",
		icon: ClipboardList,
		badge: "FMS",
	},
	{ title: "Audit Reports", url: "/lgu/fms/audit-reports", icon: ClipboardList, badge: "FMS" },
]

export const mainNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
]
