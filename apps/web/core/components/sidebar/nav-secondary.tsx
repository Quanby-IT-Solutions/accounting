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
		<SidebarGroup className="mt-auto pt-4 border-t border-border/40">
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
										className="group/item h-10 px-3 transition-all duration-200 hover:bg-accent/50 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground w-full"
									>
										<HugeiconsIcon 
											icon={item.icon} 
											strokeWidth={isActive ? 2.5 : 2}
											className="shrink-0 transition-all duration-200 group-hover/item:scale-110"
										/>
										<span className="font-medium">{item.title}</span>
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
