import { type CSSProperties } from "react"
import type { Route } from "next"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import {
	INCIDENT_REPORTS_ROUTE,
	isRouteAllowedByUser,
	ONBOARDING_APPLICATIONS_ROUTE,
	OPERATIONS_REPORT_ROUTE,
	RELEASE_LOG_ROUTE,
	SERVICE_NOTICES_ROUTE,
	SUPPORT_TICKETS_ROUTE,
	USER_MANAGEMENT_ROUTE,
} from "@repo/contracts"

import { QAccountingBrand } from "@/core/components/brand/qaccounting-brand"
import { ConnectionStatus } from "@/core/components/header/connection-status"
import { ThemeToggle } from "@/core/components/header/theme-toggle"
import { WorkspaceBreadcrumbs } from "@/core/components/header/workspace-breadcrumbs"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import {
	loginRedirectPath,
	passwordChangeRedirectPath,
	safeReturnPath,
} from "@/core/lib/return-path"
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
import {
	BranchWorkspacesProvider,
	BranchWorkspaceSwitcher,
} from "@/features/branch-workspaces/components/branch-workspaces-provider"
import {
	ClientWorkspacesProvider,
	ClientWorkspaceSwitcher,
} from "@/features/client-workspaces/components/client-workspaces-provider"
import { OfflineProvider } from "@/features/offline/components/offline-provider"
import { PageTourLauncher } from "@/features/page-tour/components/page-tour-launcher"

import { CompanyAssignmentRequired } from "./accounting/components/company-assignment-required"
import { SetupOnboardingProvider } from "./accounting/components/setup-onboarding-context"
import styles from "./workspace-shell.module.css"

const workspaceSidebarStyle = { "--sidebar-width": "clamp(17rem, 20vw, 18rem)" } as CSSProperties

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

	const requestHeaders = await headers()
	const pathname = requestHeaders.get("x-pathname") ?? ""
	const returnTo = safeReturnPath(`${pathname}${requestHeaders.get("x-search") ?? ""}`)
	if (!session) {
		redirect(loginRedirectPath(returnTo) as Route)
	}

	if (requiresPasswordChange(session.user)) {
		redirect(passwordChangeRedirectPath(returnTo) as Route)
	}
	const user = session.user as typeof session.user & {
		companyId?: string | null
		onboardingRequired?: boolean
		workspaceAccessUnavailable?: boolean
	}
	if ("isOnboardingAdmin" in user && user.isOnboardingAdmin === true)
		redirect(ONBOARDING_APPLICATIONS_ROUTE)
	if (user.onboardingRequired === true) redirect("/onboarding")
	const isClientDirectory = pathname === "/accounting/client-workspaces"
	const isReleaseLog = pathname === RELEASE_LOG_ROUTE
	const isIncidentReports = pathname === INCIDENT_REPORTS_ROUTE
	const isPlatformOperations =
		isReleaseLog || isIncidentReports || pathname === OPERATIONS_REPORT_ROUTE
	const isPlatformAdmin = "isPlatformAdmin" in user && user.isPlatformAdmin === true
	const canSelectClients = isPlatformAdmin || ("isFirmAdmin" in user && user.isFirmAdmin === true)
	if (isClientDirectory && !canSelectClients)
		redirect(user.companyId ? "/dashboard" : SETUP_START_PATH)
	if (isPlatformOperations && !isPlatformAdmin)
		redirect(user.companyId ? "/dashboard" : SETUP_START_PATH)
	const expectedCompanyId = requestHeaders.get("x-workspace-company-id")
	const expectedUserId = requestHeaders.get("x-workspace-user-id")
	const workspaceBindingMismatch =
		(expectedCompanyId && expectedCompanyId !== user.companyId) ||
		(expectedUserId && expectedUserId !== user.id)
	const workspaceRecovery = (
		<main role="alert" className="space-y-3 p-6 text-sm">
			<p>Your company access changed. Reload before continuing.</p>
			<a
				className="text-primary underline"
				href={canSelectClients ? "/accounting/client-workspaces" : "/dashboard"}
			>
				{canSelectClients ? "Choose a client workspace" : "Reload company workspace"}
			</a>
		</main>
	)
	if (
		!isClientDirectory &&
		!isReleaseLog &&
		(workspaceBindingMismatch || user.workspaceAccessUnavailable)
	)
		return workspaceRecovery
	const isCompanyAdmin = "isAdmin" in session.user && session.user.isAdmin === true
	if (isClientDirectory || isPlatformOperations) {
		// Account-level administration is independent of company onboarding.
		const [directorySetupState, directoryRouteAccess] =
			user.companyId && !user.workspaceAccessUnavailable && !workspaceBindingMismatch
				? await Promise.all([
						getSetupCompletionState({ userId: user.id, companyId: user.companyId }),
						getUserRouteAccess(user.id, isCompanyAdmin, user.companyId),
					])
				: [null, null]
		const hasCompanyContext =
			directorySetupState !== null && directorySetupState.companyId === user.companyId
		const directoryShell = (
			<SidebarProvider className={styles.workspace} style={workspaceSidebarStyle}>
				<a href="#workspace-content" className={styles.skipLink}>
					Skip to content
				</a>
				<AppSidebar
					workspaceSwitcher={<ClientWorkspaceSwitcher />}
					session={session}
					allowedRoutes={[
						"/accounting/client-workspaces",
						...(isPlatformAdmin
							? [RELEASE_LOG_ROUTE, INCIDENT_REPORTS_ROUTE, OPERATIONS_REPORT_ROUTE]
							: []),
						...(hasCompanyContext ? (directoryRouteAccess?.allowedRoutes ?? []) : []),
					]}
				/>
				<SidebarInset className={styles.inset}>
					<header className={styles.header}>
						<div className={styles.headerInner}>
							<div className={styles.context}>
								<SidebarTrigger className={styles.sidebarTrigger} />
								<WorkspaceBreadcrumbs />
							</div>
							<div className={styles.actions}>
								<ThemeToggle />
							</div>
						</div>
					</header>
					<div id="workspace-content" tabIndex={-1} className={styles.content}>
						{user.workspaceAccessUnavailable ? (
							<p role="alert" className="mx-auto max-w-7xl px-4 pt-5 text-sm sm:px-6">
								The selected client workspace is no longer available. Choose an authorized workspace
								below to continue.
							</p>
						) : null}
						{children}
					</div>
				</SidebarInset>
			</SidebarProvider>
		)
		return (
			<ClientWorkspacesProvider
				key={`${session.user.id}:${session.session.id}:${user.companyId ?? "none"}`}
				identity={{
					userId: session.user.id,
					sessionId: session.session.id,
					companyId: user.companyId ?? null,
				}}
			>
				<SessionActivity />
				{hasCompanyContext ? (
					<SetupOnboardingProvider
						key={session.user.id}
						active={false}
						initialState={directorySetupState}
					>
						{directoryShell}
					</SetupOnboardingProvider>
				) : (
					directoryShell
				)}
			</ClientWorkspacesProvider>
		)
	}
	const [setupState, userRouteAccess] = await Promise.all([
		getSetupCompletionState({ userId: user.id, companyId: user.companyId ?? null }),
		getUserRouteAccess(session.user.id, isCompanyAdmin, user.companyId ?? null),
	])
	if ((user.companyId ?? null) !== setupState.companyId) return workspaceRecovery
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

	if (
		needsOnboarding &&
		!isSetupRoute(pathname) &&
		pathname !== SUPPORT_TICKETS_ROUTE &&
		pathname !== SERVICE_NOTICES_ROUTE
	) {
		redirect(SETUP_START_PATH)
	}

	const identity = {
		userId: user.id,
		sessionId: session.session.id,
		companyId: setupState.companyId,
	}
	function companyShell(content: React.ReactNode) {
		return (
			<ClientWorkspacesProvider
				key={JSON.stringify(identity)}
				identity={identity}
				canSelectClients={canSelectClients}
			>
				<BranchWorkspacesProvider identity={identity} canSelectClients={canSelectClients}>
					{content}
				</BranchWorkspacesProvider>
			</ClientWorkspacesProvider>
		)
	}
	if (needsOnboarding && isSetupRoute(pathname)) {
		return companyShell(
			<RealtimeProvider userId={session.user.id} companyId={setupState.companyId}>
				<SessionActivity />
				<SetupOnboardingProvider
					key={session.user.id}
					userId={session.user.id}
					active
					initialState={setupState}
				>
					<header
						data-qacctg-workspace=""
						className="bg-background flex flex-wrap items-center justify-between gap-4 border-b p-4 sm:px-6"
					>
						<QAccountingBrand />
						{canSelectClients ? <ClientWorkspaceSwitcher compact /> : null}
						<BranchWorkspaceSwitcher placement="onboarding" />
					</header>
					<div className="flex min-w-0">
						<div className="min-w-0 flex-1">{children}</div>
					</div>
				</SetupOnboardingProvider>
			</RealtimeProvider>
		)
	}

	return companyShell(
		<RealtimeProvider userId={session.user.id} companyId={setupState.companyId}>
			<SessionActivity />
			<SetupOnboardingProvider key={session.user.id} active={false} initialState={setupState}>
				<OfflineProvider userId={session.user.id} companyId={setupState.companyId}>
					<SidebarProvider className={styles.workspace} style={workspaceSidebarStyle}>
						<a href="#workspace-content" className={styles.skipLink}>
							Skip to content
						</a>
						<AppSidebar
							workspaceSwitcher={<BranchWorkspaceSwitcher placement="sidebar" />}
							session={session}
							allowedRoutes={userRouteAccess.allowedRoutes}
						/>
						<SidebarInset className={styles.inset}>
							<header data-qacctg-workspace="" className={styles.header}>
								<div className={styles.headerInner}>
									<div className={styles.context}>
										<SidebarTrigger className={styles.sidebarTrigger} />
										<Separator
											orientation="vertical"
											className="mr-1 hidden h-4 shrink-0 data-[orientation=vertical]:w-px sm:block"
										/>
										<div className={styles.pageContext}>
											<WorkspaceBreadcrumbs />
										</div>
									</div>
									<div className={styles.actions}>
										<PageTourLauncher
											key={session.user.id}
											userId={session.user.id}
											companyId={setupState.companyId}
											accountCreatedAt={
												session.user.createdAt
													? new Date(session.user.createdAt).toISOString()
													: null
											}
											allowedRoutes={userRouteAccess.allowedRoutes}
										/>
										<ConnectionStatus />
										<ThemeToggle />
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
