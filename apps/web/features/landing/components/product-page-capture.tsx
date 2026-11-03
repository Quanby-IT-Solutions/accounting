"use client"

import type { CSSProperties } from "react"

import type { AuthSession } from "@repo/auth"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Badge } from "@/core/components/ui/badge"
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbList,
	BreadcrumbPage,
} from "@/core/components/ui/breadcrumb"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import type { SetupProgressState } from "@/core/lib/setup-progress"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { CompanyDashboardView } from "@/features/dashboard/components/company-dashboard-view"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import { SetupOnboardingProvider } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"
import workspaceStyles from "@/app/(site)/(workspace)/workspace-shell.module.css"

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
		<div data-product-capture="" className="bg-background text-foreground font-sans">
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
					className={workspaceStyles.workspace}
					style={{ "--sidebar-width": "18.5rem" } as CSSProperties}
				>
					<AppSidebar session={displaySession} allowedRoutes={allowedRoutes} />
					<SidebarInset className={workspaceStyles.inset}>
						<header className={workspaceStyles.header}>
							<div className={workspaceStyles.headerInner}>
								<div className={workspaceStyles.context}>
									<SidebarTrigger className="-ml-1 shrink-0" />
									<Separator
										orientation="vertical"
										className="mr-1 h-4 data-[orientation=vertical]:w-px"
									/>
									<Breadcrumb>
										<BreadcrumbList>
											<BreadcrumbItem>
												<BreadcrumbPage>
													{invoice ? "Invoice Template" : "Dashboard"}
												</BreadcrumbPage>
											</BreadcrumbItem>
										</BreadcrumbList>
									</Breadcrumb>
								</div>
								<Badge variant="outline">Demonstration company</Badge>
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
							<CompanyDashboardView
								activeRole="accountant"
								roleLabel="Welcome back Demo accountant!"
								roleDescription="Welcome to Quanby Computerized Accounting System. Manage your company’s accounting, invoices, collections, and reports."
								data={dashboardPreviewData}
								today={dashboardPreviewToday}
							/>
						)}
					</SidebarInset>
				</SidebarProvider>
			</SetupOnboardingProvider>
		</div>
	)
}
