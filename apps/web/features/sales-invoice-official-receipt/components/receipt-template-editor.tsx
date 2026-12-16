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
import { Textarea } from "@/core/components/ui/textarea"
import type { CompanyIssuingScope } from "@/core/lib/bir-document-labels"
import { cn } from "@/core/lib/utils"

import {
	formatInvoiceNumber,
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

const fieldLabelClass = "text-sm font-medium"
const fieldHelpClass = "text-muted-foreground text-xs leading-relaxed"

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
		<section className="space-y-4 py-5">
			<div className="space-y-1">
				<h3 className="text-foreground text-sm font-semibold">{title}</h3>
				{description ? <p className={fieldHelpClass}>{description}</p> : null}
			</div>
			<div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>
		</section>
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
	/** The page has its own main save action, so this one steps back. */
	saveIsSecondary?: boolean
	/** What the chosen number length means for the saved invoice ranges. */
	numberLengthNote?: string | null
	/** Unsaved edits are kept in this browser. */
	draftKept?: boolean
	/** The VAT registration chosen in Company Profile but not saved there yet. */
	unsavedRegistration?: string | null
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
	numberLengthNote,
	error,
	readOnly = false,
	saveIsSecondary = false,
	draftKept = false,
	unsavedRegistration = null,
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
	const selectClass = cn(
		fieldControlClass,
		"dark:bg-input/30 h-10 w-full rounded-lg border px-2 text-sm"
	)
	return (
		<div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
			<Card className="border-border bg-card text-card-foreground min-w-0 gap-0 py-0 shadow-sm">
				<CardHeader className="border-border border-b p-5">
					<div className="flex items-start justify-between gap-3">
						<div className="space-y-1">
							<CardTitle className="text-base">Invoice design</CardTitle>
							<CardDescription>Changes appear in the preview as you type.</CardDescription>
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
				<CardContent className="divide-border divide-y px-5 py-0">
					{error ? (
						<p role="alert" className="text-destructive py-4 text-sm">
							{error}
						</p>
					) : null}
					<SettingsSection
						title="Document"
						description="The type of invoice and how it is numbered."
					>
						<div className="space-y-2 sm:col-span-2">
							<Label className={fieldLabelClass} htmlFor="receipt-template-type">
								{mode === "payment" ? "Receipt Type" : "Invoice Format"}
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
									className={cn(fieldControlClass, "w-full data-[size=default]:h-10")}
								>
									<SelectValue>
										{value =>
											templateChoices.find(option => option.value === value)?.label ??
											String(value ?? "")
										}
									</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{templateChoices.map(option => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className={fieldHelpClass}>
								{mode === "payment"
									? "This title is the default for invoice payments. The sales invoice is the primary document. Use Collection Receipt for payments on charge sales, and Official Receipt when a cash-sale invoice is already the proof of payment. Acknowledgement Receipt is for money that is not tied to an invoice. Receipts cannot support an input-tax claim."
									: unsavedRegistration
										? `You chose ${unsavedRegistration} in Company Profile, but it is not saved yet. Go back to Company Profile and press Save and Continue, so your invoices use it.`
										: template.sellerVatRegistrationType === "non_vat"
											? "Your company is Non-VAT, so use Non-VAT Invoice or Mixed Sales. The VAT formats are for preview."
											: template.sellerVatRegistrationType === "vat"
												? "Your company is VAT registered, so use VAT Invoice, VAT-exempt, or Zero-rated. The Non-VAT formats are for preview."
												: "VAT registration is not confirmed. All five invoice formats stay available to preview."}
							</p>
						</div>
						{mode === "invoice" ? (
							<div className="space-y-2">
								<Label className={fieldLabelClass} htmlFor="receipt-title">
									Document Title
								</Label>
								<select
									id="receipt-title"
									className={selectClass}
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
								<p className={fieldHelpClass}>
									{issuingScope === "services_only"
										? "Your company issues services, so Service Invoice fits."
										: issuingScope === "goods_only"
											? "Your company issues goods, so Sales Invoice fits."
											: "Use Sales Invoice for goods and Service Invoice for services."}
								</p>
							</div>
						) : null}
						<div className="space-y-2">
							<Label className={fieldLabelClass} htmlFor="receipt-invoice-number-digits">
								Invoice Number Digits
							</Label>
							<select
								id="receipt-invoice-number-digits"
								className={selectClass}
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
										{digits} digits ({formatInvoiceNumber(1, digits)})
									</option>
								))}
							</select>
							<p id="receipt-invoice-number-digits-help" className={fieldHelpClass}>
								New invoices print like{" "}
								<span className="text-foreground font-medium tabular-nums">
									{formatInvoiceNumber(1, template.invoiceNumberDigits)}
								</span>
								. Type your starting, next unused and last allowed numbers with all{" "}
								{template.invoiceNumberDigits} digits too. Issued invoices keep their numbers.
							</p>
							{numberLengthNote ? (
								<p role="status" className="text-foreground text-xs leading-relaxed">
									{numberLengthNote}
								</p>
							) : null}
						</div>
					</SettingsSection>

					<SettingsSection title="Branding" description="Your logo and the name customers know.">
						<div className="flex items-start gap-4 sm:col-span-2">
							<div className="border-input bg-background flex size-16 shrink-0 items-center justify-center rounded-lg border p-2">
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
									Logo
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
								<p id="receipt-logo-file-help" className={fieldHelpClass}>
									PNG, JPG, or WebP, up to 5 MB.
								</p>
								{isUploadingLogo ? (
									<Badge variant="outline">Uploading...</Badge>
								) : logoUploadError ? (
									<Badge variant="destructive">{logoUploadError}</Badge>
								) : null}
							</div>
						</div>
						<div className="space-y-2 sm:col-span-2">
							<Label className={fieldLabelClass} htmlFor="receipt-brand">
								Brand Name
							</Label>
							<Input
								id="receipt-brand"
								className={cn(fieldControlClass, "h-10")}
								value={template.brandName}
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ brandName: event.target.value })}
							/>
						</div>
					</SettingsSection>

					<SettingsSection
						title="Seller details"
						description="The BIR requires these on every invoice. Match your Certificate of Registration."
					>
						<div className="space-y-2">
							<Label className={fieldLabelClass} htmlFor="receipt-company">
								Company
							</Label>
							<Input
								id="receipt-company"
								className={cn(fieldControlClass, "read-only:bg-muted h-10")}
								value={companyName}
								readOnly
								placeholder="Company Profile not saved yet"
							/>
							<p className={fieldHelpClass}>From your Company Profile.</p>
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
								className={cn(fieldControlClass, "h-10")}
								value={template.sellerTin}
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerTin: event.target.value })}
							/>
						</div>
						<div className="space-y-2 sm:col-span-2">
							<Label className={fieldLabelClass} htmlFor="receipt-registered-name">
								Registered Name
							</Label>
							<Input
								id="receipt-registered-name"
								className={cn(fieldControlClass, "h-10")}
								value={template.sellerRegisteredName}
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerRegisteredName: event.target.value })}
							/>
						</div>
						<div className="space-y-2 sm:col-span-2">
							<Label className={fieldLabelClass} htmlFor="receipt-seller-address">
								Registered Address
							</Label>
							<Textarea
								id="receipt-seller-address"
								className={cn(fieldControlClass, "min-h-16 resize-y")}
								value={template.sellerAddress}
								readOnly={readOnly}
								onChange={event => onTemplateChange?.({ sellerAddress: event.target.value })}
								rows={2}
							/>
						</div>
					</SettingsSection>
				</CardContent>
				<CardFooter className="border-border flex flex-wrap items-center justify-between gap-3 border-t p-5">
					<div className="text-muted-foreground text-xs">
						{isFetching
							? "Loading template..."
							: draftKept
								? "Draft saved on this device"
								: !hasSavedTemplate
									? "Not saved yet"
									: hasUnsavedChanges
										? "Unsaved changes"
										: "All changes saved"}
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="ghost"
							onClick={onReset}
							disabled={
								readOnly || isPreparingSave || isSaving || !canSaveTemplate || !hasUnsavedChanges
							}
						>
							Discard Changes
						</Button>
						<Button
							type="button"
							variant={saveIsSecondary ? "outline" : "default"}
							onClick={onSave}
							disabled={
								readOnly ||
								isPreparingSave ||
								isSaving ||
								!canSaveTemplate ||
								(hasSavedTemplate && !hasUnsavedChanges)
							}
						>
							{isSaving ? "Saving..." : "Save Template"}
						</Button>
					</div>
				</CardFooter>
			</Card>

			<section
				className="border-border bg-card min-w-0 rounded-lg border p-5 xl:sticky xl:top-5"
				aria-labelledby="receipt-preview-title"
			>
				<h2 id="receipt-preview-title" className="text-base font-medium">
					Preview
				</h2>
				<p className="text-muted-foreground mt-1 mb-4 text-sm">
					A sample {activeDocumentTitle.toLowerCase()}, as it will print and download.
				</p>
				<ReceiptDocument
					className="qb-receipt-preview-fit w-full"
					receipt={receipt}
					template={{ ...template, templateType, documentTitle: activeDocumentTitle }}
				/>
			</section>
		</div>
	)
}
