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
import { Switch } from "@/core/components/ui/switch"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
} from "@/core/lib/bir-document-labels"
import { cn } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useReceiptTemplateQuery,
	useUpdateReceiptTemplateMutation,
	type ReceiptTemplateType,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"
import { env } from "@/env"

import { useSetupOnboardingMode } from "../components/setup-onboarding-context"

const defaultCompanyId = "quanby-company-demo"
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
	companyId: "quanby-company-demo",
	sellerRegisteredName: "ANNYEONG SEYOH & CO",
	sellerTradeName: "SANDBOX",
	sellerTin: "123-456-789-00000",
	sellerAddress:
		"4th Floor, Big Bldg. Sen. Miriam P. Defensor-Santiago Ave., Pinyahan, Quezon City 1000",
	sellerBranchCode: "00000",
	sellerSoftwareVersion: "Quanby POS + Accounting v1.0.0",
	branchId: "3",
	branchName: "Head Office",
	branchAddress:
		"4th Floor, Big Bldg. Sen. Miriam P. Defensor-Santiago Ave., Pinyahan, Quezon City 1000",
	terminalId: "4",
	terminalCode: "HO-POS-01",
	min: "MIN-HO-0001",
	serialNo: "SN-HO-0001",
	atpNo: "3AJU00000085822",
	ptuNo: "LLS10440224-00067",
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
	templateType: ReceiptTemplateType
): ReceiptPreviewData {
	const suppressVat = templateType !== "vat_invoice"
	return {
		...sampleReceipt,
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
	"border-slate-300 bg-white shadow-sm transition-colors placeholder:text-slate-400 hover:border-slate-400 focus-visible:border-slate-500 focus-visible:ring-slate-500/20 dark:border-slate-700 dark:bg-background"

const fieldLabelClass =
	"text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300"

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
				<div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</div>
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
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [companyId, setCompanyId] = useState(defaultCompanyId)
	const [template, setTemplate] = useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)
	const [templateType, setTemplateType] = useState<ReceiptTemplateType>("vat_invoice")
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(DEFAULT_RECEIPT_TEMPLATE))
	const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
	const [isUploadingLogo, setIsUploadingLogo] = useState(false)
	const canAccessPage = canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])
	const activeDocumentTitle = templateType === "payment_receipt" ? "Payment Receipt" : documentTitle
	const templateQuery = useReceiptTemplateQuery(
		companyId,
		!isPending && canAccessPage,
		templateType
	)
	const updateTemplateMutation = useUpdateReceiptTemplateMutation()
	const hasUnsavedChanges = useMemo(
		() => templateSnapshot(template) !== savedSnapshot,
		[template, savedSnapshot]
	)

	useEffect(() => {
		if (!templateQuery.data) return
		const loadedTemplate = {
			templateType: templateQuery.data.templateType,
			brandName: templateQuery.data.brandName,
			brandSubtitle: templateQuery.data.brandSubtitle,
			logoUrl: templateQuery.data.logoUrl,
			logoAlt: templateQuery.data.logoAlt,
			sellerRegisteredName: templateQuery.data.sellerRegisteredName,
			sellerTin: templateQuery.data.sellerTin,
			sellerAddress: templateQuery.data.sellerAddress,
			documentTitle,
			accentColor: templateQuery.data.accentColor,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
		}
		setTemplate(loadedTemplate)
		setSavedSnapshot(templateSnapshot(loadedTemplate))
		setTemplateType(templateQuery.data.templateType)
	}, [documentTitle, templateQuery.data])

	useEffect(() => {
		let cancelled = false
		fetch("/api/setup/issuing-scope", { cache: "no-store" })
			.then(response => (response.ok ? response.json() : null))
			.then(
				(
					data: { issuingScope?: string; documentTitle?: string; companyId?: string | null } | null
				) => {
					if (cancelled) return
					const nextTitle = data?.documentTitle ?? birDocumentTitleForScope(data?.issuingScope)
					setDocumentTitle(nextTitle)
					setTemplate(prev => ({ ...prev, documentTitle: nextTitle }))
					if (data?.companyId) setCompanyId(data.companyId)
				}
			)
			.catch(() => {
				if (!cancelled) setDocumentTitle(birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE))
			})
		return () => {
			cancelled = true
		}
	}, [])

	const pageTitle = birTemplateTitleForScope(documentTitle)
	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{ label: "Setup", href: "/accounting?category=setup" },
		{ label: pageTitle },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title={pageTitle}
				description={`Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`}
				breadcrumbs={breadcrumbs}
			>
				<div className="text-muted-foreground bg-card rounded-lg border p-6 text-sm">
					Loading...
				</div>
			</PsmsModulePage>
		)
	}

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

	function updateTemplate(patch: Partial<ReceiptTemplateSettings>) {
		setTemplate(prev => ({ ...prev, ...patch }))
	}

	function handleTemplateTypeChange(value: ReceiptTemplateType | null) {
		if (!value) return
		setTemplateType(value)
		setTemplate(prev => ({
			...prev,
			templateType: value,
			showVatBreakdown: value === "vat_invoice" ? prev.showVatBreakdown : false,
		}))
	}

	async function handleSave() {
		const savedTemplate = await updateTemplateMutation.mutateAsync({
			companyId,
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
		setTemplate(nextTemplate)
		setSavedSnapshot(templateSnapshot(nextTemplate))
		setTemplateType(savedTemplate.templateType)
	}

	async function handleOnboardingContinue() {
		if (hasUnsavedChanges) {
			await handleSave()
		}
		router.push("/accounting/opening-trial-balance")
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
			const response = await fetch(
				`${env.NEXT_PUBLIC_API_BASE_URL}/upload/single?folder=receipt-template-logos`,
				{
					method: "POST",
					body: formData,
					credentials: "include",
				}
			)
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

	async function handleReset() {
		const nextTemplate = {
			...DEFAULT_RECEIPT_TEMPLATE,
			templateType,
			documentTitle: activeDocumentTitle,
			showVatBreakdown: templateType === "vat_invoice",
		}
		await updateTemplateMutation.mutateAsync({
			companyId,
			...nextTemplate,
		})
		setTemplate(nextTemplate)
		setSavedSnapshot(templateSnapshot(nextTemplate))
	}

	return (
		<PsmsModulePage
			title={pageTitle}
			description={`Customize the ${documentTitle.toLowerCase()} document used by previews and exports.`}
			breadcrumbs={breadcrumbs}
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant="outline">Saved Template</Badge>
					{templateQuery.isFetching ? <Badge variant="outline">Loading</Badge> : null}
					{!hasUnsavedChanges && !templateQuery.isFetching ? (
						<Badge variant="default">Saved</Badge>
					) : null}
					{isOnboarding ? <Badge variant="outline">First login setup</Badge> : null}
				</div>
			}
		>
			<div className="grid gap-5 xl:grid-cols-[420px_minmax(0,1fr)]">
				<Card className="dark:bg-card border-slate-200 bg-white shadow-sm dark:border-slate-800">
					<CardHeader className="border-b border-slate-200 bg-slate-50/70 pb-4 dark:border-slate-800 dark:bg-slate-900/30">
						<div className="flex items-start justify-between gap-3">
							<div className="space-y-1">
								<CardTitle className="text-base">Template Settings</CardTitle>
								<CardDescription>Configure the saved layout used by this template.</CardDescription>
							</div>
							{hasUnsavedChanges ? (
								<Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">
									Unsaved
								</Badge>
							) : (
								<Badge variant="default">Saved</Badge>
							)}
						</div>
					</CardHeader>
					<CardContent className="space-y-6 p-4">
						<SettingsSection title="Document">
							<div className="grid gap-4 sm:grid-cols-2">
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-company">
										Company ID
									</Label>
									<Input
										id="receipt-company"
										className={fieldControlClass}
										value={companyId}
										onChange={event => {
											setCompanyId(event.target.value)
										}}
									/>
								</div>
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-title">
										Document Title
									</Label>
									<Input
										id="receipt-title"
										className={cn(fieldControlClass, "bg-slate-50 text-slate-700")}
										value={activeDocumentTitle}
										disabled
										readOnly
									/>
								</div>
							</div>
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-template-type">
									Template
								</Label>
								<Select value={templateType} onValueChange={handleTemplateTypeChange}>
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
						</SettingsSection>

						<Separator className="bg-slate-200 dark:bg-slate-800" />

						<SettingsSection title="Brand Assets">
							<div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/30">
								<div className="flex items-start gap-3">
									<div className="dark:bg-background flex h-16 w-16 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white p-2 shadow-sm dark:border-slate-700">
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
											className={cn(fieldControlClass, "file:text-slate-700")}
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
								<div className="space-y-2 sm:col-span-2">
									<Label className={fieldLabelClass} htmlFor="receipt-logo-url">
										Logo URL
									</Label>
									<Input
										id="receipt-logo-url"
										className={fieldControlClass}
										value={template.logoUrl}
										onChange={event => updateTemplate({ logoUrl: event.target.value })}
										placeholder="Uploaded S3 URL"
									/>
								</div>
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-logo-alt">
										Logo Alt Text
									</Label>
									<Input
										id="receipt-logo-alt"
										className={fieldControlClass}
										value={template.logoAlt}
										onChange={event => updateTemplate({ logoAlt: event.target.value })}
									/>
								</div>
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

						<Separator className="bg-slate-200 dark:bg-slate-800" />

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

						<Separator className="bg-slate-200 dark:bg-slate-800" />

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
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-footer">
									Footer Note
								</Label>
								<div className="dark:[&_[contenteditable]]:bg-background [&_.ProseMirror]:min-h-28 [&_[contenteditable]]:rounded-md [&_[contenteditable]]:border [&_[contenteditable]]:border-slate-300 [&_[contenteditable]]:bg-white [&_[contenteditable]]:shadow-sm dark:[&_[contenteditable]]:border-slate-700">
									<ReceiptTemplateEditor
										value={template.footerHtml}
										onChange={footerHtml => updateTemplate({ footerHtml })}
									/>
								</div>
							</div>
						</SettingsSection>

						<Separator className="bg-slate-200 dark:bg-slate-800" />

						<SettingsSection title="Display Options">
							<div className="grid gap-3">
								<div className="dark:bg-background flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800">
									<div>
										<div className="text-sm font-medium">Show VAT Breakdown</div>
										<div className="text-muted-foreground text-xs">
											VATable sales and output VAT
										</div>
									</div>
									<Switch
										checked={template.showVatBreakdown}
										disabled={templateType !== "vat_invoice"}
										onCheckedChange={checked => updateTemplate({ showVatBreakdown: checked })}
									/>
								</div>
								<div className="dark:bg-background flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800">
									<div>
										<div className="text-sm font-medium">Show Draft Badge</div>
										<div className="text-muted-foreground text-xs">Draft document indicator</div>
									</div>
									<Switch
										checked={template.showDraftBadge}
										onCheckedChange={checked => updateTemplate({ showDraftBadge: checked })}
									/>
								</div>
							</div>
						</SettingsSection>
					</CardContent>
					<CardFooter className="dark:bg-card/95 sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white/95 p-4 backdrop-blur dark:border-slate-800">
						<div className="text-muted-foreground text-xs">
							{templateQuery.isFetching
								? "Loading template..."
								: hasUnsavedChanges
									? "Unsaved changes"
									: "All changes saved"}
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={handleReset}
								disabled={updateTemplateMutation.isPending || !companyId.trim()}
								className="dark:bg-background border-slate-300 bg-white shadow-sm hover:bg-slate-50 dark:border-slate-700"
							>
								Reset
							</Button>
							<Button
								type="button"
								onClick={handleSave}
								disabled={
									updateTemplateMutation.isPending || !companyId.trim() || !hasUnsavedChanges
								}
								className="shadow-sm"
							>
								{updateTemplateMutation.isPending ? "Saving..." : "Save Template"}
							</Button>
						</div>
					</CardFooter>
				</Card>

				<section className="bg-accent rounded-lg border p-4">
					<div className="mb-3 flex items-center justify-between gap-3">
						<div>
							<div className="text-sm font-semibold">Live Preview</div>
							<div className="text-muted-foreground text-xs">
								This same {activeDocumentTitle.toLowerCase()} renders in sale previews and
								downloaded exports.
							</div>
						</div>
					</div>
					<ReceiptDocument
						receipt={sampleReceiptForTitle(activeDocumentTitle, companyId, templateType)}
						template={{ ...template, templateType, documentTitle: activeDocumentTitle }}
					/>
				</section>
			</div>
			{isOnboarding ? (
				<footer className="mt-5 flex flex-col-reverse gap-3 rounded-lg border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
					<Button
						type="button"
						variant="outline"
						onClick={() => router.push("/accounting/tax-configuration")}
						disabled={updateTemplateMutation.isPending}
					>
						Previous
					</Button>
					<Button
						type="button"
						onClick={handleOnboardingContinue}
						disabled={updateTemplateMutation.isPending || !companyId.trim()}
					>
						{updateTemplateMutation.isPending ? "Saving..." : "Save and Continue"}
					</Button>
				</footer>
			) : null}
		</PsmsModulePage>
	)
}
