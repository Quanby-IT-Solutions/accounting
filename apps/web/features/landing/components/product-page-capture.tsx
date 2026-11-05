"use client"

import type { CSSProperties } from "react"

import type { AuthSession } from "@repo/auth"

import { ConnectionStatus } from "@/core/components/header/connection-status"
import { HeaderSearch } from "@/core/components/header/header-search"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Badge } from "@/core/components/ui/badge"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import type { SetupProgressState } from "@/core/lib/setup-progress"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { CompanyDashboardView } from "@/features/dashboard/components/company-dashboard-view"
import { dashboardGreeting, dashboardPeriod } from "@/features/dashboard/lib/dashboard-greeting"
import { PageTourLauncher } from "@/features/page-tour/components/page-tour-launcher"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import { SetupOnboardingProvider } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"
import shell from "@/app/(site)/(workspace)/workspace-shell.module.css"

import { dashboardPreviewData, dashboardPreviewToday } from "../lib/dashboard-preview-data"
import { landingInvoiceReceipt, landingInvoiceTemplate } from "../lib/invoice-preview-data"

// Display props only: this object never creates or authenticates a session.
const displaySession = {
	session: {
		id: "display-only",
		userId: "landing-demo",
		token: "display-only",
		expiresAt: new Date("2026-10-27T00:00:00Z"),
		createdAt: new Date("2026-10-26T00:00:00Z"),
		updatedAt: new Date("2026-10-26T00:00:00Z"),
	},
	user: {
		id: "landing-demo",
		name: "Demo accountant",
		email: "demo@example.test",
		emailVerified: true,
		createdAt: new Date("2026-10-26T00:00:00Z"),
		updatedAt: new Date("2026-10-26T00:00:00Z"),
		role: "accountant",
	},
} as AuthSession

const setupState: SetupProgressState = {
	companyId: "landing-demo",
	isComplete: true,
	onboardingFinished: true,
	skippedSteps: [],
	setupSteps: { company: true, accounts: true, tax: true, template: true, opening: true },
	registeredBirForms: ["2550Q", "1601-C"],
}

const allowedRoutes = [
	"/dashboard",
	"/accounting/source-documents",
	...ACCOUNTING_MODULES.map(module => `/accounting/${module.slug}`),
	"/accounting/accounts-payable",
	"/accounting/receipts",
	"/shared/suppliers-directory",
]

/** Development-only capture surface using the exact system components and static demo data. */
export function ProductPageCapture({
	page,
	animate = false,
}: {
	page: "dashboard" | "invoice"
	animate?: boolean
}) {
	const invoice = page === "invoice"
	return (
		<div data-product-capture="" className={`${shell.workspace} text-foreground font-sans`}>
			<style>{`
				body > .fixed.bottom-4.left-4.z-9999, nextjs-portal { display: none !important; }
				${
					!animate
						? `[data-product-capture] *, [data-product-capture] *::before, [data-product-capture] *::after {
					animation-duration: 0s !important; transition-duration: 0s !important;
				}`
						: ""
				}
			`}</style>
			<SetupOnboardingProvider active={false} initialState={setupState}>
				<SidebarProvider
					className={shell.workspace}
					style={{ "--sidebar-width": "18.5rem" } as CSSProperties}
				>
					<AppSidebar session={displaySession} allowedRoutes={allowedRoutes} />
					<SidebarInset className={shell.inset}>
						<header className={shell.header}>
							<div className={shell.headerInner}>
								<div className={shell.context}>
									<SidebarTrigger className={shell.sidebarTrigger} />
									<Separator
										orientation="vertical"
										className="mr-1 hidden h-4 data-[orientation=vertical]:w-px sm:block"
									/>
									<div className={shell.pageContext}>
										<span className={shell.workspaceLabel}>Workspace</span>
										<span className={shell.crumbSlash} aria-hidden="true">
											/
										</span>
										<span>{invoice ? "Invoice Template" : "Dashboard"}</span>
									</div>
								</div>
								<div className={shell.search}>
									<HeaderSearch />
								</div>
								<div className={shell.actions}>
									<ConnectionStatus />
									<PageTourLauncher userId={displaySession.user.id} companyId="landing-demo" />
									<NotificationsModal />
									<Badge variant="outline">Demonstration company</Badge>
								</div>
							</div>
						</header>
						{invoice ? (
							<PsmsModulePage
								title="Invoice Template"
								description="Customize your company's invoice template."
								headerChildren={<Badge variant="outline">Goods and Services</Badge>}
							>
								<ReceiptTemplateEditor
									template={landingInvoiceTemplate}
									receipt={landingInvoiceReceipt}
									companyName="Sample company"
									issuingScope="goods_and_services"
									documentTitle="Sales Invoice"
									activeDocumentTitle="Sales Invoice"
									templateType="vat_invoice"
									hasSavedTemplate={false}
									hasUnsavedChanges={false}
									readOnly
								/>
							</PsmsModulePage>
						) : (
							<div className={shell.content}>
								<CompanyDashboardView
									activeRole="accountant"
									roleLabel={dashboardGreeting(dashboardPreviewToday, "Demo accountant")}
									roleDescription={dashboardPeriod(dashboardPreviewToday)}
									data={dashboardPreviewData}
									today={dashboardPreviewToday}
								/>
							</div>
						)}
					</SidebarInset>
				</SidebarProvider>
			</SetupOnboardingProvider>
		</div>
	)
}
