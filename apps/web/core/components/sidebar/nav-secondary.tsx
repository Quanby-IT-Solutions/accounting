"use client"

import * as React from "react"
import Link from "next/link"
import type { Route } from "next"
import { usePathname } from "next/navigation"
import { HelpCircleIcon, SettingsIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"

import {
	SidebarGroup,
	SidebarGroupContent,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
} from "@/core/components/ui/sidebar"

interface NavSecondaryItem {
	title: string
	url: string
	icon: IconSvgElement
}

export function NavSecondary({ items }: { items: NavSecondaryItem[] }) {
	const pathname = usePathname()

	return (
		<SidebarGroup className="mt-auto border-t border-border/40 px-3 pt-4">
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
										className="group/item h-10 w-full rounded-xl border border-transparent px-3 transition-all duration-200 hover:border-primary/10 hover:bg-accent/45 data-[active=true]:border-primary/20 data-[active=true]:bg-primary data-[active=true]:text-white dark:data-[active=true]:text-white"
									>
										<HugeiconsIcon
											icon={item.icon}
											strokeWidth={isActive ? 2.5 : 2}
											className="shrink-0 transition-all duration-200 group-hover/item:scale-110"
										/>
										<span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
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

export const secondaryNavItems: NavSecondaryItem[] = [
	{
		title: "Settings",
		url: "/settings",
		icon: SettingsIcon,
	},
	{
		title: "Help",
		url: "/help",
		icon: HelpCircleIcon,
	},
]
