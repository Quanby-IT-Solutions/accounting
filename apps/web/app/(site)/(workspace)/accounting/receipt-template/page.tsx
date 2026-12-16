"use client"

import { useEffect, useMemo, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"

import {
	BRAND_NAME,
	PRODUCT_IDENTITY,
	PRODUCT_VERSION_LABEL,
} from "@repo/contracts/product-identity"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	normalizeIssuingScope,
} from "@/core/lib/bir-document-labels"
import { companyDraftTemplateDefaults } from "@/core/lib/setup-progress"
import { authClient } from "@/services/better-auth/auth-client"
import { orpc } from "@/services/orpc/client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"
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
	isElectronicInvoice: true,
	documentNo: "000001",
	documentLabel: "INVOICE",
	companyId: "",
	sellerRegisteredName: "",
	sellerTradeName: "",
	sellerTin: "",
	sellerAddress: "",
	sellerBranchCode: "",
	sellerSoftwareVersion: PRODUCT_VERSION_LABEL,
	softwareIdentity: PRODUCT_IDENTITY,
	branchId: "",
	branchName: "",
	branchAddress: "",
	terminalId: "",
	terminalCode: "",
	min: "",
	serialNo: "",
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
	const sellerIsNonVat = template.sellerVatRegistrationType === "non_vat"
	const exempt = templateType === "vat_exempt_invoice"
	const zeroRated = !sellerIsNonVat && templateType === "vat_zero_rated_invoice"
	const mixedNonVat = sellerIsNonVat && templateType === "non_vat_mixed_invoice"
	const taxableVat = template.sellerVatRegistrationType === "vat" && !exempt && !zeroRated
	const vatAmount = taxableVat ? sampleReceipt.outputVat : 0
	const nonVatSales = sellerIsNonVat ? (exempt ? 0 : mixedNonVat ? 800 : 1600) : undefined
	const exemptSales = sellerIsNonVat ? (exempt ? 1600 : mixedNonVat ? 800 : 0) : undefined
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
		isElectronicInvoice: templateType !== "payment_receipt",
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTradeName: template.brandName,
		sellerTin: template.sellerTin,
		sellerVatRegistrationType: template.sellerVatRegistrationType,
		sellerAddress: template.sellerAddress,
		looseLeafPermitNo: matchingSeries?.looseLeafPermitNo ?? "",
		looseLeafPermitIssuedAt: matchingSeries?.looseLeafPermitNo
			? (matchingSeries.looseLeafPermitIssuedAt ?? "")
			: "",
		approvedInclusiveSeries: matchingSeries
			? `${String(matchingSeries.startNo).padStart(template.invoiceNumberDigits, "0")} to ${String(matchingSeries.endNo).padStart(template.invoiceNumberDigits, "0")}`
			: "",
		isDraft: true,
		documentNo: formatInvoiceNumber(1, template.invoiceNumberDigits),
		documentLabel: documentTitle.toUpperCase(),
		companyId,
		description:
			templateType === "vat_exempt_invoice"
				? "VAT-Exempt Retail Item"
				: templateType === "vat_zero_rated_invoice"
					? "Zero-Rated Retail Item"
					: templateType === "non_vat_mixed_invoice"
						? "Mixed Sales Transaction"
						: documentTitle === "Service Invoice"
							? "Professional Service Fee"
							: documentTitle === "Commercial Invoice"
								? "Commercial goods"
								: "Product / Service Line",
		taxTreatment: sellerIsNonVat
			? mixedNonVat
				? "mixed"
				: exempt
					? "vat_exempt"
					: "non_vat"
			: exempt
				? "vat_exempt"
				: zeroRated
					? "zero_rated"
					: taxableVat
						? "vatable"
						: undefined,
		vatableSales: taxableVat ? sampleReceipt.vatableSales : 0,
		vatExemptSales: !sellerIsNonVat && exempt ? 1600 : 0,
		vatZeroRatedSales: zeroRated ? 1600 : 0,
		nonVatSales,
		exemptSales,
		outputVat: vatAmount,
		totalSalesVatInclusive: 1600,
		lessVat: vatAmount,
		amountNetOfVat: taxableVat ? sampleReceipt.vatableSales : 1600,
		additionalVat: vatAmount,
		totalAmountDue: 1600,
		withholdingTax: 0,
		scPwdDiscount: 0,
		calculationComplete: true,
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

const receiptTemplateTypes: ReceiptTemplateType[] = [
	"vat_invoice",
	"non_vat_invoice",
	"vat_exempt_invoice",
	"vat_zero_rated_invoice",
	"non_vat_mixed_invoice",
]

/** Lay the entries typed earlier in setup over a loaded template, ignoring anything unexpected. */
function withTypedSettings(
	template: ReceiptTemplateSettings,
	typed: Record<string, unknown> | undefined
): ReceiptTemplateSettings {
	if (!typed) return template
	const known = template as Record<string, unknown>
	return {
		...template,
		...Object.fromEntries(
			Object.entries(typed).filter(
				([key, value]) =>
					key !== "templateType" && Object.hasOwn(known, key) && typeof value === typeof known[key]
			)
		),
	}
}

export default function ReceiptTemplatePage() {
	const { data: session, isPending } = authClient.useSession()
	const router = useRouter()
	const pathname = usePathname()
	const isOnboarding = useSetupOnboardingMode()
	const isInvoiceSetupView = pathname === "/accounting/invoice-setup" && !isOnboarding
	const setupProgress = useSetupProgress()
	const companyDraft = setupProgress.drafts.company
	const typedTemplate = isOnboarding ? setupProgress.typed?.template : undefined
	const [saveNumbering] = useState<{ current: (() => Promise<boolean>) | null }>(() => ({
		current: null,
	}))
	const [saveError, setSaveError] = useState<string | null>(null)
	const [isPreparingSave, setIsPreparingSave] = useState(false)
	const [isContinuing, setIsContinuing] = useState(false)
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [companyId, setCompanyId] = useState("")
	const [companyName, setCompanyName] = useState("")
	const [companyError, setCompanyError] = useState<string | null>(null)
	const [companyLoading, setCompanyLoading] = useState(true)
	const [loadAttempt, setLoadAttempt] = useState(0)
	const [hydratedTemplateKey, setHydratedTemplateKey] = useState("")
	const [template, setTemplate] = useState<ReceiptTemplateSettings>(emptyTemplate)
	const [footerSeries, setFooterSeries] = useState<InvoiceNumbering | null>(null)
	const [templateType, setTemplateType] = useState<ReceiptTemplateType>(
		() => receiptTemplateTypes.find(type => type === typedTemplate?.templateType) ?? "vat_invoice"
	)
	const [defaultFormatCompanyId, setDefaultFormatCompanyId] = useState("")
	const [issuingScope, setIssuingScope] = useState(DEFAULT_ISSUING_SCOPE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(emptyTemplate))
	const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
	const [isUploadingLogo, setIsUploadingLogo] = useState(false)
	const canAccessPage = canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])
	const activeDocumentTitle = documentTitle
	const readOnlySession = Boolean(
		session?.user &&
		"isReadOnlyWorkspace" in session.user &&
		session.user.isReadOnlyWorkspace === true
	)
	const workspace = useOptionalBranchWorkspaces()
	const matchesWorkspace = Boolean(companyId) && workspace?.identity.companyId === companyId
	const access = useQuery({
		...orpc.einvoiceFunctional.branchDirectory.queryOptions(),
		enabled: isInvoiceSetupView && matchesWorkspace && !readOnlySession,
		staleTime: 0,
	})
	const templateReadOnly =
		isInvoiceSetupView &&
		(readOnlySession ||
			!matchesWorkspace ||
			access.isError ||
			access.isFetching ||
			!access.data?.canWrite)
	const templateQuery = useReceiptTemplateQuery(
		companyId,
		!isPending && !companyLoading && canAccessPage,
		templateType
	)
	const updateTemplateMutation = useUpdateReceiptTemplateMutation()
	const templateHydrated =
		Boolean(companyId) && hydratedTemplateKey === `${companyId}:${templateType}`
	const numberDigits = templateHydrated ? template.invoiceNumberDigits : undefined
	const digitsChanged =
		(JSON.parse(savedSnapshot) as ReceiptTemplateSettings).invoiceNumberDigits !==
		template.invoiceNumberDigits
	// The length is company-wide, so every invoice range still in use must fit it.
	const openSeries = (access.data?.series ?? (footerSeries ? [footerSeries] : [])).filter(
		series => series.documentType.endsWith("_invoice") && series.nextNo <= series.endNo
	)
	const longestNext = Math.max(0, ...openSeries.map(series => series.nextNo))
	const longestEnd = Math.max(0, ...openSeries.map(series => series.endNo))
	const numberTooShort =
		String(longestNext).length > template.invoiceNumberDigits
			? `Your next invoice number is ${longestNext}, so choose at least ${String(longestNext).length} digits.`
			: null
	const numberLengthNote =
		numberTooShort ??
		(String(longestEnd).length > template.invoiceNumberDigits
			? `Your saved range ends at ${longestEnd}. With ${template.invoiceNumberDigits} digits, you can issue only up to ${"9".repeat(template.invoiceNumberDigits)}.`
			: null)
	const [templateSavedWithNumbers] = useState(() => ({ current: false }))
	const matchingTemplate = Boolean(
		templateQuery.data?.companyId === companyId && templateQuery.data?.templateType === templateType
	)
	const defaultFormatResolved =
		!isInvoiceSetupView || !companyId || defaultFormatCompanyId === companyId
	const hasSavedTemplate = Boolean(matchingTemplate && templateQuery.data?.id)
	const canSaveTemplate =
		!templateReadOnly &&
		!companyLoading &&
		defaultFormatResolved &&
		(!companyId ||
			(templateQuery.isSuccess &&
				!templateQuery.isFetching &&
				matchingTemplate &&
				hydratedTemplateKey === `${companyId}:${templateType}`))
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
			setIssuingScope(
				normalizeIssuingScope(
					isInvoiceSetupView ? data.issuingScope : companyDraft?.issuingScope || data.issuingScope
				)
			)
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
		if (
			templateQuery.data.companyId !== companyId ||
			templateQuery.data.templateType !== templateType
		)
			return
		if (hydratedTemplateKey === `${companyId}:${templateType}` && hasUnsavedChanges) {
			// Design edits are kept, but the VAT registration always follows the saved company profile.
			const { sellerVatRegistrationType } = templateQuery.data
			if (template.sellerVatRegistrationType !== sellerVatRegistrationType) {
				setTemplate(prev => ({ ...prev, sellerVatRegistrationType }))
				setSavedSnapshot(current =>
					templateSnapshot({ ...JSON.parse(current), sellerVatRegistrationType })
				)
			}
			return
		}
		if (isInvoiceSetupView && defaultFormatCompanyId !== companyId) {
			const defaultType =
				templateQuery.data.sellerVatRegistrationType === "non_vat"
					? "non_vat_invoice"
					: "vat_invoice"
			setDefaultFormatCompanyId(companyId)
			if (templateType !== defaultType) {
				setHydratedTemplateKey("")
				setTemplateType(defaultType)
				return
			}
		}
		const savedTitle = templateQuery.data.documentTitle
		const nextTitle = ["Sales Invoice", "Service Invoice", "Commercial Invoice"].includes(
			savedTitle
		)
			? savedTitle
			: issuingScope === "goods_and_services"
				? "Sales Invoice"
				: birDocumentTitleForScope(issuingScope)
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
			...(!templateQuery.data.id && !isInvoiceSetupView
				? companyDraftTemplateDefaults(companyDraft)
				: {}),
			// A saved company profile is authoritative, even before its first template is saved.
			sellerVatRegistrationType: templateQuery.data.sellerVatRegistrationType,
		}
		const draftTemplate = withTypedSettings(loadedTemplate, typedTemplate)
		setDocumentTitle(draftTemplate.documentTitle)
		setTemplate(draftTemplate)
		setSavedSnapshot(templateSnapshot(loadedTemplate))
		setHydratedTemplateKey(`${companyId}:${templateType}`)
		setTemplateType(templateQuery.data.templateType)
	}, [
		issuingScope,
		isInvoiceSetupView,
		defaultFormatCompanyId,
		companyId,
		templateType,
		companyLoading,
		templateQuery.data,
		templateQuery.isFetching,
		templateQuery.isError,
		hydratedTemplateKey,
		hasUnsavedChanges,
		template.sellerVatRegistrationType,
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
					const scope = normalizeIssuingScope(
						isInvoiceSetupView
							? data?.issuingScope
							: companyDraft?.issuingScope || data?.issuingScope
					)
					setIssuingScope(scope)
					const nextTitle =
						scope === "goods_and_services" ? "Sales Invoice" : birDocumentTitleForScope(scope)
					setDocumentTitle(nextTitle)
					setTemplate(prev => ({ ...prev, documentTitle: nextTitle }))
					setCompanyId(data?.companyId ?? "")
					setCompanyName(
						isInvoiceSetupView
							? data?.companyName || ""
							: companyDraft?.legalName || data?.companyName || ""
					)
					if (!data?.companyId) {
						// Show a draft preview without creating a company or a template on a read.
						const preview = {
							...emptyTemplate,
							...(isInvoiceSetupView ? {} : companyDraftTemplateDefaults(companyDraft)),
							documentTitle: nextTitle,
							templateType,
						}
						const draftPreview = withTypedSettings(preview, typedTemplate)
						setDocumentTitle(draftPreview.documentTitle)
						setTemplate(draftPreview)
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
	}, [isPending, session?.user?.id, loadAttempt, isInvoiceSetupView])

	const pageTitle = isInvoiceSetupView ? "Invoice Setup" : birTemplateTitleForScope(documentTitle)
	const pageDescription = isInvoiceSetupView
		? "Customize the invoice template and preview how it will print."
		: `Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: BRAND_NAME, href: "/accounting" },
		...(!isInvoiceSetupView ? [{ label: "Setup", href: "/accounting?category=setup" }] : []),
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
		(templateQuery.isError ? "Unable to load your company template. Please try again." : null) ||
		(companyId && templateQuery.data && !templateQuery.isFetching && !matchingTemplate
			? "The returned template does not match this company and invoice format. Please retry."
			: null)
	if (
		companyLoading ||
		loadError ||
		!defaultFormatResolved ||
		hydratedTemplateKey !== `${companyId}:${templateType}`
	) {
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
		if (templateReadOnly) return
		if (isOnboarding)
			setupProgress.keepTyped?.(
				"template",
				Object.fromEntries(
					Object.entries(patch).filter(
						(entry): entry is [string, string | number | boolean] => entry[1] !== undefined
					)
				)
			)
		setTemplate(prev => ({ ...prev, ...patch, accentColor: RECEIPT_TEMPLATE_ACCENT_COLOR }))
	}
	function handleDocumentTitleChange(value: string) {
		if (templateReadOnly) return
		setDocumentTitle(value)
	}

	function handleTemplateTypeChange(value: ReceiptTemplateType | null) {
		if (templateReadOnly || !value || value === templateType || value === "payment_receipt") return
		if (isOnboarding) setupProgress.keepTyped?.("template", { templateType: value })
		setHydratedTemplateKey(companyId ? "" : `:${value}`)
		setTemplateType(value)
		setTemplate(prev => ({
			...prev,
			templateType: value,
			showVatBreakdown: value === "vat_invoice" ? prev.showVatBreakdown : false,
		}))
	}

	async function handleSave() {
		if (!canSaveTemplate || isPreparingSave || updateTemplateMutation.isPending) return false
		if (!isValidInvoiceNumberDigits(template.invoiceNumberDigits)) {
			setSaveError("Choose an invoice number length between 6 and 12 digits.")
			return false
		}
		if (digitsChanged && numberTooShort) {
			setSaveError(numberTooShort)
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
			if (isOnboarding) setupProgress.clearTyped?.("template")
			setCompanyId(nextCompanyId)
			setHydratedTemplateKey(`${nextCompanyId}:${templateType}`)
			setTemplate(nextTemplate)
			setSavedSnapshot(templateSnapshot(nextTemplate))
			setTemplateType(savedTemplate.templateType)
			// The numbering forms read the saved length.
			if (digitsChanged) void access.refetch?.()
			await setupProgress.refresh()
			return true
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : "Unable to save this template.")
			return false
		} finally {
			setIsPreparingSave(false)
		}
	}

	/** A range is checked against the saved length, so a new length is saved before it. */
	async function saveChosenDigits() {
		if (!digitsChanged) return true
		templateSavedWithNumbers.current = await handleSave()
		return templateSavedWithNumbers.current
	}

	async function handleOnboardingContinue() {
		if (isContinuing) return
		setIsContinuing(true)
		try {
			setSaveError(null)
			templateSavedWithNumbers.current = false
			if (saveNumbering.current) {
				if (!(await saveNumbering.current())) return
			} else if (typedNumbering && !footerSeries) {
				setSaveError("Invoice numbering is still loading. Please try again in a moment.")
				return
			}
			if (
				!templateSavedWithNumbers.current &&
				(hasUnsavedChanges || !hasSavedTemplate) &&
				!(await handleSave())
			)
				return
			await setupProgress.finishOnboarding()
			router.push("/accounting/sales-invoice")
			router.refresh()
		} catch (error) {
			setSaveError(error instanceof Error ? error.message : "Unable to finish invoice setup.")
		} finally {
			setIsContinuing(false)
		}
	}

	async function handleLogoUpload(file: File | undefined) {
		if (templateReadOnly || !file) return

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
		if (templateReadOnly) return
		if (isOnboarding) setupProgress.clearTyped?.("template")
		const saved = JSON.parse(savedSnapshot) as ReceiptTemplateSettings
		setTemplate(saved)
		setDocumentTitle(saved.documentTitle)
	}

	const numberingType =
		activeDocumentTitle === "Service Invoice"
			? "service_invoice"
			: activeDocumentTitle === "Commercial Invoice"
				? "commercial_invoice"
				: "sales_invoice"
	const numberingForm = `numbering:${numberingType}`
	const typedNumbering = isOnboarding ? setupProgress.typed?.[numberingForm] : undefined

	// Company Profile entries are kept while typing, so one can differ from what is saved.
	const typedRegistration = isOnboarding
		? setupProgress.typed?.company?.businessTaxRegime
		: undefined
	const unsavedRegistration =
		(typedRegistration === "Non-VAT" && template.sellerVatRegistrationType !== "non_vat") ||
		(typedRegistration === "VAT registered" && template.sellerVatRegistrationType !== "vat")
			? typedRegistration
			: null

	const templateBody = (
		<>
			{isInvoiceSetupView && matchesWorkspace && !readOnlySession && access.isError ? (
				<p role="alert" className="mb-4 text-sm">
					Template edit access could not be verified.{" "}
					<button type="button" className="underline" onClick={() => void access.refetch()}>
						Try again
					</button>
				</p>
			) : null}
			{!hasSavedTemplate ? (
				<p className="text-muted-foreground mb-5 text-sm">
					This is an unsaved template preview, filled in from your company details. Check it, or
					skip this step and return later.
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
				mode="invoice"
				hasSavedTemplate={hasSavedTemplate}
				hasUnsavedChanges={hasUnsavedChanges}
				isFetching={templateQuery.isFetching}
				isPreparingSave={isPreparingSave}
				isSaving={updateTemplateMutation.isPending}
				canSaveTemplate={canSaveTemplate}
				readOnly={templateReadOnly}
				saveIsSecondary={isOnboarding}
				draftKept={Boolean(typedTemplate)}
				unsavedRegistration={unsavedRegistration}
				numberLengthNote={numberLengthNote}
				isUploadingLogo={isUploadingLogo}
				logoUploadError={logoUploadError}
				error={
					companyError ??
					(templateQuery.isError
						? "Unable to load this company template. Check that the company ID belongs to your account."
						: null)
				}
				onTemplateChange={updateTemplate}
				onDocumentTitleChange={handleDocumentTitleChange}
				onTemplateTypeChange={handleTemplateTypeChange}
				onLogoUpload={handleLogoUpload}
				onReset={handleReset}
				onSave={handleSave}
			/>
			{companyId && !isInvoiceSetupView ? (
				<InvoiceFooterSettings
					key={`${companyId}:${activeDocumentTitle}`}
					companyId={companyId}
					documentType={numberingType}
					canConfigure={canAccessPage}
					onSeriesChange={setFooterSeries}
					digits={numberDigits}
					saveDigits={saveChosenDigits}
					{...(isOnboarding
						? {
								rangeOnly: true,
								draft: typedNumbering,
								onDraftChange: values => setupProgress.keepTyped?.(numberingForm, values),
								saveRef: saveNumbering,
							}
						: {})}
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
						disabled={
							isContinuing ||
							isPreparingSave ||
							updateTemplateMutation.isPending ||
							!canSaveTemplate
						}
					>
						{isContinuing || updateTemplateMutation.isPending
							? "Saving..."
							: "Save and Open Invoices"}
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
			description={pageDescription}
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
