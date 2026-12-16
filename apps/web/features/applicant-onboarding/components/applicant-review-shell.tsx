"use client"

import type { CSSProperties, ReactNode } from "react"
import { usePathname } from "next/navigation"

import { BRANCH_REQUESTS_ROUTE } from "@repo/contracts"

import { Badge } from "@/core/components/ui/badge"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import { cn } from "@/core/lib/utils"
import { SessionActivity } from "@/features/auth/components/session-activity"
import {
	AdminSidebar,
	SYSTEM_DATA_NAVIGATION,
	type AdminAccount,
} from "@/features/system-admin/components/admin-sidebar"
import styles from "@/app/(site)/(workspace)/workspace-shell.module.css"

const sidebarStyle = { "--sidebar-width": "clamp(17rem, 20vw, 18rem)" } as CSSProperties

/** The administration area: the same frame as a company workspace, with no company selected. */
export function ApplicantReviewShell({
	children,
	showPlatformTools,
	account,
	canViewSystemData = false,
}: {
	children: ReactNode
	showPlatformTools: boolean
	account: AdminAccount
	canViewSystemData?: boolean
}) {
	const pathname = usePathname()
	const title =
		pathname === "/system-admin"
			? "Overview"
			: pathname === BRANCH_REQUESTS_ROUTE
				? "Branch requests"
				: (SYSTEM_DATA_NAVIGATION.find(item => item.url === pathname)?.title ?? "Applications")

	return (
		<SidebarProvider className={styles.workspace} style={sidebarStyle} mobileBreakpoint={1280}>
			<SessionActivity />
			<a href="#workspace-content" className={styles.skipLink}>
				Skip to content
			</a>
			<AdminSidebar
				account={account}
				canViewSystemData={canViewSystemData}
				showPlatformTools={showPlatformTools}
			/>
			<SidebarInset className={cn(styles.inset, styles.reviewInset)}>
				<header
					data-qacctg-workspace=""
					className={cn(styles.header, "pt-[env(safe-area-inset-top)]")}
				>
					<div className={styles.headerInner}>
						<div className={styles.context}>
							<SidebarTrigger className={cn(styles.sidebarTrigger, "max-xl:size-11!")} />
							<span className="truncate text-xs font-semibold">{title}</span>
						</div>
						<Badge variant="secondary" className="max-w-28 truncate sm:max-w-none">
							Admin
						</Badge>
					</div>
				</header>
				<div id="workspace-content" tabIndex={-1} className={styles.content}>
					{children}
				</div>
			</SidebarInset>
		</SidebarProvider>
	)
}
