"use client"

import type { ReactNode } from "react"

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
import type { CompanyIssuingScope } from "@/core/lib/bir-document-labels"
import { cn } from "@/core/lib/utils"

import {
	MAX_INVOICE_NUMBER_DIGITS,
	MIN_INVOICE_NUMBER_DIGITS,
	paymentReceiptTitles,
	type ReceiptPreviewData,
	type ReceiptTemplateSettings,
} from "../lib/receipt-template"
import { ReceiptDocument } from "./receipt-document"

export type ReceiptTemplateType = ReceiptTemplateSettings["templateType"]

export const invoiceDocumentTitleOptions = [
	"Sales Invoice",
	"Service Invoice",
	"Commercial Invoice",
] as const

export const paymentReceiptTitleOptions = paymentReceiptTitles

export const receiptTemplateTypeOptions: { label: string; value: ReceiptTemplateType }[] = [
	{ label: "VAT Invoice", value: "vat_invoice" },
	{ label: "Non-VAT Invoice", value: "non_vat_invoice" },
	{ label: "VAT Invoice - VAT Exempt Sales (exempt)", value: "vat_exempt_invoice" },
	{ label: "VAT Invoice - Zero-Rated Sale (0% VAT)", value: "vat_zero_rated_invoice" },
	{ label: "Non-VAT Invoice - Mixed Sales Transaction", value: "non_vat_mixed_invoice" },
]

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

export type ReceiptTemplateEditorProps = {
	template: ReceiptTemplateSettings
	receipt: ReceiptPreviewData
	companyName: string
	issuingScope: CompanyIssuingScope
	documentTitle: string
	activeDocumentTitle: string
	templateType: ReceiptTemplateType
	mode?: "invoice" | "payment"
	hasSavedTemplate: boolean
	hasUnsavedChanges: boolean
	isFetching?: boolean
	isPreparingSave?: boolean
	isSaving?: boolean
	canSaveTemplate?: boolean
	isUploadingLogo?: boolean
	logoUploadError?: string | null
	error?: string | null
	readOnly?: boolean
	onTemplateChange?: (patch: Partial<ReceiptTemplateSettings>) => void
	onDocumentTitleChange?: (title: string) => void
	onTemplateTypeChange?: (type: ReceiptTemplateType | null) => void
	onLogoUpload?: (file: File | undefined) => void | Promise<unknown>
	onReset?: () => void
	onSave?: () => void | Promise<unknown>
}

/** The system invoice template editor, shared with its public product preview. */
export function ReceiptTemplateEditor({
	template,
	receipt,
	companyName,
	issuingScope,
	documentTitle,
	activeDocumentTitle,
	templateType,
	mode = "invoice",
	hasSavedTemplate,
	hasUnsavedChanges,
	isFetching = false,
	isPreparingSave = false,
	isSaving = false,
	canSaveTemplate = true,
	isUploadingLogo = false,
	logoUploadError,
	error,
	readOnly = false,
	onTemplateChange,
	onDocumentTitleChange,
	onTemplateTypeChange,
	onLogoUpload,
	onReset,
	onSave,
}: ReceiptTemplateEditorProps) {
	const invoicePaymentTitles = ["Official Receipt", "Collection Receipt"] as const
	const templateChoices =
		mode === "payment"
			? invoicePaymentTitles.map(title => ({ label: title, value: title }))
			: receiptTemplateTypeOptions
	return (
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
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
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
							{mode === "invoice" ? (
								<div className="space-y-2">
									<Label className={fieldLabelClass} htmlFor="receipt-title">
										Document Title
									</Label>
									<select
										id="receipt-title"
										className={cn(fieldControlClass, "h-10 w-full")}
										value={documentTitle}
										disabled={readOnly}
										onChange={event => {
											onDocumentTitleChange?.(event.target.value)
											onTemplateChange?.({ documentTitle: event.target.value })
										}}
									>
										{invoiceDocumentTitleOptions.map(title => (
											<option key={title} value={title}>
												{title}
											</option>
										))}
									</select>
									<p className="text-muted-foreground text-xs">
										{issuingScope === "services_only"
											? "This company issues services. Service Invoice matches that scope. Sales Invoice and Commercial Invoice stay available to preview."
											: issuingScope === "goods_only"
												? "This company issues goods. Sales Invoice matches that scope. Service Invoice and Commercial Invoice stay available to preview."
												: "Sales Invoice matches goods, Service Invoice matches services, and Commercial Invoice is an allowed invoice description. All three can be previewed."}
									</p>
								</div>
							) : null}
						</div>
						<div className="space-y-2">
							<Label className={fieldLabelClass} htmlFor="receipt-invoice-number-digits">
								Invoice Number Digits
							</Label>
							<select
								id="receipt-invoice-number-digits"
								className={cn(fieldControlClass, "h-10 w-full rounded-md border px-3 text-sm")}
								value={template.invoiceNumberDigits}
								disabled={readOnly}
								aria-describedby="receipt-invoice-number-digits-help"
								onChange={event =>
									onTemplateChange?.({ invoiceNumberDigits: Number(event.target.value) })
								}
							>
								{Array.from(
									{ length: MAX_INVOICE_NUMBER_DIGITS - MIN_INVOICE_NUMBER_DIGITS + 1 },
									(_, index) => MIN_INVOICE_NUMBER_DIGITS + index
								).map(digits => (
									<option key={digits} value={digits}>
										{digits} digits
									</option>
								))}
							</select>
							<p id="receipt-invoice-number-digits-help" className="text-muted-foreground text-xs">
								Choose 6–12 digits for new company invoice numbers. Leading zeros fill the selected
								length. Existing invoice numbers stay the same.
							</p>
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
										accept="image/png,image/jpeg,image/webp"
										aria-describedby="receipt-logo-file-help"
										className={cn(fieldControlClass, "file:text-foreground")}
										onChange={event => {
											void onLogoUpload?.(event.target.files?.[0])
											event.target.value = ""
										}}
										disabled={readOnly || isUploadingLogo}
									/>
									<p id="receipt-logo-file-help" className="text-muted-foreground text-xs">
										PNG, JPG, or WebP, up to 5 MB.
									</p>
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
									readOnly={readOnly}
									onChange={event => onTemplateChange?.({ brandName: event.target.value })}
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
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerRegisteredName: event.target.value })}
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
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerTin: event.target.value })}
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
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerAddress: event.target.value })}
								rows={4}
							/>
						</div>
					</SettingsSection>
				</CardContent>
				<CardFooter className="bg-card/95 border-border sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t p-4 backdrop-blur">
					<div className="text-muted-foreground text-xs">
						{isFetching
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
							onClick={onReset}
							disabled={
								readOnly || isPreparingSave || isSaving || !canSaveTemplate || !hasUnsavedChanges
							}
							className="shadow-sm"
						>
							Discard Changes
						</Button>
						<Button
							type="button"
							onClick={onSave}
							disabled={
								readOnly ||
								isPreparingSave ||
								isSaving ||
								!canSaveTemplate ||
								(hasSavedTemplate && !hasUnsavedChanges)
							}
							className="shadow-sm"
						>
							{isSaving ? "Saving..." : "Save Template"}
						</Button>
					</div>
				</CardFooter>
			</Card>

			<section className="border-border bg-muted/35 min-w-0 rounded-lg border p-4">
				<div className="mb-3 flex items-center justify-between gap-3">
					<div>
						<div className="text-sm font-semibold">Live Preview</div>
						<div className="text-muted-foreground text-xs">
							This same {activeDocumentTitle.toLowerCase()} renders in sale previews and downloaded
							exports.
						</div>
					</div>
				</div>
				<div className="mb-4 space-y-2">
					<Label className={fieldLabelClass} htmlFor="receipt-template-type">
						Template
					</Label>
					<Select
						items={templateChoices}
						value={mode === "payment" ? activeDocumentTitle : templateType}
						disabled={readOnly}
						onValueChange={value => {
							if (mode === "payment") {
								if (value !== "Official Receipt" && value !== "Collection Receipt") return
								onDocumentTitleChange?.(value)
								onTemplateChange?.({ documentTitle: value, templateType: "payment_receipt" })
								return
							}
							onTemplateTypeChange?.(value as ReceiptTemplateType | null)
						}}
					>
						<SelectTrigger
							id="receipt-template-type"
							className={cn(fieldControlClass, "h-10 w-full")}
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{templateChoices.map(option => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<p className="text-muted-foreground text-xs">
						{mode === "payment"
							? "This title is the default for invoice payments. The sales invoice is the primary document. Use Collection Receipt for payments on charge sales, and Official Receipt when a cash-sale invoice is already the proof of payment. Acknowledgement Receipt is for money that is not tied to an invoice. Receipts cannot support an input-tax claim."
							: template.sellerVatRegistrationType === "non_vat"
								? "This company is Non-VAT. Non-VAT Invoice and Mixed Sales match that registration. VAT, VAT-exempt, and Zero-rated stay available to preview."
								: template.sellerVatRegistrationType === "vat"
									? "This company is VAT registered. VAT Invoice, VAT-exempt, and Zero-rated match that registration. Non-VAT formats stay available to preview."
									: "VAT registration is not confirmed. All five invoice formats stay available to preview."}
					</p>
				</div>
				<ReceiptDocument
					className="qb-receipt-preview-fit w-full"
					receipt={receipt}
					template={{ ...template, templateType, documentTitle: activeDocumentTitle }}
				/>
			</section>
		</div>
	)
}
