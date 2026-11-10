"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Checkbox } from "@/core/components/ui/checkbox"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { Textarea } from "@/core/components/ui/textarea"
import { BirValidationSummary } from "@/features/bir-compliance/components/bir-validation-summary"

import {
	calculateAtcTotal,
	calculateNetRemittance,
	calculateTotalPenalties,
	calculateTotalRemittance,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir0619FForm,
	type Bir0619FFormData,
} from "./0619-f-model"
import { BIR_0619_F_TEMPLATE_URL } from "./0619-f-pdf"

type Bir0619FFormModalProps = {
	open: boolean
	editing: boolean
	form: Bir0619FFormData
	onFormChange: (form: Bir0619FFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	autoFillPanel?: ReactNode
	disableActions?: boolean
	isAutoFilling?: boolean
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
	placeholder?: string
	readOnly?: boolean
	type?: "date" | "email" | "month" | "text"
	maxLength?: number
}

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	inputMode,
	maxLength,
	placeholder,
	readOnly,
	type = "text",
}: TextControlProps) {
	const errorId = `${id}-error`
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode={inputMode}
				maxLength={maxLength}
				value={value}
				onChange={event => onChange?.(event.target.value)}
				placeholder={placeholder}
				readOnly={readOnly}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? errorId : undefined}
				className={readOnly ? "bg-muted/50 font-medium" : undefined}
			/>
			{error ? (
				<p id={errorId} role="alert" className="text-destructive text-xs">
					{error}
				</p>
			) : null}
		</div>
	)
}

function Choice({
	id,
	label,
	checked,
	onChange,
	disabled = false,
}: {
	id: string
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
	disabled?: boolean
}) {
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				id={id}
				disabled={disabled}
				aria-label={label}
				checked={checked}
				onCheckedChange={value => onChange(value === true)}
				className="mt-0.5"
			/>
			<span>{label}</span>
		</label>
	)
}

function ChoiceGroup({ legend, children }: { legend: string; children: ReactNode }) {
	return (
		<fieldset className="space-y-2">
			<legend className="text-sm font-medium">{legend}</legend>
			<div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">{children}</div>
		</fieldset>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-0619-f-section={title}
			className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0"
		>
			<h2 className="text-sm font-semibold">{title}</h2>
			{children}
		</section>
	)
}

function PaymentRow({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="bg-muted/20 space-y-3 rounded-lg border p-3">
			<h3 className="text-xs font-semibold uppercase tracking-wide">{title}</h3>
			{children}
		</div>
	)
}

export function Bir0619FFormModal({
	open,
	editing,
	form,
	onFormChange,
	onOpenChange,
	onSave,
	onDownload,
	isGenerating,
	isSaving = false,
	readOnly = false,
	previewSource,
	previewError,
	autoFillPanel,
	disableActions = false,
	isAutoFilling = false,
}: Bir0619FFormModalProps) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir0619FForm(form)
	const atcTotal = calculateAtcTotal(form)
	const netRemittance = calculateNetRemittance(form)
	const totalPenalties = calculateTotalPenalties(form)
	const totalRemittance = calculateTotalRemittance(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir0619FFormData>(key: Key, value: Bir0619FFormData[Key]) {
		if (
			form.fwtVersion === 1 &&
			[
				"monthOf",
				"taxTypeCode",
				"amendedForm",
				"taxesWithheld",
				"wmf10Amount",
				"wmf20Amount",
				"previouslyRemittedAmount",
			].includes(key)
		)
			return
		onFormChange({ ...form, [key]: value })
	}

	function setAmount(
		key:
			| "wmf10Amount"
			| "wmf20Amount"
			| "previouslyRemittedAmount"
			| "surcharge"
			| "interest"
			| "compromise"
			| "cashAmount"
			| "checkAmount"
			| "taxDebitMemoAmount"
			| "othersAmount",
		value: string
	) {
		setField(key, normalizeAmount(value))
	}

	return (
		<>
			<Dialog
				open={open}
				onOpenChange={nextOpen => {
					if (isSaving) return
					if (!nextOpen) setFullscreen(false)
					onOpenChange(nextOpen)
				}}
			>
				<DialogContent
					initialFocus={initialFocusRef}
					className="flex max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]"
				>
					<DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 sm:px-6 sm:py-5">
						<span ref={initialFocusRef} tabIndex={-1} className="sr-only">
							BIR Form 0619-F editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 0619-F - Monthly Remittance Form
						</DialogTitle>
						<DialogDescription>
							Enter each field in the same order as the printed form. Changes are overlaid onto the
							fixed BIR PDF preview.
						</DialogDescription>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
					>
						{autoFillPanel}
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-0619-f-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 0619-F - Monthly Remittance Form</CardTitle>
									<CardDescription>
										Fields below mirror the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{form.fwtVersion === 1 && (
										<div className="space-y-2 rounded border p-3 text-sm">
											<p>
												Amounts and period come from the reviewed final-withholding register.
												Refresh the draft to update its sources.
											</p>
											<label className="flex items-start gap-2">
												<input
													type="checkbox"
													checked={form.filingDetailsConfirmed === true}
													disabled={readOnly}
													onChange={e => setField("filingDetailsConfirmed", e.target.checked)}
												/>
												I verified the applicable due date, penalties, signatory and filing details.
											</label>
											<p>
												{form.fwtSources?.length ?? 0} reviewed source entries ·{" "}
												{form.taxTypeCode === "WB" ? "WMF10" : "WMF20"}
											</p>
										</div>
									)}
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<fieldset
										disabled={readOnly || isSaving || isAutoFilling}
										className="min-w-0 space-y-6"
									>
										<Section title="Return Details">
											<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0619-f-month"
													label="For the Month of"
													type="month"
													readOnly={form.fwtVersion === 1}
													value={form.monthOf}
													onChange={value => setField("monthOf", value)}
													error={errors.monthOf}
												/>
												<TextControl
													id="bir-0619-f-due-date"
													label="Due Date"
													type="date"
													value={form.dueDate}
													onChange={value => setField("dueDate", value)}
													error={errors.dueDate}
												/>
												<ChoiceGroup legend="Amended Form?">
													<Choice
														id="bir-0619-f-amended-yes"
														label="Amended Form - Yes"
														disabled={form.fwtVersion === 1}
														checked={form.amendedForm === "yes"}
														onChange={checked => {
															if (checked) setField("amendedForm", "yes")
														}}
													/>
													<Choice
														id="bir-0619-f-amended-no"
														label="Amended Form - No"
														disabled={form.fwtVersion === 1}
														checked={form.amendedForm === "no"}
														onChange={checked => {
															if (checked) setField("amendedForm", "no")
														}}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="Any Taxes Withheld?">
													<Choice
														id="bir-0619-f-withheld-yes"
														label="Any Taxes Withheld - Yes"
														disabled={form.fwtVersion === 1}
														checked={form.taxesWithheld === "yes"}
														onChange={checked => {
															if (checked) setField("taxesWithheld", "yes")
														}}
													/>
													<Choice
														id="bir-0619-f-withheld-no"
														label="Any Taxes Withheld - No"
														disabled={form.fwtVersion === 1}
														checked={form.taxesWithheld === "no"}
														onChange={checked => {
															if (checked) setField("taxesWithheld", "no")
														}}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-0619-f-tax-type"
													label="Tax Type Code"
													readOnly={form.fwtVersion === 1}
													value={form.taxTypeCode}
													onChange={value =>
														setField(
															"taxTypeCode",
															value
																.replace(/[^a-z]/gi, "")
																.toUpperCase()
																.slice(0, 2)
														)
													}
													maxLength={2}
												/>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0619-f-tin"
													label="Taxpayer Identification Number"
													readOnly={form.fwtVersion === 1}
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-0619-f-rdo"
													label="RDO Code"
													readOnly={form.fwtVersion === 1}
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-0619-f-agent-name"
														label="Withholding Agent's Name"
														readOnly={form.fwtVersion === 1}
														value={form.withholdingAgentName}
														onChange={value =>
															setField("withholdingAgentName", value.toUpperCase().slice(0, 40))
														}
														maxLength={40}
														error={errors.withholdingAgentName}
													/>
												</div>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-0619-f-address"
														label="Registered Address"
														readOnly={form.fwtVersion === 1}
														value={form.registeredAddress}
														onChange={value =>
															setField("registeredAddress", value.toUpperCase().slice(0, 68))
														}
														maxLength={68}
														error={errors.registeredAddress}
													/>
												</div>
												<TextControl
													id="bir-0619-f-zip"
													label="ZIP Code"
													readOnly={form.fwtVersion === 1}
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-0619-f-contact"
													label="Contact Number"
													readOnly={form.fwtVersion === 1}
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value.slice(0, 24))}
													inputMode="tel"
													maxLength={24}
												/>
												<ChoiceGroup legend="Category of Withholding Agent">
													<Choice
														id="bir-0619-f-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => {
															if (checked) setField("category", "private")
														}}
													/>
													<Choice
														id="bir-0619-f-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => {
															if (checked) setField("category", "government")
														}}
													/>
												</ChoiceGroup>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-0619-f-email"
														label="Email Address"
														type="email"
														readOnly={form.fwtVersion === 1}
														value={form.emailAddress}
														onChange={value =>
															setField("emailAddress", value.toUpperCase().slice(0, 40))
														}
														inputMode="email"
														maxLength={40}
														error={errors.emailAddress}
													/>
												</div>
											</div>
										</Section>

										<Section title="Part II - Tax Remittance">
											<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0619-f-wmf10"
													label="WMF10 Amount"
													readOnly={form.fwtVersion === 1}
													value={form.wmf10Amount}
													onChange={value => setAmount("wmf10Amount", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-wmf20"
													label="WMF20 Amount"
													readOnly={form.fwtVersion === 1}
													value={form.wmf20Amount}
													onChange={value => setAmount("wmf20Amount", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-atc-total"
													label="Total of WMF10 and WMF20"
													value={formatMoney(atcTotal)}
													readOnly
												/>
												<TextControl
													id="bir-0619-f-previous-remittance"
													label="Amount Remitted from Previously Filed Form"
													readOnly={form.fwtVersion === 1}
													value={form.previouslyRemittedAmount}
													onChange={value => setAmount("previouslyRemittedAmount", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-net-remittance"
													label="Net Amount of Remittance"
													value={formatMoney(netRemittance)}
													readOnly
												/>
												<TextControl
													id="bir-0619-f-surcharge"
													label="Surcharge"
													value={form.surcharge}
													onChange={value => setAmount("surcharge", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-interest"
													label="Interest"
													value={form.interest}
													onChange={value => setAmount("interest", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-compromise"
													label="Compromise"
													value={form.compromise}
													onChange={value => setAmount("compromise", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0619-f-total-penalties"
													label="Total Penalties"
													value={formatMoney(totalPenalties)}
													readOnly
												/>
												<TextControl
													id="bir-0619-f-total-remittance"
													label="Total Amount of Remittance"
													value={formatMoney(totalRemittance)}
													readOnly
												/>
											</div>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0619-f-individual-name"
													label="Individual Signatory Name"
													value={form.individualSignatoryName}
													onChange={value =>
														setField("individualSignatoryName", value.toUpperCase().slice(0, 100))
													}
												/>
												<TextControl
													id="bir-0619-f-individual-title"
													label="Individual Title / Designation"
													value={form.individualTitle}
													onChange={value =>
														setField("individualTitle", value.toUpperCase().slice(0, 60))
													}
												/>
												<TextControl
													id="bir-0619-f-individual-tin"
													label="Individual TIN"
													value={form.individualTin}
													onChange={value => setField("individualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-0619-f-non-individual-name"
													label="Non-Individual Signatory Name"
													value={form.nonIndividualSignatoryName}
													onChange={value =>
														setField(
															"nonIndividualSignatoryName",
															value.toUpperCase().slice(0, 100)
														)
													}
												/>
												<TextControl
													id="bir-0619-f-non-individual-title"
													label="Non-Individual Title / Designation"
													value={form.nonIndividualTitle}
													onChange={value =>
														setField("nonIndividualTitle", value.toUpperCase().slice(0, 60))
													}
												/>
												<TextControl
													id="bir-0619-f-non-individual-tin"
													label="Non-Individual TIN"
													value={form.nonIndividualTin}
													onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-0619-f-accreditation"
													label="Tax Agent Accreditation No. / Attorney's Roll No."
													value={form.taxAgentAccreditationNo}
													onChange={value =>
														setField("taxAgentAccreditationNo", value.toUpperCase().slice(0, 50))
													}
												/>
												<TextControl
													id="bir-0619-f-accreditation-issue"
													label="Accreditation Date of Issue"
													type="date"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
												/>
												<TextControl
													id="bir-0619-f-accreditation-expiry"
													label="Accreditation Date of Expiry"
													type="date"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
												/>
											</div>
										</Section>

										<Section title="Part III - Details of Payment">
											<div className="space-y-3">
												<PaymentRow title="20 - Cash / Bank Debit Memo">
													<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0619-f-cash-bank"
															label="Cash / Bank Debit Memo - Drawee Bank / Agency"
															value={form.cashBankAgency}
															onChange={value =>
																setField("cashBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-0619-f-cash-number"
															label="Cash / Bank Debit Memo - Number"
															value={form.cashNumber}
															onChange={value =>
																setField("cashNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-0619-f-cash-date"
															label="Cash / Bank Debit Memo - Date"
															type="date"
															value={form.cashDate}
															onChange={value => setField("cashDate", value)}
														/>
														<TextControl
															id="bir-0619-f-cash-amount"
															label="Cash / Bank Debit Memo - Amount"
															value={form.cashAmount}
															onChange={value => setAmount("cashAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="21 - Check">
													<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0619-f-check-bank"
															label="Check - Drawee Bank / Agency"
															value={form.checkBankAgency}
															onChange={value =>
																setField("checkBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-0619-f-check-number"
															label="Check - Number"
															value={form.checkNumber}
															onChange={value =>
																setField("checkNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-0619-f-check-date"
															label="Check - Date"
															type="date"
															value={form.checkDate}
															onChange={value => setField("checkDate", value)}
														/>
														<TextControl
															id="bir-0619-f-check-amount"
															label="Check - Amount"
															value={form.checkAmount}
															onChange={value => setAmount("checkAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="22 - Tax Debit Memo">
													<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0619-f-tdm-bank"
															label="Tax Debit Memo - Drawee Bank / Agency"
															value={form.taxDebitMemoBankAgency}
															onChange={value =>
																setField("taxDebitMemoBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-0619-f-tdm-number"
															label="Tax Debit Memo - Number"
															value={form.taxDebitMemoNumber}
															onChange={value =>
																setField("taxDebitMemoNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-0619-f-tdm-date"
															label="Tax Debit Memo - Date"
															type="date"
															value={form.taxDebitMemoDate}
															onChange={value => setField("taxDebitMemoDate", value)}
														/>
														<TextControl
															id="bir-0619-f-tdm-amount"
															label="Tax Debit Memo - Amount"
															value={form.taxDebitMemoAmount}
															onChange={value => setAmount("taxDebitMemoAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="23 - Others">
													<div data-bir-0619-f-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0619-f-others-particulars"
															label="Others - Particulars"
															value={form.othersParticulars}
															onChange={value =>
																setField("othersParticulars", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-0619-f-others-bank"
															label="Others - Drawee Bank / Agency"
															value={form.othersBankAgency}
															onChange={value =>
																setField("othersBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-0619-f-others-number"
															label="Others - Number"
															value={form.othersNumber}
															onChange={value =>
																setField("othersNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-0619-f-others-date"
															label="Others - Date"
															type="date"
															value={form.othersDate}
															onChange={value => setField("othersDate", value)}
														/>
														<TextControl
															id="bir-0619-f-others-amount"
															label="Others - Amount"
															value={form.othersAmount}
															onChange={value => setAmount("othersAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<div className="space-y-1.5">
													<Label htmlFor="bir-0619-f-machine-validation">
														Machine Validation / Revenue Official Receipt Details
													</Label>
													<Textarea
														id="bir-0619-f-machine-validation"
														value={form.machineValidationDetails}
														onChange={event =>
															setField("machineValidationDetails", event.target.value.slice(0, 500))
														}
														maxLength={500}
														rows={4}
													/>
												</div>
											</div>
										</Section>
									</fieldset>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-0619-f-preview-panel"
								className="min-w-0 xl:sticky xl:top-4 xl:self-start"
							>
								<CardHeader>
									<div className="flex items-start justify-between gap-3">
										<div>
											<CardTitle>Fixed PDF Preview</CardTitle>
											<CardDescription>
												The supplied flattened template updates with every entered value.
											</CardDescription>
										</div>
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => setFullscreen(true)}
										>
											Fullscreen
										</Button>
									</div>
								</CardHeader>
								<CardContent>
									{previewError ? (
										<div
											role="alert"
											className="border-destructive/30 bg-destructive/10 text-destructive mb-3 rounded-lg border p-3 text-sm"
										>
											{previewError}
										</div>
									) : null}
									<div className="overflow-hidden rounded-lg border bg-white">
										<iframe
											title="BIR Form 0619-F PDF preview"
											src={previewSource}
											className="h-[760px] w-full bg-white"
										/>
									</div>
								</CardContent>
							</Card>
						</div>
					</div>

					<DialogFooter className="m-0 shrink-0 gap-2 border-t px-4 py-3 sm:px-6 sm:py-4">
						<a
							href={BIR_0619_F_TEMPLATE_URL}
							download
							className="border-border bg-background hover:bg-muted inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-sm font-medium transition"
						>
							Download Blank PDF
						</a>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isSaving}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="secondary"
							onClick={onSave}
							disabled={isSaving || readOnly || disableActions}
						>
							{isSaving ? "Saving…" : "Save Draft"}
						</Button>
						<Button
							type="button"
							onClick={onDownload}
							disabled={isGenerating || isSaving || disableActions}
						>
							{isGenerating ? "Filling PDF..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
						<DialogTitle>Filled BIR Form No. 0619-F Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 0619-F PDF preview"
								src={previewSource}
								className="h-full w-full"
							/>
						</object>
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}
