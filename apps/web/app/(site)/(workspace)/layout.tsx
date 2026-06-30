import { Fragment } from "react"
import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { isRouteAllowedByUser, USER_MANAGEMENT_ROUTE } from "@repo/contracts"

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
import { getSession } from "@/services/better-auth/auth-server"

import { AccountingFlowRail } from "./accounting/components/accounting-flow-rail"
import { SetupOnboardingProvider } from "./accounting/components/setup-onboarding-context"

type ShellCrumb = { label: string; href?: string }

function buildShellBreadcrumbs(pathname: string): ShellCrumb[] {
	const segments = pathname.split("/").filter(Boolean)
	const crumbs: ShellCrumb[] = [{ label: "Home", href: "/" }]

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
	const session = await getSession()

	if (!session) {
		redirect("/login")
	}

	if (requiresPasswordChange(session.user)) {
		redirect("/force-password-change")
	}

	const pathname = (await headers()).get("x-pathname") ?? ""
	const setupState = await getSetupCompletionState(session.user.id)
	const isDashboardRoute = pathname === "/dashboard"

	if (!setupState.isComplete && !isSetupRoute(pathname) && !isDashboardRoute) {
		redirect(SETUP_START_PATH)
	}

	if (!setupState.isComplete && isSetupRoute(pathname)) {
		return (
			<SetupOnboardingProvider active>
				<div className="flex min-w-0">
					<div className="min-w-0 flex-1">{children}</div>
					<AccountingFlowRail />
				</div>
			</SetupOnboardingProvider>
		)
	}

	const userRouteAccess = await getUserRouteAccess(session.user.id, getSessionRole(session.user))
	if (
		pathname === "/accounting/users-roles" &&
		userRouteAccess.allowedRoutes.includes(USER_MANAGEMENT_ROUTE)
	) {
		redirect(USER_MANAGEMENT_ROUTE)
	}
	if (!isRouteAllowedByUser(pathname, userRouteAccess.allowedRoutes)) {
		redirect(userRouteAccess.restrictedRedirectPath)
	}

	return (
		<SetupOnboardingProvider active={false}>
			<SidebarProvider>
				<AppSidebar session={session} allowedRoutes={userRouteAccess.allowedRoutes} />
				<SidebarInset className="bg-transparent">
					<header className="border-border/70 bg-background/80 sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b backdrop-blur-md">
						<div className="flex w-full items-center justify-between px-4 md:px-6">
							<div className="flex items-center gap-2">
								<SidebarTrigger className="border-border/70 bg-card -ml-1 border shadow-sm" />
								<Separator
									orientation="vertical"
									className="mr-2 h-4 data-[orientation=vertical]:w-px"
								/>
								<Breadcrumb>
									<BreadcrumbList>
										{buildShellBreadcrumbs(pathname).map((crumb, index, all) => (
											<Fragment key={crumb.label}>
												<BreadcrumbItem className={index === 0 ? "hidden md:block" : ""}>
													{crumb.href ? (
														<BreadcrumbLink href={crumb.href}>{crumb.label}</BreadcrumbLink>
													) : (
														<BreadcrumbPage>{crumb.label}</BreadcrumbPage>
													)}
												</BreadcrumbItem>
												{index < all.length - 1 ? (
													<BreadcrumbSeparator className={index === 0 ? "hidden md:block" : ""} />
												) : null}
											</Fragment>
										))}
									</BreadcrumbList>
								</Breadcrumb>
							</div>
							<HeaderSearch />
							<div className="border-border/70 bg-card/85 flex items-center gap-2 rounded-full border px-2 py-1 shadow-sm">
								<NotificationsModal />
							</div>
						</div>
					</header>
					{pathname.startsWith("/accounting") ? (
						<div className="flex min-w-0 flex-1">
							<div className="min-w-0 flex-1">{children}</div>
							<AccountingFlowRail />
						</div>
					) : (
						children
					)}
				</SidebarInset>
			</SidebarProvider>
		</SetupOnboardingProvider>
	)
}
