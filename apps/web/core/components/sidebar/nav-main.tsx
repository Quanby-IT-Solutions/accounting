"use client"

import { useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import {
	ArrowDown01Icon,
	ArrowRight01Icon,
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

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
	useSidebar,
} from "@/core/components/ui/sidebar"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"

export interface NavMainItem {
	title: string
	url?: string
	icon: IconSvgElement
	badge?: string
	description?: string
	categorySlug?: string
	sectionTitle?: string
	items?: NavMainItem[]
}

const popupCategoryTitles = new Set(["Setup", "Optional", "Sales", "Books of Accounts", "Reports"])

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const { isMobile, state } = useSidebar()
	const isCollapsed = state === "collapsed" && !isMobile
	const activeCategory = searchParams.get("category")
	const [groupOpenState, setGroupOpenState] = useState<Record<string, boolean>>({})
	const [popupItem, setPopupItem] = useState<NavMainItem | null>(null)

	function toggleGroup(key: string, currentlyOpen: boolean) {
		setGroupOpenState(current => ({ ...current, [key]: !currentlyOpen }))
	}

	return (
		<SidebarGroup className="px-3">
			{label && !isCollapsed && (
				<SidebarGroupLabel className="text-muted-foreground/65 mb-2 px-2 text-xs font-semibold tracking-wider uppercase">
					{label}
				</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className="gap-0.5">
					{items.map(item => {
						const childActive =
							item.items?.some(child => child.url && pathname === child.url) ?? false
						const categoryActive =
							pathname === "/accounting" &&
							Boolean(item.categorySlug && activeCategory === item.categorySlug)
						const isActive =
							Boolean(item.url && pathname === item.url) || childActive || categoryActive
						const hasChildren = Boolean(item.items?.length)
						const groupKey = item.categorySlug ?? item.title
						const isOpen = hasChildren && !isCollapsed && (groupOpenState[groupKey] ?? isActive)
						const opensPopup = hasChildren && popupCategoryTitles.has(item.title)

						return (
							<SidebarMenuItem key={item.title}>
								<div className="relative">
									<SidebarMenuButton
										isActive={isActive}
										aria-label={
											opensPopup
												? `Open ${item.title} modules`
												: hasChildren
													? `Toggle ${item.title} modules`
													: `Open ${item.title}`
										}
										tooltip={
											item.url || opensPopup ? undefined : { children: `Open ${item.title}` }
										}
										render={!opensPopup && item.url ? <Link href={item.url as Route} /> : undefined}
										onClick={
											opensPopup
												? () => setPopupItem(item)
												: hasChildren
													? () => toggleGroup(groupKey, isOpen)
													: undefined
										}
										className={`group/item hover:bg-sidebar-accent data-[active=true]:bg-primary/10 data-[active=true]:text-primary relative h-9 w-full rounded-md px-3 transition-colors ${hasChildren ? "pr-10" : ""}`}
									>
										<HugeiconsIcon
											icon={item.icon}
											strokeWidth={isActive ? 2.5 : 2}
											className="size-4 shrink-0"
										/>
										{!isCollapsed && (
											<span className="min-w-0 flex-1 truncate text-[13px] leading-5 font-medium">
												{item.title}
											</span>
										)}
									</SidebarMenuButton>
									{hasChildren && !isCollapsed ? (
										<Tooltip>
											<TooltipTrigger
												render={
													<button
														type="button"
														aria-label={`${isOpen ? "Collapse" : "Expand"} ${item.title}`}
														aria-expanded={isOpen}
														onClick={() => toggleGroup(groupKey, isOpen)}
														className="text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring/50 absolute top-1/2 right-2 z-10 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg transition-colors focus-visible:ring-[3px] focus-visible:outline-none"
													/>
												}
											>
												<HugeiconsIcon
													icon={ArrowDown01Icon}
													className={`size-3.5 transition-transform ${isOpen ? "" : "-rotate-90"}`}
												/>
											</TooltipTrigger>
											<TooltipContent>
												{isOpen ? "Collapse" : "Expand"} {item.title}
											</TooltipContent>
										</Tooltip>
									) : null}
								</div>
								{isOpen && item.items ? (
									<SidebarMenuSub className="mt-1">
										{item.items.map((child, childIndex) => {
											const childIsActive = pathname === child.url
											return (
												<SidebarMenuSubItem key={child.title}>
													{child.sectionTitle &&
													child.sectionTitle !== item.items?.[childIndex - 1]?.sectionTitle ? (
														<div className="text-muted-foreground px-2 pt-3 pb-1 text-[10px] leading-relaxed font-semibold tracking-wide uppercase">
															{child.sectionTitle}
														</div>
													) : null}
													<SidebarMenuSubButton
														isActive={childIsActive}
														aria-disabled={!child.url}
														title={child.description}
														render={child.url ? <Link href={child.url as Route} /> : <span />}
														className="h-8"
													>
														<span className="min-w-0 flex-1 truncate">{child.title}</span>
													</SidebarMenuSubButton>
												</SidebarMenuSubItem>
											)
										})}
									</SidebarMenuSub>
								) : null}
							</SidebarMenuItem>
						)
					})}
				</SidebarMenu>
			</SidebarGroupContent>
			<Dialog open={Boolean(popupItem)} onOpenChange={open => !open && setPopupItem(null)}>
				<DialogContent className="max-h-[86vh] overflow-hidden p-0 sm:max-w-3xl">
					<DialogHeader className="border-b p-5 pr-12">
						<DialogTitle className="text-xl">{popupItem?.title ?? "Modules"}</DialogTitle>
						<DialogDescription>Choose a page to open.</DialogDescription>
					</DialogHeader>
					<div className="max-h-[calc(86vh-92px)] overflow-y-auto p-5">
						<div className="grid gap-x-6 sm:grid-cols-2">
							{popupItem?.items?.map(module => {
								if (!module.url) return null
								return (
									<Link
										key={module.title}
										href={module.url as Route}
										onClick={() => setPopupItem(null)}
										className="hover:bg-muted focus-visible:ring-ring/50 flex items-start gap-3 border-b px-2 py-4 transition-colors focus-visible:ring-[3px] focus-visible:outline-none"
									>
										<div className="min-w-0 flex-1">
											<div className="text-sm font-medium">{module.title}</div>
											{module.description && (
												<p className="text-muted-foreground mt-1 text-xs leading-relaxed">
													{module.description}
												</p>
											)}
										</div>
										<HugeiconsIcon
											icon={ArrowRight01Icon}
											className="text-muted-foreground mt-0.5 size-4 shrink-0"
										/>
									</Link>
								)
							})}
						</div>
						{popupItem?.items?.length ? null : (
							<p className="text-muted-foreground py-6 text-sm">
								No modules available for this category.
							</p>
						)}
						<div className="mt-4 flex justify-end">
							<Button variant="outline" onClick={() => setPopupItem(null)}>
								Close
							</Button>
						</div>
					</div>
				</DialogContent>
			</Dialog>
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

export const serviceNavItems: NavMainItem[] = [
	{ title: "Permits & Clearances", url: "/permits", icon: ClipboardCheck, badge: "PER" },
	{ title: "Financial Management", url: "/finance", icon: BookOpen, badge: "FIN" },
	{
		title: "Budget Proposals",
		url: "/finance/budget-proposals",
		icon: ClipboardList,
		badge: "FIN",
	},
	{
		title: "Budget Allocations",
		url: "/finance/budget-allocations",
		icon: ClipboardList,
		badge: "FIN",
	},
	{ title: "Fund Releases", url: "/finance/fund-releases", icon: ClipboardList, badge: "FIN" },
	{
		title: "Revenue Collections",
		url: "/finance/revenue-collections",
		icon: ClipboardList,
		badge: "FIN",
	},
	{
		title: "Expenditure Reports",
		url: "/finance/expenditure-reports",
		icon: ClipboardList,
		badge: "FIN",
	},
	{ title: "Audit Reports", url: "/finance/audit-reports", icon: ClipboardList, badge: "FIN" },
]

export const mainNavItems: NavMainItem[] = [
	{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
]
