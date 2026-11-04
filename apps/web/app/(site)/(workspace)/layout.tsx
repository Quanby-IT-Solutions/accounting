import { type CSSProperties } from "react"
import type { Route } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { isRouteAllowedByUser, USER_MANAGEMENT_ROUTE } from "@repo/contracts"

import { ConnectionStatus } from "@/core/components/header/connection-status"
import { HeaderSearch } from "@/core/components/header/header-search"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import { WorkspaceBreadcrumbs } from "@/core/components/header/workspace-breadcrumbs"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import { requiresPasswordChange } from "@/core/lib/security-policy"
import {
	getSetupCompletionState,
	isSetupRoute,
	SETUP_START_PATH,
} from "@/core/lib/setup-completion"
import { getUserRouteAccess } from "@/core/lib/user-route-access"
import { getSession, SessionVerificationError } from "@/services/better-auth/auth-server"
import { RealtimeProvider } from "@/services/realtime/realtime-provider"
import { SessionActivity } from "@/features/auth/components/session-activity"
import { SessionRecovery } from "@/features/auth/components/session-recovery"
import { OfflineProvider } from "@/features/offline/components/offline-provider"
import { PageTourLauncher } from "@/features/page-tour/components/page-tour-launcher"

import { AccountingFlowRail } from "./accounting/components/accounting-flow-rail"
import { CompanyAssignmentRequired } from "./accounting/components/company-assignment-required"
import { SetupOnboardingProvider } from "./accounting/components/setup-onboarding-context"
import styles from "./workspace-shell.module.css"

export default async function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode
}>) {
	let session
	try {
		session = await getSession()
	} catch (error) {
		if (error instanceof SessionVerificationError)
			return <SessionRecovery retryAfterMs={error.retryAfterMs} />
		throw error
	}

	if (!session) {
		redirect("/login")
	}

	if (requiresPasswordChange(session.user)) {
		redirect("/force-password-change")
	}

	const pathname = (await headers()).get("x-pathname") ?? ""
	const isCompanyAdmin = "isAdmin" in session.user && session.user.isAdmin === true
	const [setupState, userRouteAccess] = await Promise.all([
		getSetupCompletionState(),
		getUserRouteAccess(session.user.id, isCompanyAdmin),
	])
	if (
		pathname === "/accounting/users-roles" &&
		userRouteAccess.allowedRoutes.includes(USER_MANAGEMENT_ROUTE)
	) {
		redirect(USER_MANAGEMENT_ROUTE)
	}
	if (!isRouteAllowedByUser(pathname, userRouteAccess.allowedRoutes)) {
		redirect(userRouteAccess.restrictedRedirectPath as Route)
	}

	if (!setupState.companyId && !isCompanyAdmin) return <CompanyAssignmentRequired />
	const needsOnboarding = isCompanyAdmin && !setupState.onboardingFinished

	if (needsOnboarding && !isSetupRoute(pathname)) {
		redirect(SETUP_START_PATH)
	}

	if (needsOnboarding && isSetupRoute(pathname)) {
		return (
			<RealtimeProvider userId={session.user.id} companyId={setupState.companyId}>
				<SessionActivity />
				<SetupOnboardingProvider key={session.user.id} active initialState={setupState}>
					<div className="flex min-w-0">
						<div className="min-w-0 flex-1">{children}</div>
						<PageTourLauncher userId={session.user.id} companyId={setupState.companyId} floating />
						<AccountingFlowRail floating />
					</div>
				</SetupOnboardingProvider>
			</RealtimeProvider>
		)
	}

	return (
		<RealtimeProvider userId={session.user.id} companyId={setupState.companyId}>
			<SessionActivity />
			<SetupOnboardingProvider key={session.user.id} active={false} initialState={setupState}>
				<OfflineProvider userId={session.user.id} companyId={setupState.companyId}>
					<SidebarProvider
						className={styles.workspace}
						style={{ "--sidebar-width": "18.5rem" } as CSSProperties}
					>
						<a href="#workspace-content" className={styles.skipLink}>
							Skip to content
						</a>
						<AppSidebar session={session} allowedRoutes={userRouteAccess.allowedRoutes} />
						<SidebarInset className={styles.inset}>
							<header className={styles.header}>
								<div className={styles.headerInner}>
									<div className={styles.context}>
										<SidebarTrigger className={styles.sidebarTrigger} />
										<Separator
											orientation="vertical"
											className="mr-1 hidden h-4 shrink-0 data-[orientation=vertical]:w-px sm:block"
										/>
										<div className={styles.pageContext}>
											<span className={styles.workspaceLabel}>Workspace</span>
											<span className={styles.crumbSlash} aria-hidden="true">
												/
											</span>
											<WorkspaceBreadcrumbs />
										</div>
									</div>
									<div className={styles.search}>
										<HeaderSearch />
									</div>
									<div className={styles.actions}>
										<ConnectionStatus />
										<PageTourLauncher userId={session.user.id} companyId={setupState.companyId} />
										<NotificationsModal />
									</div>
								</div>
							</header>
							<div id="workspace-content" tabIndex={-1} className={styles.content}>
								{children}
							</div>
						</SidebarInset>
					</SidebarProvider>
				</OfflineProvider>
			</SetupOnboardingProvider>
		</RealtimeProvider>
	)
}
