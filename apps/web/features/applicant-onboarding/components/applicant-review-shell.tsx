"use client"

import type { CSSProperties, ReactNode } from "react"
import { usePathname } from "next/navigation"

import { BRANCH_REQUESTS_ROUTE, SUPERADMIN_LABEL } from "@repo/contracts"

import { ThemeToggle } from "@/core/components/header/theme-toggle"
import { Badge } from "@/core/components/ui/badge"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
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
		<SidebarProvider className={styles.workspace} style={sidebarStyle}>
			<SessionActivity />
			<a href="#workspace-content" className={styles.skipLink}>
				Skip to content
			</a>
			<AdminSidebar
				account={account}
				canViewSystemData={canViewSystemData}
				showPlatformTools={showPlatformTools}
			/>
			<SidebarInset className={styles.inset}>
				<header data-qacctg-workspace="" className={styles.header}>
					<div className={styles.headerInner}>
						<div className={styles.context}>
							<SidebarTrigger className={styles.sidebarTrigger} />
							<span className="truncate text-xs font-semibold">{title}</span>
						</div>
						<div className={styles.actions}>
							<Badge variant="secondary">
								{showPlatformTools ? "Platform Admin" : SUPERADMIN_LABEL}
							</Badge>
							<ThemeToggle />
						</div>
					</div>
				</header>
				<div id="workspace-content" tabIndex={-1} className={styles.content}>
					{children}
				</div>
			</SidebarInset>
		</SidebarProvider>
	)
}
