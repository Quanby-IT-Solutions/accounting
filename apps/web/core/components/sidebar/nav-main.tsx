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
	/** Highlight only on this page, not on the pages under it. */
	exact?: boolean
	icon: IconSvgElement
	badge?: string
	needsSetup?: boolean
	hasReminder?: boolean
	description?: string
	categorySlug?: string
	sectionTitle?: string
	items?: NavMainItem[]
}

export function NavMain({ items, label }: { items: NavMainItem[]; label?: string }) {
	const pathname = usePathname()
	const searchParams = useSearchParams()
	const { isMobile, state, setOpen, setOpenMobile } = useSidebar()
	const isCollapsed = state === "collapsed" && !isMobile
	const activeCategory = searchParams.get("category")
	const navigationKey = `${pathname}?category=${activeCategory ?? ""}`
	const [groupOpenState, setGroupOpenState] = useState<
		Record<string, { open: boolean; navigationKey: string }>
	>({})
	const navigationId = useId()

	function matchesRoute(url?: string) {
		const routePath = url?.split(/[?#]/)[0]
		return Boolean(
			routePath &&
			(pathname === routePath || (routePath !== "/" && pathname.startsWith(`${routePath}/`)))
		)
	}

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
			{label && (
				<SidebarGroupLabel className={styles.workspaceLabel} aria-hidden={isCollapsed}>
					{label}
				</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className={styles.menu}>
					{items.map((item, itemIndex) => {
						const activeChild = item.items?.reduce<NavMainItem | undefined>((active, child) => {
							if (!matchesRoute(child.url)) return active
							return !active || (child.url?.length ?? 0) > (active.url?.length ?? 0)
								? child
								: active
						}, undefined)
						const categoryActive =
							pathname === "/accounting" &&
							Boolean(item.categorySlug && activeCategory === item.categorySlug)
						const isCurrent = Boolean(item.url && pathname === item.url)
						const isActive =
							(item.exact ? isCurrent : matchesRoute(item.url)) ||
							Boolean(activeChild) ||
							categoryActive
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
									aria-current={item.url && pathname === item.url ? "page" : undefined}
									disabled={!item.url && !hasChildren}
									title={isCollapsed && (item.url || !hasChildren) ? item.title : undefined}
									tooltip={!item.url && hasChildren ? item.title : undefined}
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
										strokeWidth={isActive ? 2 : 1.75}
										className="size-4 shrink-0"
									/>
									<span className={styles.linkLabel}>{item.title}</span>
									{item.hasReminder ? (
										<span
											role="img"
											aria-label="Reminder due"
											aria-hidden={isCollapsed}
											title="BIR filing reminder due"
											className={styles.reminderDot}
										/>
									) : null}
									{item.needsSetup ? (
										<span
											role="img"
											aria-label="Setup needed"
											aria-hidden={isCollapsed}
											title="Complete and save setup"
											className={styles.setupDot}
										/>
									) : null}
									{hasChildren ? (
										<>
											<span className={styles.groupCount} aria-hidden={isCollapsed}>
												{item.items?.length}
											</span>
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
