"use client"

import { useEffect, useState, type CSSProperties } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import type { AuthSession } from "@repo/auth"
import { LOOSELEAF_BOOK_DEFINITIONS } from "@repo/contracts"

import { ConnectionStatus } from "@/core/components/header/connection-status"
import { HeaderSearch } from "@/core/components/header/header-search"
import { NotificationsModal } from "@/core/components/header/notifications-modal"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Badge } from "@/core/components/ui/badge"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import type { SetupProgressState } from "@/core/lib/setup-progress"
import { orpc } from "@/services/orpc/client"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { CompanyDashboardView } from "@/features/dashboard/components/company-dashboard-view"
import { dashboardGreeting, dashboardPeriod } from "@/features/dashboard/lib/dashboard-greeting"
import { LooseleafBookPage } from "@/features/looseleaf-books/components/looseleaf-book-page"
import { PageTourLauncher } from "@/features/page-tour/components/page-tour-launcher"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import { Bir2550QFormModal } from "@/app/(site)/(workspace)/accounting/bir-forms/2550q-form-modal"
import { createSystemGeneratedBir2550QForm } from "@/app/(site)/(workspace)/accounting/bir-forms/2550q-model"
import {
	BIR_2550Q_TEMPLATE_URL,
	buildFilledBir2550Q,
	pdf2550QBlobFromBytes,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2550q-pdf"
import { SetupOnboardingProvider } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"
import shell from "@/app/(site)/(workspace)/workspace-shell.module.css"

import { bookPreviewData } from "../lib/book-preview-data"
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

function createCaptureQueryClient() {
	const client = new QueryClient({
		defaultOptions: {
			queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
		},
	})
	for (const kind of ["purchases-book-journal", "sales-book-journal"] as const) {
		const definition = LOOSELEAF_BOOK_DEFINITIONS[kind]
		client.setQueryData(
			orpc.looseleafBooks.list.queryKey({
				input: {
					documentType: definition.documentType,
					journalKind: definition.journalKind,
					taxTreatment: undefined,
					search: undefined,
					dateFrom: undefined,
					dateTo: undefined,
				},
			}),
			bookPreviewData(kind === "purchases-book-journal")
		)
	}
	return client
}

/** Development-only capture surface using the exact system components and static demo data. */
export function ProductPageCapture({
	page,
	animate = false,
}: {
	page: "dashboard" | "invoice" | "purchases" | "books" | "bir"
	animate?: boolean
}) {
	const invoice = page === "invoice"
	const bookKind =
		page === "purchases" ? "purchases-book-journal" : page === "books" ? "sales-book-journal" : null
	const [captureQueries] = useState(createCaptureQueryClient)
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
					<AppSidebar
						session={displaySession}
						allowedRoutes={allowedRoutes}
						workspaceSwitcher={null}
					/>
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
										<span>
											{bookKind
												? LOOSELEAF_BOOK_DEFINITIONS[bookKind].title
												: page === "bir"
													? "BIR 2550Q draft"
													: invoice
														? "Invoice Template"
														: "Dashboard"}
										</span>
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
						{page === "bir" ? (
							<BirDraftCapture />
						) : bookKind ? (
							<QueryClientProvider client={captureQueries}>
								<div inert>
									<LooseleafBookPage kind={bookKind} />
								</div>
							</QueryClientProvider>
						) : invoice ? (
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

/** Actual product draft modal, with no records loaded or saved. */
function BirDraftCapture() {
	const [form] = useState(() => ({
		...createSystemGeneratedBir2550QForm(),
		yearEndedYear: "2026",
		quarter: "fourth" as const,
		periodFrom: "2026-10-01",
		periodTo: "2026-12-31",
		taxpayerTin: "00000000000000",
		contactNumber: "00000000000",
		emailAddress: "books@example.test",
		rdoCode: "067",
		taxpayerName: "DEMONSTRATION COMPANY",
		registeredAddress: "LEGAZPI CITY, ALBAY",
		zipCode: "4500",
		vatableSales: "10000.00",
		vatableOutputTax: "1200.00",
		domesticPurchases: "5000.00",
		domesticPurchasesInputTax: "600.00",
		totalSalesForAllocation: "10000.00",
	}))
	const [preview, setPreview] = useState("")
	const [previewError, setPreviewError] = useState<string | null>(null)
	useEffect(() => {
		let active = true
		let objectUrl: string | undefined
		void fetch(BIR_2550Q_TEMPLATE_URL)
			.then(response => response.arrayBuffer())
			.then(template => buildFilledBir2550Q(form, template))
			.then(bytes => {
				if (!active) return
				objectUrl = URL.createObjectURL(pdf2550QBlobFromBytes(bytes))
				setPreview(objectUrl)
			})
			.catch(error => {
				if (active)
					setPreviewError(error instanceof Error ? error.message : "Unable to display demo draft.")
			})
		return () => {
			active = false
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [form])
	return (
		<Bir2550QFormModal
			open
			editing
			sourceGenerated
			readOnly
			downloadDisabled
			form={form}
			onFormChange={() => {}}
			onOpenChange={() => {}}
			onSave={() => {}}
			onDownload={() => {}}
			isGenerating={false}
			previewSource={preview}
			previewError={previewError}
		/>
	)
}
