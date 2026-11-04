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
	const [groupOpenState, setGroupOpenState] = useState<Record<string, boolean>>({})
	const navigationId = useId()

	function closeMobileNavigation() {
		if (isMobile) setOpenMobile(false)
	}

	function toggleGroup(key: string, currentlyOpen: boolean) {
		if (isCollapsed) {
			setOpen(true)
			setGroupOpenState(current => ({ ...current, [key]: true }))
			return
		}
		setGroupOpenState(current => ({ ...current, [key]: !currentlyOpen }))
	}

	return (
		<SidebarGroup className={styles.navigation}>
			{label && !isCollapsed && (
				<SidebarGroupLabel className={styles.workspaceLabel}>{label}</SidebarGroupLabel>
			)}
			<SidebarGroupContent>
				<SidebarMenu className={styles.menu}>
					{items.map(item => {
						const childActive =
							item.items?.some(child => child.url && pathname === child.url) ?? false
						const categoryActive =
							pathname === "/accounting" &&
							Boolean(item.categorySlug && activeCategory === item.categorySlug)
						const isCurrent = Boolean(item.url && pathname === item.url)
						const isActive = isCurrent || childActive || categoryActive
						const hasChildren = Boolean(item.items?.length)
						const groupKey = item.categorySlug ?? item.title
						const isOpen = hasChildren && !isCollapsed && (groupOpenState[groupKey] ?? true)
						const panelId = `${navigationId}-${groupKey}`

						return (
							<SidebarMenuItem key={item.title}>
								<SidebarMenuButton
									isActive={isActive}
									aria-label={
										hasChildren
											? `${isOpen ? "Collapse" : "Expand"} ${item.title}`
											: `Open ${item.title}`
									}
									aria-expanded={hasChildren ? isOpen : undefined}
									aria-controls={hasChildren && isOpen ? panelId : undefined}
									aria-current={item.url && isActive ? "page" : undefined}
									tooltip={isCollapsed && !item.url ? item.title : undefined}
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
										icon={item.icon}
										strokeWidth={isActive ? 2.5 : 2}
										className="size-4 shrink-0"
									/>
									{!isCollapsed && <span className={styles.linkLabel}>{item.title}</span>}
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
												icon={ArrowDown01Icon}
												className={`${styles.chevron} ${isOpen ? "" : styles.chevronClosed}`}
											/>
										</>
									) : null}
								</SidebarMenuButton>
								{isOpen && item.items ? (
									<SidebarMenuSub id={panelId} className={styles.submenu}>
										{item.items.map((child, childIndex) => {
											const childIsActive = pathname === child.url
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
														{child.badge ? (
															<span className={styles.itemBadge}>{child.badge}</span>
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
		</SidebarGroup>
	)
}
