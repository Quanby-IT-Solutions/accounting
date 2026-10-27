import { Fragment, type CSSProperties } from "react"
import type { Route } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { isRouteAllowedByUser, USER_MANAGEMENT_ROUTE } from "@repo/contracts"

import { ConnectionStatus } from "@/core/components/header/connection-status"
import { HeaderSearch } from "@/core/components/header/header-search"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/core/components/ui/breadcrumb"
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

type ShellCrumb = { label: string; href?: string }

function buildShellBreadcrumbs(pathname: string): ShellCrumb[] {
	const segments = pathname.split("/").filter(Boolean)
	const crumbs: ShellCrumb[] = []

	segments.forEach((segment, index) => {
		const href = `/${segments.slice(0, index + 1).join("/")}`
		const label = segment
			.split("-")
			.map(w => w.charAt(0).toUpperCase() + w.slice(1))
			.join(" ")
		const isLast = index === segments.length - 1
		crumbs.push({ label, href: isLast ? undefined : href })
	})

	return crumbs
}

function getSessionRole(user: unknown) {
	if (!user || typeof user !== "object" || !("role" in user)) return null
	const role = (user as { role?: unknown }).role
	return typeof role === "string" ? role : null
}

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
	const [setupState, userRouteAccess] = await Promise.all([
		getSetupCompletionState(),
		getUserRouteAccess(session.user.id, getSessionRole(session.user)),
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

	const isCompanyAdmin = "isAdmin" in session.user && session.user.isAdmin === true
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
											<Breadcrumb className="min-w-0">
												<BreadcrumbList className="flex-nowrap text-xs">
													{buildShellBreadcrumbs(pathname).map((crumb, index, all) => (
														<Fragment key={crumb.label}>
															<BreadcrumbItem
																className={`${index < all.length - 1 ? "hidden xl:block" : "min-w-0 truncate"}`}
															>
																{crumb.href ? (
																	<BreadcrumbLink href={crumb.href}>{crumb.label}</BreadcrumbLink>
																) : (
																	<BreadcrumbPage className="truncate font-semibold">
																		{crumb.label}
																	</BreadcrumbPage>
																)}
															</BreadcrumbItem>
															{index < all.length - 1 ? (
																<BreadcrumbSeparator className="hidden xl:block" />
															) : null}
														</Fragment>
													))}
												</BreadcrumbList>
											</Breadcrumb>
										</div>
									</div>
									<HeaderSearch />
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
