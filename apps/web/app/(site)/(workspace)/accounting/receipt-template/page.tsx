"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Switch } from "@/core/components/ui/switch"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import {
	birDocumentTitleForScope,
	birTemplateTitleForScope,
	DEFAULT_ISSUING_SCOPE,
} from "@/core/lib/bir-document-labels"
import { authClient } from "@/services/better-auth/auth-client"
import {
	useReceiptTemplateQuery,
	useUpdateReceiptTemplateMutation,
} from "@/features/sales-invoice-official-receipt/api/use-sales-invoice-official-receipt"
import { ReceiptDocument } from "@/features/sales-invoice-official-receipt/components/receipt-document"
import { ReceiptTemplateEditor } from "@/features/sales-invoice-official-receipt/components/receipt-template-editor"
import {
	DEFAULT_RECEIPT_TEMPLATE,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "@/features/sales-invoice-official-receipt/lib/receipt-template"
import { env } from "@/env"

const defaultCompanyId = "quanby-company-demo"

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

function sampleReceiptForTitle(documentTitle: string, companyId: string): ReceiptPreviewData {
	return {
		...sampleReceipt,
		documentNo: "5000001",
		documentLabel: documentTitle.toUpperCase(),
		companyId,
		description:
			documentTitle === "Service Invoice" ? "Professional Service Fee" : "Product / Service Line",
	}
}

function templateSnapshot(template: ReceiptTemplateSettings) {
	return JSON.stringify({
		brandName: template.brandName,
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

export default function ReceiptTemplatePage() {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [companyId, setCompanyId] = useState(defaultCompanyId)
	const [template, setTemplate] = useState<ReceiptTemplateSettings>(DEFAULT_RECEIPT_TEMPLATE)
	const [documentTitle, setDocumentTitle] = useState(
		birDocumentTitleForScope(DEFAULT_ISSUING_SCOPE)
	)
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(DEFAULT_RECEIPT_TEMPLATE))
	const [logoUploadError, setLogoUploadError] = useState<string | null>(null)
	const [isUploadingLogo, setIsUploadingLogo] = useState(false)
	const canAccessPage = canAccessAnyCapability(currentRole, ["sales.invoice_receipt"])
	const templateQuery = useReceiptTemplateQuery(companyId, !isPending && canAccessPage)
	const updateTemplateMutation = useUpdateReceiptTemplateMutation()
	const hasUnsavedChanges = useMemo(
		() => templateSnapshot(template) !== savedSnapshot,
		[template, savedSnapshot]
	)

	useEffect(() => {
		if (!templateQuery.data) return
		const loadedTemplate = {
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
		{ label: "Optional", href: "/accounting?category=optional" },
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

	async function handleSave() {
		const savedTemplate = await updateTemplateMutation.mutateAsync({
			companyId,
			...template,
			documentTitle,
		})
		const nextTemplate = {
			brandName: savedTemplate.brandName,
			brandSubtitle: savedTemplate.brandSubtitle,
			logoUrl: savedTemplate.logoUrl,
			logoAlt: savedTemplate.logoAlt,
			sellerRegisteredName: savedTemplate.sellerRegisteredName,
			sellerTin: savedTemplate.sellerTin,
			sellerAddress: savedTemplate.sellerAddress,
			documentTitle,
			accentColor: savedTemplate.accentColor,
			footerHtml: savedTemplate.footerHtml,
			showVatBreakdown: savedTemplate.showVatBreakdown,
			showDraftBadge: savedTemplate.showDraftBadge,
		}
		setTemplate(nextTemplate)
		setSavedSnapshot(templateSnapshot(nextTemplate))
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
		const nextTemplate = { ...DEFAULT_RECEIPT_TEMPLATE, documentTitle }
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
				</div>
			}
		>
			<div className="grid gap-5 xl:grid-cols-[420px_minmax(0,1fr)]">
				<section className="bg-card rounded-lg border p-4">
					<div className="text-sm font-semibold">Template Settings</div>
					<div className="mt-4 grid gap-4">
						<div className="space-y-2">
							<Label htmlFor="receipt-company">Company ID</Label>
							<Input
								id="receipt-company"
								value={companyId}
								onChange={event => {
									setCompanyId(event.target.value)
								}}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-brand">Brand Name</Label>
							<Input
								id="receipt-brand"
								value={template.brandName}
								onChange={event => updateTemplate({ brandName: event.target.value })}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-subtitle">Brand Subtitle</Label>
							<Input
								id="receipt-subtitle"
								value={template.brandSubtitle}
								onChange={event => updateTemplate({ brandSubtitle: event.target.value })}
							/>
						</div>
						<div className="space-y-3 rounded-lg border p-3">
							<div className="flex items-start gap-3">
								<div className="bg-background flex h-14 w-14 shrink-0 items-center justify-center rounded-md border p-2">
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
									<Label htmlFor="receipt-logo-file">Logo</Label>
									<Input
										id="receipt-logo-file"
										type="file"
										accept="image/*"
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
							<div className="space-y-2">
								<Label htmlFor="receipt-logo-url">Logo URL</Label>
								<Input
									id="receipt-logo-url"
									value={template.logoUrl}
									onChange={event => updateTemplate({ logoUrl: event.target.value })}
									placeholder="Uploaded S3 URL"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="receipt-logo-alt">Logo Alt Text</Label>
								<Input
									id="receipt-logo-alt"
									value={template.logoAlt}
									onChange={event => updateTemplate({ logoAlt: event.target.value })}
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-registered-name">Registered Name</Label>
							<Input
								id="receipt-registered-name"
								value={template.sellerRegisteredName}
								onChange={event => updateTemplate({ sellerRegisteredName: event.target.value })}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-seller-tin">VAT REG TIN</Label>
							<Input
								id="receipt-seller-tin"
								value={template.sellerTin}
								onChange={event => updateTemplate({ sellerTin: event.target.value })}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-seller-address">Registered Address</Label>
							<Textarea
								id="receipt-seller-address"
								value={template.sellerAddress}
								onChange={event => updateTemplate({ sellerAddress: event.target.value })}
								rows={3}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-title">Document Title</Label>
							<Input id="receipt-title" value={documentTitle} disabled readOnly />
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-accent">Accent Color</Label>
							<div className="flex gap-2">
								<Input
									id="receipt-accent"
									type="color"
									value={template.accentColor}
									onChange={event => updateTemplate({ accentColor: event.target.value })}
									className="h-9 w-14 p-1"
								/>
								<Input
									value={template.accentColor}
									onChange={event => updateTemplate({ accentColor: event.target.value })}
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label htmlFor="receipt-footer">Footer Note</Label>
							<ReceiptTemplateEditor
								value={template.footerHtml}
								onChange={footerHtml => updateTemplate({ footerHtml })}
							/>
						</div>
						<div className="flex items-center justify-between gap-3 rounded-lg border p-3">
							<div>
								<div className="text-sm font-medium">Show VAT Breakdown</div>
								<div className="text-muted-foreground text-xs">
									Display VATable sales and output VAT.
								</div>
							</div>
							<Switch
								checked={template.showVatBreakdown}
								onCheckedChange={checked => updateTemplate({ showVatBreakdown: checked })}
							/>
						</div>
						<div className="flex items-center justify-between gap-3 rounded-lg border p-3">
							<div>
								<div className="text-sm font-medium">Show Draft Badge</div>
								<div className="text-muted-foreground text-xs">
									Only appears on draft document numbers.
								</div>
							</div>
							<Switch
								checked={template.showDraftBadge}
								onCheckedChange={checked => updateTemplate({ showDraftBadge: checked })}
							/>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<Button
								type="button"
								onClick={handleSave}
								disabled={
									updateTemplateMutation.isPending || !companyId.trim() || !hasUnsavedChanges
								}
							>
								Save Template
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={handleReset}
								disabled={updateTemplateMutation.isPending || !companyId.trim()}
							>
								Reset
							</Button>
							{updateTemplateMutation.isPending ? (
								<Badge variant="outline">Saving...</Badge>
							) : hasUnsavedChanges ? (
								<Badge variant="outline">Unsaved changes</Badge>
							) : (
								<Badge variant="default">Saved</Badge>
							)}
						</div>
					</div>
				</section>

				<section className="bg-accent rounded-lg border p-4">
					<div className="mb-3 flex items-center justify-between gap-3">
						<div>
							<div className="text-sm font-semibold">Live Preview</div>
							<div className="text-muted-foreground text-xs">
								This same {documentTitle.toLowerCase()} renders in sale previews and downloaded
								exports.
							</div>
						</div>
					</div>
					<ReceiptDocument
						receipt={sampleReceiptForTitle(documentTitle, companyId)}
						template={{ ...template, documentTitle }}
					/>
				</section>
			</div>
		</PsmsModulePage>
	)
}
