"use client"

import { useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { ArrowDown01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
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
	needsSetup?: boolean
	description?: string
	categorySlug?: string
	sectionTitle?: string
	items?: NavMainItem[]
}

const popupCategoryTitles = new Set(["Setup", "Optional", "Sales", "Books of Accounts", "Reports"])

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const { isMobile, state, setOpenMobile } = useSidebar()
	const isCollapsed = state === "collapsed" && !isMobile
	const activeCategory = searchParams.get("category")
	const [groupOpenState, setGroupOpenState] = useState<Record<string, boolean>>({})
	const [popupItem, setPopupItem] = useState<NavMainItem | null>(null)

	function closeMobileNavigation() {
		if (isMobile) setOpenMobile(false)
	}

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
													: item.url
														? closeMobileNavigation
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
										{item.needsSetup ? (
											<span
												role="img"
												aria-label="Setup needed"
												title="Complete and save setup"
												className="size-2 shrink-0 rounded-full bg-amber-500"
											/>
										) : null}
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
														onClick={child.url ? closeMobileNavigation : undefined}
														render={child.url ? <Link href={child.url as Route} /> : <span />}
														className="h-8"
													>
														<span className="min-w-0 flex-1 truncate">{child.title}</span>
														{child.needsSetup ? (
															<span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900 dark:bg-amber-950 dark:text-amber-200">
																Needs setup
															</span>
														) : null}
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
				<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden p-0 sm:max-w-3xl">
					<DialogHeader className="shrink-0 border-b p-4 pr-12 sm:p-5 sm:pr-12">
						<DialogTitle className="text-xl">{popupItem?.title ?? "Modules"}</DialogTitle>
						<DialogDescription>Choose a page to open.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5">
						<div className="grid gap-x-6 sm:grid-cols-2">
							{popupItem?.items?.map(module => {
								if (!module.url) return null
								return (
									<Link
										key={module.title}
										href={module.url as Route}
										onClick={() => {
											setPopupItem(null)
											closeMobileNavigation()
										}}
										className="hover:bg-muted focus-visible:ring-ring/50 flex items-start gap-3 border-b px-2 py-4 transition-colors focus-visible:ring-[3px] focus-visible:outline-none"
									>
										<div className="min-w-0 flex-1">
											<div className="flex flex-wrap items-center gap-2 text-sm font-medium">
												{module.title}
												{module.needsSetup ? (
													<span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900 dark:bg-amber-950 dark:text-amber-200">
														Needs setup
													</span>
												) : null}
											</div>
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
