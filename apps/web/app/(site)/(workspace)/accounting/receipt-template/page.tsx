"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	normalizeIssuingScope,
} from "@/core/lib/bir-document-labels"
import { companyDraftTemplateDefaults } from "@/core/lib/setup-progress"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { uploadCompanyLogo } from "@/features/company-profile/api/upload-company-logo"
import {
	useReceiptTemplateQuery,
	useUpdateReceiptTemplateMutation,
	type ReceiptTemplateType,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { InvoiceFooterSettings } from "@/features/sales-invoice-official-receipt/components/invoice-series-setup"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import type { InvoiceNumbering } from "@/features/sales-invoice-official-receipt/lib/invoice-numbering"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	formatInvoiceNumber,
	isValidInvoiceNumberDigits,
	normalizePaymentReceiptTitle,
	RECEIPT_TEMPLATE_ACCENT_COLOR,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"

import { SetupLoadingSkeleton } from "../components/setup-loading-skeleton"
import { SetupOnboardingShell } from "../components/setup-module-page"
import { useSetupOnboardingMode, useSetupProgress } from "../components/setup-onboarding-context"
import { SkipSetupStepButton } from "../components/setup-step-navigation"

const emptyTemplate: ReceiptTemplateSettings = {
	...DEFAULT_RECEIPT_TEMPLATE,
	accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
	brandName: "",
	brandSubtitle: "",
	logoUrl: "",
	logoAlt: "",
	sellerRegisteredName: "",
	sellerTin: "",
	sellerAddress: "",
}
const sampleReceipt: ReceiptPreviewData = {
	documentNo: "000001",
	documentLabel: "INVOICE",
	companyId: "",
	sellerRegisteredName: "",
	sellerTradeName: "",
	sellerTin: "",
	sellerAddress: "",
	sellerBranchCode: "00000",
	sellerSoftwareVersion: "Quanby Computerized Accounting System v1.0.0",
	branchId: "",
	branchName: "Branch name",
	branchAddress: "",
	terminalId: "",
	terminalCode: "",
	min: "",
	serialNo: "",
	atpNo: "",
	ptuNo: "",
	dateIssued: "",
	approvedInclusiveSeries: "",
	customerName: "Customer name",
	customerTin: "",
	customerAddress: "Customer address",
	transactionDate: "2026-06-15",
	salesType: "credit",
	description: "VATable Retail Item",
	quantity: 1,
	unitPrice: 1600,
	grossAmount: 1600,
	discountAmount: 0,
	vatableSales: 1428.57,
	outputVat: 171.43,
	netAmount: 1600,
}

function sampleReceiptForTitle(
	documentTitle: string,
	companyId: string,
	templateType: ReceiptTemplateType,
	template: ReceiptTemplateSettings,
	series: InvoiceNumbering | null
): ReceiptPreviewData {
	const suppressVat =
		template.sellerVatRegistrationType === "non_vat" || templateType !== "vat_invoice"
	const documentType =
		documentTitle === "Service Invoice"
			? "service_invoice"
			: documentTitle === "Commercial Invoice"
				? "commercial_invoice"
				: "sales_invoice"
	const matchingSeries =
		series?.companyId === companyId && series.documentType === documentType ? series : null
	return {
		...sampleReceipt,
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTradeName: template.brandName,
		sellerTin: template.sellerTin,
		sellerVatRegistrationType: template.sellerVatRegistrationType,
		sellerAddress: template.sellerAddress,
		atpNo: matchingSeries?.atpNo ?? "",
		atpIssuedAt: matchingSeries?.atpNo ? (matchingSeries.atpIssuedAt ?? "") : "",
		looseLeafPermitNo: matchingSeries?.looseLeafPermitNo ?? "",
		looseLeafPermitIssuedAt: matchingSeries?.looseLeafPermitNo
			? (matchingSeries.looseLeafPermitIssuedAt ?? "")
			: "",
		approvedInclusiveSeries: matchingSeries
			? `${String(matchingSeries.startNo).padStart(template.invoiceNumberDigits, "0")} to ${String(matchingSeries.endNo).padStart(template.invoiceNumberDigits, "0")}`
			: "",
		isDraft: true,
		documentNo:
			templateType === "payment_receipt"
				? "6000001"
				: formatInvoiceNumber(1, template.invoiceNumberDigits),
		documentLabel: documentTitle.toUpperCase(),
		companyId,
		salesType: templateType === "payment_receipt" ? "cash" : sampleReceipt.salesType,
		description:
			templateType === "vat_exempt_invoice"
				? "VAT-Exempt Retail Item"
				: templateType === "vat_zero_rated_invoice"
					? "Zero-Rated Retail Item"
					: templateType === "non_vat_mixed_invoice"
						? "Mixed Sales Transaction"
						: templateType === "payment_receipt"
							? `Payment for Invoice No. ${formatInvoiceNumber(1, template.invoiceNumberDigits)}`
							: documentTitle === "Service Invoice"
								? "Professional Service Fee"
								: documentTitle === "Commercial Invoice"
									? "Commercial goods"
									: "Product / Service Line",
		vatableSales: suppressVat ? 0 : sampleReceipt.vatableSales,
		outputVat: suppressVat ? 0 : sampleReceipt.outputVat,
	}
}

function templateSnapshot(template: ReceiptTemplateSettings) {
	return JSON.stringify({
		sellerVatRegistrationType: template.sellerVatRegistrationType,
		brandName: template.brandName,
		templateType: template.templateType,
		brandSubtitle: template.brandSubtitle,
		logoUrl: template.logoUrl,
		logoAlt: template.logoAlt,
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTin: template.sellerTin,
		sellerAddress: template.sellerAddress,
		documentTitle: template.documentTitle,
		invoiceNumberDigits: template.invoiceNumberDigits,
		accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
		footerHtml: template.footerHtml,
		showVatBreakdown: template.showVatBreakdown,
		showDraftBadge: template.showDraftBadge,
	})
}

export default function ReceiptTemplatePage() {
	const { data: session, isPending } = authClient.useSession()
	const router = useRouter()
	const isOnboarding = useSetupOnboardingMode()
	const setupProgress = useSetupProgress()
	const companyDraft = setupProgress.drafts.company
	const [saveError, setSaveError] = useState<string | null>(null)
	const [isPreparingSave, setIsPreparingSave] = useState(false)
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [companyId, setCompanyId] = useState("")
	const [companyName, setCompanyName] = useState("")
	const [companyError, setCompanyError] = useState<string | null>(null)
	const [companyLoading, setCompanyLoading] = useState(true)
	const [loadAttempt, setLoadAttempt] = useState(0)
	const [hydratedTemplateKey, setHydratedTemplateKey] = useState("")
	const [template, setTemplate] = useState<ReceiptTemplateSettings>(emptyTemplate)
	const [footerSeries, setFooterSeries] = useState<InvoiceNumbering | null>(null)
	const [templateType, setTemplateType] = useState<ReceiptTemplateType>("vat_invoice")
	const [invoiceTemplateType, setInvoiceTemplateType] = useState<ReceiptTemplateType>("vat_invoice")
	const [editorTab, setEditorTab] = useState<"invoice" | "payment">("invoice")
	const [issuingScope, setIssuingScope] = useState(DEFAULT_ISSUING_SCOPE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [paymentDocumentTitle, setPaymentDocumentTitle] = useState("Official Receipt")
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(emptyTemplate))
	const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
	const [isUploadingLogo, setIsUploadingLogo] = useState(false)
	const canAccessPage = canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])
	const activeDocumentTitle =
		editorTab === "payment" ? normalizePaymentReceiptTitle(paymentDocumentTitle) : documentTitle
	const templateQuery = useReceiptTemplateQuery(
		companyId,
		!isPending && !companyLoading && canAccessPage,
		templateType
	)
	const updateTemplateMutation = useUpdateReceiptTemplateMutation()
	const hasSavedTemplate = Boolean(templateQuery.data?.id)
	const canSaveTemplate =
		!companyLoading && (!companyId || (templateQuery.isSuccess && !templateQuery.isFetching))
	const hasUnsavedChanges = useMemo(
		() => templateSnapshot(template) !== savedSnapshot,
		[template, savedSnapshot]
	)
	useRealtimeRefresh(
		async () => {
			const response = await fetch("/api/setup/issuing-scope", { cache: "no-store" })
			if (!response.ok) throw new Error("Unable to refresh company invoice settings.")
			const data = (await response.json()) as {
				companyId?: string | null
				companyName?: string
				issuingScope?: string
			}
			setIssuingScope(normalizeIssuingScope(companyDraft?.issuingScope || data.issuingScope))
			setCompanyId(data.companyId ?? "")
			setCompanyName(data.companyName ?? "")
		},
		{
			enabled:
				!isPending &&
				!companyLoading &&
				!hasUnsavedChanges &&
				!isUploadingLogo &&
				!updateTemplateMutation.isPending,
		}
	)

	useEffect(() => {
		if (!templateQuery.data || companyLoading || templateQuery.isFetching || templateQuery.isError)
			return
		if (hydratedTemplateKey === `${companyId}:${templateType}` && hasUnsavedChanges) return
		if (
			templateQuery.data.companyId !== companyId ||
			templateQuery.data.templateType !== templateType
		)
			return
		const savedTitle = templateQuery.data.documentTitle
		const nextTitle =
			templateQuery.data.templateType === "payment_receipt"
				? savedTitle.trim().toLowerCase() === "collection receipt"
					? "Collection Receipt"
					: "Official Receipt"
				: ["Sales Invoice", "Service Invoice", "Commercial Invoice"].includes(savedTitle)
					? savedTitle
					: issuingScope === "goods_and_services"
						? "Sales Invoice"
						: birDocumentTitleForScope(issuingScope)
		if (templateQuery.data.templateType === "payment_receipt") setPaymentDocumentTitle(nextTitle)
		else setDocumentTitle(nextTitle)
		const loadedTemplate = {
			templateType: templateQuery.data.templateType,
			brandName: templateQuery.data.brandName,
			brandSubtitle: templateQuery.data.brandSubtitle,
			logoUrl: templateQuery.data.logoUrl,
			logoAlt: templateQuery.data.logoAlt,
			sellerRegisteredName: templateQuery.data.sellerRegisteredName,
			sellerTin: templateQuery.data.sellerTin,
			sellerAddress: templateQuery.data.sellerAddress,
			documentTitle: nextTitle,
			invoiceNumberDigits: templateQuery.data.invoiceNumberDigits,
			accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
			...(!templateQuery.data.id ? companyDraftTemplateDefaults(companyDraft) : {}),
			// A saved company profile is authoritative, even before its first template is saved.
			sellerVatRegistrationType: templateQuery.data.sellerVatRegistrationType,
		}
		setTemplate(loadedTemplate)
		setSavedSnapshot(templateSnapshot(loadedTemplate))
		setHydratedTemplateKey(`${companyId}:${templateType}`)
		setTemplateType(templateQuery.data.templateType)
		if (templateQuery.data.templateType !== "payment_receipt")
			setInvoiceTemplateType(templateQuery.data.templateType)
	}, [
		issuingScope,
		companyId,
		templateType,
		companyLoading,
		templateQuery.data,
		templateQuery.isFetching,
		templateQuery.isError,
		hydratedTemplateKey,
		hasUnsavedChanges,
	])

	useEffect(() => {
		if (isPending || !session?.user?.id) return
		let cancelled = false
		setCompanyLoading(true)
		setCompanyError(null)
		setHydratedTemplateKey("")
		fetch("/api/setup/issuing-scope", { cache: "no-store" })
			.then(response => {
				if (!response.ok) throw new Error("Unable to load company")
				return response.json()
			})
			.then(
				(
					data: {
						issuingScope?: string
						documentTitle?: string
						companyId?: string | null
						companyName?: string
					} | null
				) => {
					if (cancelled) return
					const scope = normalizeIssuingScope(companyDraft?.issuingScope || data?.issuingScope)
					setIssuingScope(scope)
					const nextTitle =
						scope === "goods_and_services" ? "Sales Invoice" : birDocumentTitleForScope(scope)
					setDocumentTitle(nextTitle)
					setTemplate(prev => ({ ...prev, documentTitle: nextTitle }))
					setCompanyId(data?.companyId ?? "")
					setCompanyName(companyDraft?.legalName || data?.companyName || "")
					if (!data?.companyId) {
						// Show a draft preview without creating a company or a template on a read.
						const preview = {
							...emptyTemplate,
							...companyDraftTemplateDefaults(companyDraft),
							documentTitle: nextTitle,
							templateType,
						}
						setTemplate(preview)
						setSavedSnapshot(templateSnapshot(preview))
						setHydratedTemplateKey(`:${templateType}`)
					}
				}
			)
			.catch(() => {
				if (!cancelled) setCompanyError("Unable to load your company. Please reload and try again.")
			})
			.finally(() => {
				if (!cancelled) setCompanyLoading(false)
			})
		return () => {
			cancelled = true
		}
	}, [isPending, session?.user?.id, loadAttempt])

	const pageTitle = birTemplateTitleForScope(documentTitle)
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby Computerized Accounting System", href: "/accounting" },
		{ label: "Setup", href: "/accounting?category=setup" },
		{ label: pageTitle },
	]

	if (isPending)
		return (
			<SetupLoadingSkeleton
				variant="template"
				mode={isOnboarding ? "onboarding" : "workspace"}
				title={pageTitle}
				breadcrumbs={breadcrumbs}
			/>
		)

	if (!canAccessPage) {
		return (
			<PsmsModulePage
				title={pageTitle}
				description={`Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-card rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const loadError =
		companyError ||
		(templateQuery.isError ? "Unable to load your company template. Please try again." : null)
	if (companyLoading || loadError || hydratedTemplateKey !== `${companyId}:${templateType}`) {
		if (!loadError)
			return (
				<SetupLoadingSkeleton
					variant="template"
					mode={isOnboarding ? "onboarding" : "workspace"}
					title={pageTitle}
					breadcrumbs={breadcrumbs}
				/>
			)
		const content = (
			<div
				className="bg-card space-y-3 rounded-lg border p-6"
				role={loadError ? "alert" : "status"}
			>
				<p>{loadError || "Loading your company template…"}</p>
				{loadError ? (
					<Button
						onClick={() => {
							setHydratedTemplateKey("")
							if (companyError) setLoadAttempt(attempt => attempt + 1)
							else void templateQuery.refetch()
						}}
					>
						Retry
					</Button>
				) : null}
			</div>
		)
		return isOnboarding ? (
			<SetupOnboardingShell
				title={pageTitle}
				description="Customize your company's invoice template."
				maxWidth="max-w-7xl"
				busy={isPreparingSave || updateTemplateMutation.isPending || isUploadingLogo}
			>
				<div className="p-5 md:p-7">{content}</div>
			</SetupOnboardingShell>
		) : (
			<PsmsModulePage
				title={pageTitle}
				description="Customize your company's invoice template."
				breadcrumbs={breadcrumbs}
			>
				{content}
			</PsmsModulePage>
		)
	}

	function updateTemplate(patch: Partial<ReceiptTemplateSettings>) {
		setTemplate(prev => ({ ...prev, ...patch, accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR }))
	}

	function handleTemplateTypeChange(value: ReceiptTemplateType | null) {
		if (!value || value === templateType || value === "payment_receipt") return
		setInvoiceTemplateType(value)
		setHydratedTemplateKey(companyId ? "" : `:${value}`)
		setTemplateType(value)
		setTemplate(prev => ({
			...prev,
			templateType: value,
			showVatBreakdown: value === "vat_invoice" ? prev.showVatBreakdown : false,
		}))
	}

	function handleEditorTabChange(value: unknown) {
		const next = value === "payment" ? "payment" : value === "invoice" ? "invoice" : null
		if (!next || next === editorTab) return
		const nextType = next === "payment" ? "payment_receipt" : invoiceTemplateType
		setEditorTab(next)
		setHydratedTemplateKey(companyId ? "" : `:${nextType}`)
		setTemplateType(nextType)
		setTemplate(prev => ({
			...prev,
			templateType: nextType,
			showVatBreakdown: nextType === "vat_invoice" ? prev.showVatBreakdown : false,
		}))
	}

	async function handleSave() {
		if (!canSaveTemplate || isPreparingSave || updateTemplateMutation.isPending) return false
		if (!isValidInvoiceNumberDigits(template.invoiceNumberDigits)) {
			setSaveError("Choose an invoice number length between 6 and 12 digits.")
			return false
		}
		if (!template.brandName.trim()) {
			setSaveError(
				"Enter the company or brand name to save this template. You can also skip this step."
			)
			return false
		}
		setSaveError(null)
		setIsPreparingSave(true)
		try {
			const nextCompanyId = companyId || (await setupProgress.skipStep("company")).companyId
			if (!nextCompanyId)
				throw new Error("Unable to create your company workspace. Please try again.")
			const savedTemplate = await updateTemplateMutation.mutateAsync({
				companyId: nextCompanyId,
				...template,
				accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
				templateType,
				documentTitle: activeDocumentTitle,
			})
			const nextTemplate = {
				templateType: savedTemplate.templateType,
				brandName: savedTemplate.brandName,
				brandSubtitle: savedTemplate.brandSubtitle,
				logoUrl: savedTemplate.logoUrl,
				logoAlt: savedTemplate.logoAlt,
				sellerRegisteredName: savedTemplate.sellerRegisteredName,
				sellerTin: savedTemplate.sellerTin,
				sellerVatRegistrationType: savedTemplate.sellerVatRegistrationType,
				sellerAddress: savedTemplate.sellerAddress,
				documentTitle: activeDocumentTitle,
				accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR,
				invoiceNumberDigits: savedTemplate.invoiceNumberDigits,
				footerHtml: savedTemplate.footerHtml,
				showVatBreakdown: savedTemplate.showVatBreakdown,
				showDraftBadge: savedTemplate.showDraftBadge,
			}
			setCompanyId(nextCompanyId)
			setHydratedTemplateKey(`${nextCompanyId}:${templateType}`)
			setTemplate(nextTemplate)
			setSavedSnapshot(templateSnapshot(nextTemplate))
			setTemplateType(savedTemplate.templateType)
			await setupProgress.refresh()
			return true
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : "Unable to save this template.")
			return false
		} finally {
			setIsPreparingSave(false)
		}
	}

	async function handleOnboardingContinue() {
		if ((hasUnsavedChanges || !hasSavedTemplate) && !(await handleSave())) return
		router.push("/accounting/opening-trial-balance")
	}

	async function handleLogoUpload(file: File | undefined) {
		if (!file) return

		setIsUploadingLogo(true)
		setLogoUploadError(null)
		try {
			const url = await uploadCompanyLogo(file, {
				folder: "receipt-template-logos",
				prepareCompany: !companyId,
			})
			updateTemplate({
				logoUrl: url,
				logoAlt: template.logoAlt || file.name.replace(/\.[^.]+$/, ""),
			})
		} catch (error) {
			setLogoUploadError(error instanceof Error ? error.message : "Failed to upload receipt logo.")
		} finally {
			setIsUploadingLogo(false)
		}
	}

	function handleReset() {
		const saved = JSON.parse(savedSnapshot) as ReceiptTemplateSettings
		setTemplate(saved)
		if (editorTab === "payment")
			setPaymentDocumentTitle(normalizePaymentReceiptTitle(saved.documentTitle))
		else setDocumentTitle(saved.documentTitle)
	}

	const templateBody = (
		<>
			<Tabs value={editorTab} onValueChange={handleEditorTabChange} className="mb-5">
				<TabsList className="grid h-auto w-full grid-cols-2 sm:w-fit">
					<TabsTrigger value="invoice" className="min-h-9 whitespace-normal px-3">
						Invoice Templates
					</TabsTrigger>
					<TabsTrigger value="payment" className="min-h-9 whitespace-normal px-3">
						Payment Receipt Templates
					</TabsTrigger>
				</TabsList>
			</Tabs>
			{!hasSavedTemplate ? (
				<p className="bg-muted/50 mb-4 rounded-lg border p-3 text-sm">
					This is an unsaved template preview. Company details come from your saved profile or the
					draft you entered during setup. You can customize this template now or skip it and return
					later.
				</p>
			) : null}
			{saveError ? (
				<p role="alert" className="text-destructive mb-4 text-sm">
					{saveError}
				</p>
			) : null}
			<ReceiptTemplateEditor
				template={template}
				receipt={sampleReceiptForTitle(
					activeDocumentTitle,
					companyId,
					templateType,
					template,
					footerSeries
				)}
				companyName={companyName}
				issuingScope={issuingScope}
				documentTitle={documentTitle}
				activeDocumentTitle={activeDocumentTitle}
				templateType={templateType}
				mode={editorTab}
				hasSavedTemplate={hasSavedTemplate}
				hasUnsavedChanges={hasUnsavedChanges}
				isFetching={templateQuery.isFetching}
				isPreparingSave={isPreparingSave}
				isSaving={updateTemplateMutation.isPending}
				canSaveTemplate={canSaveTemplate}
				isUploadingLogo={isUploadingLogo}
				logoUploadError={logoUploadError}
				error={
					companyError ??
					(templateQuery.isError
						? "Unable to load this company template. Check that the company ID belongs to your account."
						: null)
				}
				onTemplateChange={updateTemplate}
				onDocumentTitleChange={title =>
					editorTab === "payment" ? setPaymentDocumentTitle(title) : setDocumentTitle(title)
				}
				onTemplateTypeChange={handleTemplateTypeChange}
				onLogoUpload={handleLogoUpload}
				onReset={handleReset}
				onSave={handleSave}
			/>
			{companyId && templateType !== "payment_receipt" ? (
				<InvoiceFooterSettings
					key={`${companyId}:${activeDocumentTitle}`}
					companyId={companyId}
					documentType={
						activeDocumentTitle === "Service Invoice"
							? "service_invoice"
							: activeDocumentTitle === "Commercial Invoice"
								? "commercial_invoice"
								: "sales_invoice"
					}
					canConfigure={canAccessPage}
					onSeriesChange={setFooterSeries}
				/>
			) : null}
			{isOnboarding ? (
				<footer className="border-border bg-card mt-5 flex flex-col-reverse gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
					<Button
						type="button"
						variant="outline"
						onClick={() => router.push("/accounting/tax-configuration")}
						disabled={isPreparingSave || updateTemplateMutation.isPending || isUploadingLogo}
					>
						Previous
					</Button>
					<SkipSetupStepButton
						step="template"
						disabled={isPreparingSave || updateTemplateMutation.isPending || isUploadingLogo}
					/>
					<Button
						type="button"
						onClick={handleOnboardingContinue}
						disabled={isPreparingSave || updateTemplateMutation.isPending || !canSaveTemplate}
					>
						{updateTemplateMutation.isPending ? "Saving..." : "Save and Continue"}
					</Button>
				</footer>
			) : null}
		</>
	)

	if (isOnboarding) {
		return (
			<SetupOnboardingShell
				title={pageTitle}
				description={`Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`}
				maxWidth="max-w-7xl"
				busy={isPreparingSave || updateTemplateMutation.isPending || isUploadingLogo}
			>
				<div className="p-5 md:p-7">{templateBody}</div>
			</SetupOnboardingShell>
		)
	}

	return (
		<PsmsModulePage
			title={pageTitle}
			description={`Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="outline">
						{hasSavedTemplate ? "Saved Template" : "Template Preview"}
					</Badge>
					{templateQuery.isFetching ? <Badge variant="outline">Loading</Badge> : null}
					{hasSavedTemplate && !hasUnsavedChanges && !templateQuery.isFetching ? (
						<Badge variant="default">Saved</Badge>
					) : null}
				</div>
			}
		>
			{templateBody}
		</PsmsModulePage>
	)
}
