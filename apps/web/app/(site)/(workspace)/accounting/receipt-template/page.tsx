"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Separator } from "@/core/components/ui/separator"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
	normalizeIssuingScope,
} from "@/core/lib/bir-document-labels"
import { companyDraftTemplateDefaults } from "@/core/lib/setup-progress"
import { cn, getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import {
	useReceiptTemplateQuery,
	useUpdateReceiptTemplateMutation,
	type ReceiptTemplateType,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"

import { SetupLoadingSkeleton } from "../components/setup-loading-skeleton"
import { SetupOnboardingShell } from "../components/setup-module-page"
import { useSetupOnboardingMode, useSetupProgress } from "../components/setup-onboarding-context"
import { SkipSetupStepButton } from "../components/setup-step-navigation"

const emptyTemplate: ReceiptTemplateSettings = {
	...DEFAULT_RECEIPT_TEMPLATE,
	brandName: "",
	brandSubtitle: "",
	logoUrl: "",
	logoAlt: "",
	sellerRegisteredName: "",
	sellerTin: "",
	sellerAddress: "",
}
const templateTypeOptions: { label: string; value: ReceiptTemplateType }[] = [
	{ label: "VAT Invoice", value: "vat_invoice" },
	{ label: "Non-VAT Invoice", value: "non_vat_invoice" },
	{ label: "VAT Invoice - VAT Exempt Sale", value: "vat_exempt_invoice" },
	{ label: "VAT Invoice - Zero-Rated Sale", value: "vat_zero_rated_invoice" },
	{ label: "Non-VAT Invoice - Mixed Sales Transaction", value: "non_vat_mixed_invoice" },
	{ label: "Payment Receipt", value: "payment_receipt" },
]

const sampleReceipt: ReceiptPreviewData = {
	documentNo: "5000001",
	documentLabel: "INVOICE",
	companyId: "",
	sellerRegisteredName: "",
	sellerTradeName: "",
	sellerTin: "",
	sellerAddress: "",
	sellerBranchCode: "00000",
	sellerSoftwareVersion: "Quanby POS + Accounting v1.0.0",
	branchId: "3",
	branchName: "Head Office",
	branchAddress: "",
	terminalId: "4",
	terminalCode: "HO-POS-01",
	min: "",
	serialNo: "",
	atpNo: "",
	ptuNo: "",
	dateIssued: "2024-02-23",
	approvedInclusiveSeries: "5000001 - 5000500 100X1LTS (3X)",
	customerName: "ABC Trading Corporation",
	customerTin: "123-456-789-000",
	customerAddress: "Makati City, Metro Manila",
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
	template: ReceiptTemplateSettings
): ReceiptPreviewData {
	const suppressVat = templateType !== "vat_invoice"
	return {
		...sampleReceipt,
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTradeName: template.brandName,
		sellerTin: template.sellerTin,
		sellerAddress: template.sellerAddress,
		isDraft: true,
		documentNo: templateType === "payment_receipt" ? "6000001" : "5000001",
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
							? "Payment for Invoice No. 5000001"
							: documentTitle === "Service Invoice"
								? "Professional Service Fee"
								: "Product / Service Line",
		vatableSales: suppressVat ? 0 : sampleReceipt.vatableSales,
		outputVat: suppressVat ? 0 : sampleReceipt.outputVat,
	}
}

function templateSnapshot(template: ReceiptTemplateSettings) {
	return JSON.stringify({
		brandName: template.brandName,
		templateType: template.templateType,
		brandSubtitle: template.brandSubtitle,
		logoUrl: template.logoUrl,
		logoAlt: template.logoAlt,
		sellerRegisteredName: template.sellerRegisteredName,
		sellerTin: template.sellerTin,
		sellerAddress: template.sellerAddress,
		documentTitle: template.documentTitle,
		accentColor: template.accentColor,
		footerHtml: template.footerHtml,
		showVatBreakdown: template.showVatBreakdown,
		showDraftBadge: template.showDraftBadge,
	})
}

const fieldControlClass =
	"border-input bg-background text-foreground shadow-sm transition-colors placeholder:text-muted-foreground hover:border-ring/60 focus-visible:border-ring focus-visible:ring-ring/20 disabled:bg-muted disabled:text-muted-foreground"

const fieldLabelClass = "text-muted-foreground text-xs font-semibold uppercase tracking-wide"

function SettingsSection({
	title,
	description,
	children,
}: {
	title: string
	description?: string
	children: ReactNode
}) {
	return (
		<div className="space-y-4">
			<div className="space-y-1">
				<div className="text-foreground text-sm font-semibold">{title}</div>
				{description ? (
					<div className="text-muted-foreground text-xs leading-relaxed">{description}</div>
				) : null}
			</div>
			<div className="grid gap-4">{children}</div>
		</div>
	)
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
	const [templateType, setTemplateType] = useState<ReceiptTemplateType>("vat_invoice")
	const [issuingScope, setIssuingScope] = useState(DEFAULT_ISSUING_SCOPE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(emptyTemplate))
	const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
	const [isUploadingLogo, setIsUploadingLogo] = useState(false)
	const canAccessPage = canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])
	const activeDocumentTitle = templateType === "payment_receipt" ? "Payment Receipt" : documentTitle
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
		const nextTitle =
			issuingScope === "goods_and_services"
				? templateQuery.data.documentTitle === "Service Invoice"
					? "Service Invoice"
					: "Sales Invoice"
				: birDocumentTitleForScope(issuingScope)
		setDocumentTitle(nextTitle)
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
			accentColor: templateQuery.data.accentColor,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
			...(!templateQuery.data.id ? companyDraftTemplateDefaults(companyDraft) : {}),
		}
		setTemplate(loadedTemplate)
		setSavedSnapshot(templateSnapshot(loadedTemplate))
		setHydratedTemplateKey(`${companyId}:${templateType}`)
		setTemplateType(templateQuery.data.templateType)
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
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{ label: "Setup", href: "/accounting?category=setup" },
		{ label: pageTitle },
	]

	if (isPending) return <SetupLoadingSkeleton variant="template" />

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
		if (!loadError) return <SetupLoadingSkeleton variant="template" />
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
		setTemplate(prev => ({ ...prev, ...patch }))
	}

	function handleTemplateTypeChange(value: ReceiptTemplateType | null) {
		if (!value || value === templateType) return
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
				sellerAddress: savedTemplate.sellerAddress,
				documentTitle: activeDocumentTitle,
				accentColor: savedTemplate.accentColor,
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
		router.refresh()
	}

	async function handleLogoUpload(file: File | undefined) {
		if (!file) return
		if (!file.type.startsWith("image/")) {
			setLogoUploadError("Upload an image file for the receipt logo.")
			return
		}

		setIsUploadingLogo(true)
		setLogoUploadError(null)
		try {
			const formData = new FormData()
			formData.append("file", file)
			const response = await fetch(`${getApiUrl()}/upload/single?folder=receipt-template-logos`, {
				method: "POST",
				body: formData,
				credentials: "include",
			})
			if (!response.ok) {
				let message = "Failed to upload receipt logo."
				try {
					const payload = (await response.json()) as {
						error?: { message?: string }
						message?: string
					}
					message = payload.error?.message || payload.message || message
				} catch {
					const text = await response.text().catch(() => "")
					message = text || message
				}
				throw new Error(message)
			}
			const result = (await response.json()) as { url?: string }
			if (!result.url) throw new Error("The upload response did not include a logo URL.")
			updateTemplate({
				logoUrl: result.url,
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
		setDocumentTitle(saved.documentTitle)
	}

	const templateBody = (
		<>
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
			<div className="grid gap-5 xl:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
				<Card className="border-border bg-card text-card-foreground min-w-0 shadow-sm">
					<CardHeader className="bg-muted/35 border-border border-b pb-4">
						<div className="flex items-start justify-between gap-3">
							<div className="space-y-1">
								<CardTitle className="text-base">Template Settings</CardTitle>
								<CardDescription>Configure the saved layout used by this template.</CardDescription>
							</div>
							{hasUnsavedChanges || !hasSavedTemplate ? (
								<Badge
									variant="outline"
									className="border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
								>
									Draft
								</Badge>
							) : (
								<Badge variant="default">Saved</Badge>
							)}
						</div>
					</CardHeader>
					<CardContent className="space-y-6 p-4">
						{companyError || templateQuery.isError ? (
							<p role="alert" className="text-destructive text-sm">
								{companyError ??
									"Unable to load this company template. Check that the company ID belongs to your account."}
							</p>
						) : null}
						<SettingsSection title="Document">
							<div className="grid gap-4 sm:grid-cols-2">
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-company">
										Company Name
									</Label>
									<Input
										id="receipt-company"
										className={fieldControlClass}
										value={companyName}
										readOnly
										placeholder="Company Profile not saved yet"
									/>
									<p className="text-muted-foreground text-xs">
										Your company name from the saved profile or current setup draft.
									</p>
								</div>
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-title">
										Document Title
									</Label>
									{issuingScope === "goods_and_services" && templateType !== "payment_receipt" ? (
										<select
											id="receipt-title"
											className={cn(fieldControlClass, "h-10 w-full")}
											value={documentTitle}
											onChange={event => {
												setDocumentTitle(event.target.value)
												updateTemplate({ documentTitle: event.target.value })
											}}
										>
											<option value="Sales Invoice">Sales Invoice</option>
											<option value="Service Invoice">Service Invoice</option>
										</select>
									) : (
										<Input
											id="receipt-title"
											className={fieldControlClass}
											value={activeDocumentTitle}
											readOnly
										/>
									)}
								</div>
							</div>
						</SettingsSection>

						<Separator />

						<SettingsSection title="Brand Assets">
							<div className="border-border bg-muted/35 rounded-lg border p-3">
								<div className="flex items-start gap-3">
									<div className="border-input bg-background flex h-16 w-16 shrink-0 items-center justify-center rounded-md border p-2 shadow-sm">
										{template.logoUrl ? (
											<img
												src={template.logoUrl}
												alt={template.logoAlt || "Receipt logo"}
												className="max-h-full max-w-full object-contain"
											/>
										) : (
											<span className="text-muted-foreground text-xs">Logo</span>
										)}
									</div>
									<div className="min-w-0 flex-1 space-y-2">
										<Label className={fieldLabelClass} htmlFor="receipt-logo-file">
											Logo Upload
										</Label>
										<Input
											id="receipt-logo-file"
											type="file"
											accept="image/*"
											className={cn(fieldControlClass, "file:text-foreground")}
											onChange={event => {
												void handleLogoUpload(event.target.files?.[0])
												event.target.value = ""
											}}
											disabled={isUploadingLogo}
										/>
										{isUploadingLogo ? (
											<Badge variant="outline">Uploading...</Badge>
										) : logoUploadError ? (
											<Badge variant="destructive">{logoUploadError}</Badge>
										) : null}
									</div>
								</div>
							</div>
							<div className="grid gap-4 sm:grid-cols-2">
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-brand">
										Brand Name
									</Label>
									<Input
										id="receipt-brand"
										className={fieldControlClass}
										value={template.brandName}
										onChange={event => updateTemplate({ brandName: event.target.value })}
									/>
								</div>
								<div className="space-y-2 sm:col-span-2">
									<Label className={fieldLabelClass} htmlFor="receipt-subtitle">
										Brand Subtitle
									</Label>
									<Input
										id="receipt-subtitle"
										className={fieldControlClass}
										value={template.brandSubtitle}
										onChange={event => updateTemplate({ brandSubtitle: event.target.value })}
									/>
								</div>
							</div>
						</SettingsSection>

						<Separator />

						<SettingsSection title="Seller Identity">
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-registered-name">
									Registered Name
								</Label>
								<Input
									id="receipt-registered-name"
									className={fieldControlClass}
									value={template.sellerRegisteredName}
									onChange={event => updateTemplate({ sellerRegisteredName: event.target.value })}
								/>
							</div>
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-seller-tin">
									{templateType === "non_vat_invoice" || templateType === "non_vat_mixed_invoice"
										? "NON-VAT REG TIN"
										: templateType === "payment_receipt"
											? "REG TIN"
											: "VAT REG TIN"}
								</Label>
								<Input
									id="receipt-seller-tin"
									className={fieldControlClass}
									value={template.sellerTin}
									onChange={event => updateTemplate({ sellerTin: event.target.value })}
								/>
							</div>
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-seller-address">
									Registered Address
								</Label>
								<Textarea
									id="receipt-seller-address"
									className={cn(fieldControlClass, "min-h-24 resize-y")}
									value={template.sellerAddress}
									onChange={event => updateTemplate({ sellerAddress: event.target.value })}
									rows={4}
								/>
							</div>
						</SettingsSection>

						<Separator />

						<SettingsSection title="Appearance">
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-accent">
									Accent Color
								</Label>
								<div className="grid grid-cols-[64px_1fr] gap-2">
									<Input
										id="receipt-accent"
										type="color"
										value={template.accentColor}
										onChange={event => updateTemplate({ accentColor: event.target.value })}
										className={cn(fieldControlClass, "h-10 w-16 cursor-pointer p-1")}
									/>
									<Input
										className={fieldControlClass}
										value={template.accentColor}
										onChange={event => updateTemplate({ accentColor: event.target.value })}
									/>
								</div>
							</div>
						</SettingsSection>
					</CardContent>
					<CardFooter className="bg-card/95 border-border sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t p-4 backdrop-blur">
						<div className="text-muted-foreground text-xs">
							{templateQuery.isFetching
								? "Loading template..."
								: !hasSavedTemplate
									? "Draft preview — not saved"
									: hasUnsavedChanges
										? "Unsaved changes"
										: "All changes saved"}
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={handleReset}
								disabled={
									isPreparingSave ||
									updateTemplateMutation.isPending ||
									!canSaveTemplate ||
									!hasUnsavedChanges
								}
								className="shadow-sm"
							>
								Discard Changes
							</Button>
							<Button
								type="button"
								onClick={handleSave}
								disabled={
									isPreparingSave ||
									updateTemplateMutation.isPending ||
									!canSaveTemplate ||
									(hasSavedTemplate && !hasUnsavedChanges)
								}
								className="shadow-sm"
							>
								{updateTemplateMutation.isPending ? "Saving..." : "Save Template"}
							</Button>
						</div>
					</CardFooter>
				</Card>

				<section className="border-border bg-muted/35 min-w-0 rounded-lg border p-4">
					<div className="mb-3 flex items-center justify-between gap-3">
						<div>
							<div className="text-sm font-semibold">Live Preview</div>
							<div className="text-muted-foreground text-xs">
								This same {activeDocumentTitle.toLowerCase()} renders in sale previews and
								downloaded exports.
							</div>
						</div>
					</div>
					<div className="mb-4 space-y-2">
						<Label className={fieldLabelClass} htmlFor="receipt-template-type">
							Template
						</Label>
						<Select
							items={templateTypeOptions}
							value={templateType}
							onValueChange={handleTemplateTypeChange}
						>
							<SelectTrigger
								id="receipt-template-type"
								className={cn(fieldControlClass, "h-10 w-full")}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{templateTypeOptions.map(option => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<ReceiptDocument
						className="qb-receipt-preview-fit w-full"
						receipt={sampleReceiptForTitle(activeDocumentTitle, companyId, templateType, template)}
						template={{ ...template, templateType, documentTitle: activeDocumentTitle }}
					/>
				</section>
			</div>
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
