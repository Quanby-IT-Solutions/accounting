"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Switch } from "@/core/components/ui/switch"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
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

const defaultCompanyId = "quanby-company-demo"

const sampleReceipt: ReceiptPreviewData = {
	documentNo: "SI-HO-2026-000001",
	documentLabel: "SALES INVOICE",
	companyId: "quanby-company-demo",
	sellerRegisteredName: "Quanby Demo Retail Corporation",
	sellerTradeName: "Quanby Demo Store",
	sellerTin: "009-761-445-000",
	sellerAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
	sellerBranchCode: "00000",
	sellerSoftwareVersion: "Quanby POS + Accounting v1.0.0",
	branchId: "3",
	branchName: "Head Office",
	branchAddress: "Unit 1201 Ortigas Center, Pasig City, Metro Manila",
	terminalId: "4",
	terminalCode: "HO-POS-01",
	min: "MIN-HO-0001",
	serialNo: "SN-HO-0001",
	atpNo: "ACC-2026-QBY-0001",
	ptuNo: "PTU-HO-2026-0001",
	dateIssued: "2026-01-17",
	approvedInclusiveSeries: "SI-HO-000001 to SI-HO-999999",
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

function templateSnapshot(template: ReceiptTemplateSettings) {
	return JSON.stringify({
		brandName: template.brandName,
		brandSubtitle: template.brandSubtitle,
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
	const [savedSnapshot, setSavedSnapshot] = useState(templateSnapshot(DEFAULT_RECEIPT_TEMPLATE))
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
			documentTitle: templateQuery.data.documentTitle,
			accentColor: templateQuery.data.accentColor,
			footerHtml: templateQuery.data.footerHtml,
			showVatBreakdown: templateQuery.data.showVatBreakdown,
			showDraftBadge: templateQuery.data.showDraftBadge,
		}
		setTemplate(loadedTemplate)
		setSavedSnapshot(templateSnapshot(loadedTemplate))
	}, [templateQuery.data])

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{ label: "Optional", href: "/accounting?category=optional" },
		{ label: "Invoice Template" },
	]

	if (isPending) {
		return (
			<PsmsModulePage
				title="Invoice Template"
				description="Customize the sales invoice document used by previews and exports."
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
				title="Invoice Template"
				description="Customize the sales invoice document used by previews and exports."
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
		})
		const nextTemplate = {
			brandName: savedTemplate.brandName,
			brandSubtitle: savedTemplate.brandSubtitle,
			documentTitle: savedTemplate.documentTitle,
			accentColor: savedTemplate.accentColor,
			footerHtml: savedTemplate.footerHtml,
			showVatBreakdown: savedTemplate.showVatBreakdown,
			showDraftBadge: savedTemplate.showDraftBadge,
		}
		setTemplate(nextTemplate)
		setSavedSnapshot(templateSnapshot(nextTemplate))
	}

	async function handleReset() {
		await updateTemplateMutation.mutateAsync({
			companyId,
			...DEFAULT_RECEIPT_TEMPLATE,
		})
		setTemplate(DEFAULT_RECEIPT_TEMPLATE)
		setSavedSnapshot(templateSnapshot(DEFAULT_RECEIPT_TEMPLATE))
	}

	return (
		<PsmsModulePage
			title="Invoice Template"
			description="Customize the sales invoice document used by previews and exports."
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
						<div className="space-y-2">
							<Label htmlFor="receipt-title">Document Title</Label>
							<Input
								id="receipt-title"
								value={template.documentTitle}
								onChange={event => updateTemplate({ documentTitle: event.target.value })}
							/>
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
								This same invoice renders in sale previews and downloaded exports.
							</div>
						</div>
					</div>
					<ReceiptDocument receipt={{ ...sampleReceipt, companyId }} template={template} />
				</section>
			</div>
		</PsmsModulePage>
	)
}
