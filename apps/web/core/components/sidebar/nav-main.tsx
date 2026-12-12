"use client"

import { useId, useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { ArrowDown01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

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

import styles from "./workspace-sidebar.module.css"

export interface NavMainItem {
	title: string
	url?: string
	icon: IconSvgElement
	badge?: string
	needsSetup?: boolean
	hasReminder?: boolean
	description?: string
	categorySlug?: string
	sectionTitle?: string
	items?: NavMainItem[]
}

export function activeNavigationItem<T extends { url?: string }>(
	items: readonly T[],
	pathname: string,
	searchParams: Pick<URLSearchParams, "getAll">
): T | undefined {
	let active: T | undefined
	let activePathLength = 0
	let activeParameterCount = -1
	for (const item of items) {
		if (!item.url) continue
		const [destination = ""] = item.url.split("#", 1)
		const [path, query] = destination.split("?", 2)
		if (!path || (path !== pathname && (path === "/" || !pathname.startsWith(`${path}/`)))) continue
		const filter = [...new URLSearchParams(query)]
		if (filter.some(([key, value]) => !searchParams.getAll(key).includes(value))) continue
		if (
			path.length < activePathLength ||
			(path.length === activePathLength && filter.length <= activeParameterCount)
		)
			continue
		active = item
		activePathLength = path.length
		activeParameterCount = filter.length
	}
	return active
}

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const { isMobile, state, setOpen, setOpenMobile } = useSidebar()
	const isCollapsed = state === "collapsed" && !isMobile
	const activeCategory = searchParams.get("category")
	const activeItem = activeNavigationItem(
		items.flatMap(item => item.items ?? [item]),
		pathname,
		searchParams
	)
	const navigationKey = `${pathname}:${activeItem?.url ?? activeCategory ?? ""}`
	const [groupOpenState, setGroupOpenState] = useState<
		Record<string, { open: boolean; navigationKey: string }>
	>({})
	const navigationId = useId()

	function closeMobileNavigation() {
		if (isMobile) setOpenMobile(false)
	}

	function toggleGroup(key: string, currentlyOpen: boolean) {
		if (isCollapsed) {
			setOpen(true)
			setGroupOpenState(current => ({ ...current, [key]: { open: true, navigationKey } }))
			return
		}
		setGroupOpenState(current => ({
			...current,
			[key]: { open: !currentlyOpen, navigationKey },
		}))
	}

	return (
		<SidebarGroup
			role="navigation"
			aria-label={label ? `${label} navigation` : "Primary navigation"}
			className={styles.navigation}
		>
			{label && !isCollapsed && (
				<SidebarGroupLabel className={styles.workspaceLabel}>{label}</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className={styles.menu}>
					{items.map((item, itemIndex) => {
						const activeChild =
							activeItem && item.items?.includes(activeItem) ? activeItem : undefined
						const categoryActive =
							pathname === "/accounting" &&
							Boolean(item.categorySlug && activeCategory === item.categorySlug)
						const isCurrent = item === activeItem
						const isActive = isCurrent || Boolean(activeChild) || categoryActive
						const hasChildren = Boolean(item.items?.length)
						const groupKey = item.categorySlug ?? item.title
						const groupOverride = groupOpenState[groupKey]
						const isOpen =
							hasChildren &&
							!isCollapsed &&
							(groupOverride?.navigationKey === navigationKey
								? groupOverride.open
								: isActive || groupKey === "source-documents")
						const panelId = `${navigationId}-${groupKey}`

						return (
							<SidebarMenuItem
								key={item.title}
								data-nav-index={itemIndex}
								data-active-section={hasChildren && isActive ? "true" : undefined}
							>
								<SidebarMenuButton
									isActive={isActive}
									aria-label={
										hasChildren
											? `${isOpen ? "Collapse" : "Expand"} ${item.title}`
											: item.url
												? `Open ${item.title}`
												: item.title
									}
									aria-expanded={hasChildren ? isOpen : undefined}
									aria-controls={hasChildren ? panelId : undefined}
									aria-current={isCurrent ? "page" : undefined}
									disabled={!item.url && !hasChildren}
									title={isCollapsed && (item.url || !hasChildren) ? item.title : undefined}
									tooltip={isCollapsed && !item.url && hasChildren ? item.title : undefined}
									render={item.url ? <Link href={item.url as Route} /> : undefined}
									onClick={
										hasChildren
											? () => toggleGroup(groupKey, isOpen)
											: item.url
												? closeMobileNavigation
												: undefined
									}
									className={[
										styles.mainLink,
										hasChildren ? styles.groupLink : "",
										isCurrent ? styles.currentPage : "",
									]
										.filter(Boolean)
										.join(" ")}
								>
									<HugeiconsIcon
										aria-hidden="true"
										icon={item.icon}
										strokeWidth={isActive ? 2.5 : 2}
										className="size-4 shrink-0"
									/>
									{!isCollapsed && <span className={styles.linkLabel}>{item.title}</span>}
									{item.hasReminder && !isCollapsed ? (
										<span
											role="img"
											aria-label="Reminder due"
											title="BIR filing reminder due"
											className={styles.reminderDot}
										/>
									) : null}
									{item.needsSetup && !isCollapsed ? (
										<span
											role="img"
											aria-label="Setup needed"
											title="Complete and save setup"
											className={styles.setupDot}
										/>
									) : null}
									{hasChildren && !isCollapsed ? (
										<>
											<span className={styles.groupCount}>{item.items?.length}</span>
											<HugeiconsIcon
												aria-hidden="true"
												icon={ArrowDown01Icon}
												className={`${styles.chevron} ${isOpen ? "" : styles.chevronClosed}`}
											/>
										</>
									) : null}
								</SidebarMenuButton>
								{hasChildren && item.items ? (
									<div
										id={panelId}
										data-open={isOpen}
										aria-hidden={!isOpen}
										inert={!isOpen}
										className={styles.submenuPanel}
									>
										<div className={styles.submenuInner}>
											<SidebarMenuSub className={styles.submenu}>
												{item.items.map((child, childIndex) => {
													const childIsActive = child === activeChild
													return (
														<SidebarMenuSubItem key={child.title}>
															{child.sectionTitle &&
															child.sectionTitle !== item.items?.[childIndex - 1]?.sectionTitle ? (
																<div className={styles.sectionLabel}>{child.sectionTitle}</div>
															) : null}
															<SidebarMenuSubButton
																isActive={childIsActive}
																aria-current={childIsActive ? "page" : undefined}
																aria-disabled={!child.url}
																title={child.description}
																onClick={child.url ? closeMobileNavigation : undefined}
																render={child.url ? <Link href={child.url as Route} /> : <span />}
																className={styles.subLink}
															>
																<span className={styles.subLinkCopy}>
																	<span>{child.title}</span>
																	{child.needsSetup ? (
																		<span className={styles.setupLabel}>Needs setup</span>
																	) : null}
																</span>
																{child.hasReminder ? (
																	<span
																		role="img"
																		aria-label="Reminder due"
																		title="BIR filing reminder due"
																		className={styles.reminderDot}
																	/>
																) : null}
																{child.badge ? (
																	<span className={styles.itemBadge}>{child.badge}</span>
																) : null}
															</SidebarMenuSubButton>
														</SidebarMenuSubItem>
													)
												})}
											</SidebarMenuSub>
										</div>
									</div>
								) : null}
							</SidebarMenuItem>
						)
					})}
				</SidebarMenu>
			</SidebarGroupContent>
		</SidebarGroup>
	)
}
