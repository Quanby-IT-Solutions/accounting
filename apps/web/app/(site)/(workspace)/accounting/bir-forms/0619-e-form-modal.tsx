"use client"

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react"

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
	calculateNetRemittance,
	calculateTotalPenalties,
	calculateTotalRemittance,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir0619EForm,
	type Bir0619EFormData,
} from "./0619-e-model"
import { BIR_0619_E_TEMPLATE_URL } from "./0619-e-pdf"

/** Locks every control except the period fields until the preview request settles. */
const LockedContext = createContext(false)

type Bir0619EFormModalProps = {
	open: boolean
	editing: boolean
	form: Bir0619EFormData
	onFormChange: (form: Bir0619EFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onSubmit: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	isSubmitting?: boolean
	readOnly?: boolean
	inputsLocked?: boolean
		previewSource: string
	previewError: string | null
	blockedReason?: string | null
	/** Shown when the chosen month already has a filed return, so this filing is an amendment. */
	amendmentNotice?: string | null
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	helperText?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
	placeholder?: string
	prefix?: string
	readOnly?: boolean
	ignoreLock?: boolean
	disabled?: boolean
	type?: "date" | "email" | "month" | "text"
	maxLength?: number
	computed?: boolean
}

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	helperText,
	inputMode,
	maxLength,
	placeholder,
	prefix,
	readOnly,
	ignoreLock,
	disabled: disabledProp = false,
	type = "text",
	computed = false,
}: TextControlProps) {
	const locked = useContext(LockedContext)
	const errorId = `${id}-error`
	const helperId = `${id}-helper`
	const describedBy = [error ? errorId : null, helperText ? helperId : null]
		.filter(Boolean)
		.join(" ") || undefined

	return (
		<div className="space-y-1.5">
			<Label htmlFor={id} className="text-sm font-medium">
				{label}
			</Label>
			<div className="relative">
				{prefix ? (
					<span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
						{prefix}
					</span>
				) : null}
				<Input
					id={id}
					type={type}
					inputMode={inputMode}
					maxLength={maxLength}
					value={value}
					onChange={event => onChange?.(event.target.value)}
					placeholder={placeholder}
					readOnly={readOnly || computed}
					disabled={(locked && !ignoreLock) || disabledProp}
					aria-invalid={Boolean(error)}
					aria-describedby={describedBy}
					className={
						computed
							? "bg-muted/60 font-semibold tabular-nums"
							: readOnly
								? "bg-muted/50 font-medium tabular-nums"
								: prefix
									? "pl-7 tabular-nums"
									: "tabular-nums"
					}
				/>
			</div>
			{helperText && !error ? (
				<p id={helperId} className="text-xs text-muted-foreground">
					{helperText}
				</p>
			) : null}
			{error ? (
				<p id={errorId} role="alert" className="text-destructive text-xs">
					{error}
				</p>
			) : null}
		</div>
	)
}

function ComputedField({ label, value, hint }: { label: string; value: string; hint?: string }) {
	return (
		<div className="space-y-1.5">
			<Label className="text-sm font-medium text-muted-foreground">{label}</Label>
			<div className="flex h-9 items-center rounded-md border border-dashed bg-muted/40 px-3 font-semibold tabular-nums">
				{value}
			</div>
			{hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
		</div>
	)
}

function Choice({
	id,
	label,
	checked,
	onChange,
	helperText,
}: {
	id: string
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
	helperText?: string
}) {
	const locked = useContext(LockedContext)
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				id={id}
				disabled={locked}
				aria-label={label}
				checked={checked}
				onCheckedChange={value => onChange(value === true)}
				className="mt-0.5"
			/>
			<span>
				{label}
				{helperText ? (
					<span className="block text-xs text-muted-foreground">{helperText}</span>
				) : null}
			</span>
		</label>
	)
}

function ChoiceGroup({ legend, children, hint }: { legend: string; children: ReactNode; hint?: string }) {
	return (
		<fieldset className="space-y-2">
			<legend className="text-sm font-medium">{legend}</legend>
			{hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
			<div className="grid gap-2 sm:grid-cols-2">{children}</div>
		</fieldset>
	)
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
	return (
		<section
			data-bir-0619-e-section={title}
			className="space-y-4 border-t pt-6 first:border-t-0 first:pt-0"
		>
			<div className="space-y-1">
				<h2 className="text-base font-semibold tracking-tight">{title}</h2>
				{description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
			</div>
			{children}
		</section>
	)
}

function SubGroup({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="space-y-3">
			<h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
				{title}
			</h3>
			<div className="grid gap-3 sm:grid-cols-2">{children}</div>
		</div>
	)
}

function PaymentRow({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="space-y-3 rounded-lg border bg-muted/10 p-4">
			<h3 className="text-sm font-semibold">{title}</h3>
			{children}
		</div>
	)
}

export function Bir0619EFormModal({
	open,
	editing,
	form,
	onFormChange,
	onOpenChange,
	onSave,
	onSubmit,
	onDownload,
	isGenerating,
	isSaving = false,
	isSubmitting = false,
	readOnly = false,
	inputsLocked = false,
	previewSource,
	previewError,
	blockedReason,
	amendmentNotice,
}: Bir0619EFormModalProps) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir0619EForm(form)
	const monthValid = /^\d{4}-(0[1-9]|1[0-2])$/.test(form.monthOf)
	const quarterEndMonth =
		monthValid && [3, 6, 9, 12].includes(Number(form.monthOf.slice(5)))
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

	function setField<Key extends keyof Bir0619EFormData>(key: Key, value: Bir0619EFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setAmount(
		key:
			| "amountOfRemittance"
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
					if (isSaving || isSubmitting) return
					if (!nextOpen) setFullscreen(false)
					onOpenChange(nextOpen)
				}}
			>
				<DialogContent className="flex max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]">
					<DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 sm:px-6 sm:py-5">
						<span ref={initialFocusRef} tabIndex={-1} className="sr-only">
							BIR Form 0619-E editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 0619-E - Monthly Remittance Form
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
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-0619-e-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 0619-E - Monthly Remittance Form</CardTitle>
									<CardDescription>
										Fields below mirror the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<div className="sticky top-0 z-10 -mx-6 -mt-6 mb-4 border-b bg-background/95 px-6 py-3">
										<BirValidationSummary data={form} errors={errors} />
									</div>
																		{blockedReason ? (
										<div
											role="alert"
											className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border p-3 text-sm"
										>
											{blockedReason}
										</div>
									) : null}
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : amendmentNotice ? (
										<div
											role="status"
											className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
										>
											{amendmentNotice}
										</div>
									) : null}
									<LockedContext.Provider value={inputsLocked || !monthValid || Boolean(blockedReason)}>
										<fieldset
											disabled={readOnly || isSaving || isSubmitting}
											className="min-w-0 space-y-6"
										>
											<Section
												title="Return Details"
												description="Period and amendment answers for this monthly remittance."
											>
												<div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-4 mb-6 space-y-3">
													<p className="text-sm font-semibold text-primary">
														Set the period (required first)
													</p>
													<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0619-e-month"
															label="For the Month of"
															type="month"
															value={form.monthOf}
															onChange={value => setField("monthOf", value)}
															ignoreLock
															helperText={
																quarterEndMonth
																	? "Warning: this month closes a quarter and is normally filed via the quarterly 1601-EQ, not a monthly 0619-E."
																	: "Month covered by this remittance (YYYY-MM)."
															}
															error={errors.monthOf}
														/>
														<TextControl
															id="bir-0619-e-due-date"
															label="Due Date"
															type="date"
															value={form.dueDate}
															onChange={value => setField("dueDate", value)}
															ignoreLock
																														disabled={!monthValid || Boolean(blockedReason)}
															helperText="Statutory due date; editable if needed."
															error={errors.dueDate}
														/>
													</div>
												</div>
												{quarterEndMonth ? (
													<p className="text-xs font-medium text-amber-600">
														Warning: this month closes a quarter and is normally
														filed via the quarterly 1601-EQ, not a monthly
														0619-E.
													</p>
												) : null}
												<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
													<ChoiceGroup
														legend="Amended Form?"
														hint="Is this an amended filing of a previously submitted return?"
													>
														<Choice
															id="bir-0619-e-amended-yes"
															label="Yes"
															checked={form.amendedForm === "yes"}
															onChange={checked => {
																if (checked) setField("amendedForm", "yes")
															}}
														/>
														<Choice
															id="bir-0619-e-amended-no"
															label="No"
															checked={form.amendedForm === "no"}
															onChange={checked => {
																if (checked) setField("amendedForm", "no")
															}}
														/>
													</ChoiceGroup>
													<ChoiceGroup
														legend="Any Taxes Withheld?"
														hint="Were taxes withheld during the covered month?"
													>
														<Choice
															id="bir-0619-e-withheld-yes"
															label="Yes"
															checked={form.taxesWithheld === "yes"}
															onChange={checked => {
																if (checked) setField("taxesWithheld", "yes")
															}}
														/>
														<Choice
															id="bir-0619-e-withheld-no"
															label="No"
															checked={form.taxesWithheld === "no"}
															onChange={checked => {
																if (checked) setField("taxesWithheld", "no")
															}}
														/>
													</ChoiceGroup>
													<TextControl
														id="bir-0619-e-atc"
														label="ATC"
														value={form.atc}
														onChange={value => setField("atc", value.toUpperCase().slice(0, 5))}
														maxLength={5}
														helperText="Alphanumeric Tax Code (up to 5 chars)."
													/>
													<TextControl
														id="bir-0619-e-tax-type"
														label="Tax Type Code"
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
														helperText="Two-letter code (e.g. WE, WF)."
													/>
												</div>
											</Section>

											<Section
												title="Part I - Background Information"
												description="Registered taxpayer details. Auto-filled from company profile when available."
											>
												<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-0619-e-tin"
														label="Taxpayer Identification Number"
														value={form.tin}
														onChange={value => setField("tin", digitsOnly(value, 14))}
														inputMode="numeric"
														helperText="14-digit TIN (with branch code)."
														error={errors.tin}
													/>
													<TextControl
														id="bir-0619-e-rdo"
														label="RDO Code"
														value={form.rdoCode}
														onChange={value => setField("rdoCode", digitsOnly(value, 3))}
														inputMode="numeric"
														helperText="3-digit Revenue District Office code."
														error={errors.rdoCode}
													/>
													<div className="sm:col-span-2">
														<TextControl
															id="bir-0619-e-agent-name"
															label="Withholding Agent's Name"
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
															id="bir-0619-e-address"
															label="Registered Address"
															value={form.registeredAddress}
															onChange={value =>
																setField("registeredAddress", value.toUpperCase().slice(0, 68))
															}
															maxLength={68}
															error={errors.registeredAddress}
														/>
													</div>
													<TextControl
														id="bir-0619-e-zip"
														label="ZIP Code"
														value={form.zipCode}
														onChange={value => setField("zipCode", digitsOnly(value, 4))}
														inputMode="numeric"
														helperText="4-digit postal code."
														error={errors.zipCode}
													/>
													<TextControl
														id="bir-0619-e-contact"
														label="Contact Number"
														value={form.contactNumber}
														onChange={value => setField("contactNumber", value.slice(0, 24))}
														inputMode="tel"
														maxLength={24}
													/>
													<ChoiceGroup
														legend="Category of Withholding Agent"
														hint="Type of withholding agent per BIR registration."
													>
														<Choice
															id="bir-0619-e-private"
															label="Private"
															checked={form.category === "private"}
															onChange={checked => {
																if (checked) setField("category", "private")
															}}
														/>
														<Choice
															id="bir-0619-e-government"
															label="Government"
															checked={form.category === "government"}
															onChange={checked => {
																if (checked) setField("category", "government")
															}}
														/>
													</ChoiceGroup>
													<div className="sm:col-span-2">
														<TextControl
															id="bir-0619-e-email"
															label="Email Address"
															type="email"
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

											<Section
												title="Part II - Tax Remittance"
												description="Remittance amounts and penalties for the covered month."
											>
												<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-0619-e-remittance"
														label="Amount of Remittance"
														value={form.amountOfRemittance}
														onChange={value => setAmount("amountOfRemittance", value)}
														inputMode="decimal"
														prefix="₱"
														helperText="Total tax withheld for the month."
													/>
													<TextControl
														id="bir-0619-e-previous-remittance"
														label="Previously Remitted Amount"
														value={form.previouslyRemittedAmount}
														onChange={value => setAmount("previouslyRemittedAmount", value)}
														inputMode="decimal"
														prefix="₱"
														helperText="Amount already remitted from a prior filing."
													/>
													<ComputedField
														label="Net Amount of Remittance"
														value={formatMoney(netRemittance)}
														hint="Remittance less previously remitted (auto-calculated)."
													/>
													<div className="sm:col-span-2 space-y-2 rounded-md border bg-muted/20 p-3">
														<Choice
															id="bir-0619-e-willful-neglect"
															label="Willful Neglect or Fraud (per BIR finding/assessment)"
															checked={form.willfulNeglectOrFraud}
															onChange={checked => setField("willfulNeglectOrFraud", checked)}
															helperText="Check only if the BIR issued a finding of willful neglect or fraud. Applies a 50% surcharge."
														/>
													</div>
													<TextControl
														id="bir-0619-e-surcharge"
														label="Surcharge"
														value={form.surcharge}
														onChange={value => setAmount("surcharge", value)}
														inputMode="decimal"
														prefix="₱"
													/>
													<TextControl
														id="bir-0619-e-interest"
														label="Interest"
														value={form.interest}
														onChange={value => setAmount("interest", value)}
														inputMode="decimal"
														prefix="₱"
													/>
													<TextControl
														id="bir-0619-e-compromise"
														label="Compromise"
														value={form.compromise}
														onChange={value => setAmount("compromise", value)}
														inputMode="decimal"
														prefix="₱"
													/>
													<ComputedField
														label="Total Penalties"
														value={formatMoney(totalPenalties)}
														hint="Surcharge + interest + compromise (auto-calculated)."
													/>
													<ComputedField
														label="Total Amount of Remittance"
														value={formatMoney(totalRemittance)}
														hint="Net remittance plus penalties (auto-calculated)."
													/>
												</div>
											</Section>

											<Section
												title="Signatory Information"
												description="Details of the authorized signatory and tax agent."
											>
												<SubGroup title="Individual Signatory">
													<TextControl
														id="bir-0619-e-individual-name"
														label="Name"
														value={form.individualSignatoryName}
														onChange={value =>
															setField("individualSignatoryName", value.toUpperCase().slice(0, 100))
														}
													/>
													<TextControl
														id="bir-0619-e-individual-title"
														label="Title / Designation"
														value={form.individualTitle}
														onChange={value =>
															setField("individualTitle", value.toUpperCase().slice(0, 60))
														}
													/>
													<TextControl
														id="bir-0619-e-individual-tin"
														label="TIN"
														value={form.individualTin}
														onChange={value => setField("individualTin", digitsOnly(value, 14))}
														inputMode="numeric"
													/>
												</SubGroup>
												<SubGroup title="Non-Individual Signatory">
													<TextControl
														id="bir-0619-e-non-individual-name"
														label="Name"
														value={form.nonIndividualSignatoryName}
														onChange={value =>
															setField(
																"nonIndividualSignatoryName",
																value.toUpperCase().slice(0, 100)
															)
														}
													/>
													<TextControl
														id="bir-0619-e-non-individual-title"
														label="Title / Designation"
														value={form.nonIndividualTitle}
														onChange={value =>
															setField("nonIndividualTitle", value.toUpperCase().slice(0, 60))
														}
													/>
													<TextControl
														id="bir-0619-e-non-individual-tin"
														label="TIN"
														value={form.nonIndividualTin}
														onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
														inputMode="numeric"
													/>
												</SubGroup>
												<SubGroup title="Tax Agent Accreditation">
													<TextControl
														id="bir-0619-e-accreditation"
														label="Accreditation No. / Attorney's Roll No."
														value={form.taxAgentAccreditationNo}
														onChange={value =>
															setField("taxAgentAccreditationNo", value.toUpperCase().slice(0, 50))
														}
													/>
													<TextControl
														id="bir-0619-e-accreditation-issue"
														label="Date of Issue"
														type="date"
														value={form.accreditationDateOfIssue}
														onChange={value => setField("accreditationDateOfIssue", value)}
													/>
													<TextControl
														id="bir-0619-e-accreditation-expiry"
														label="Date of Expiry"
														type="date"
														value={form.accreditationDateOfExpiry}
														onChange={value => setField("accreditationDateOfExpiry", value)}
													/>
												</SubGroup>
											</Section>

											<Section
												title="Part III - Details of Payment"
												description="Payment instrument details. Leave unused methods blank."
											>
												<div className="space-y-3">
													<PaymentRow title="19 - Cash / Bank Debit Memo">
														<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id="bir-0619-e-cash-bank"
																label="Drawee Bank / Agency"
																value={form.cashBankAgency}
																onChange={value =>
																	setField("cashBankAgency", value.toUpperCase().slice(0, 60))
																}
															/>
															<TextControl
																id="bir-0619-e-cash-number"
																label="Number"
																value={form.cashNumber}
																onChange={value =>
																	setField("cashNumber", value.toUpperCase().slice(0, 30))
																}
															/>
															<TextControl
																id="bir-0619-e-cash-date"
																label="Date"
																type="date"
																value={form.cashDate}
																onChange={value => setField("cashDate", value)}
															/>
															<TextControl
																id="bir-0619-e-cash-amount"
																label="Amount"
																value={form.cashAmount}
																onChange={value => setAmount("cashAmount", value)}
																inputMode="decimal"
																prefix="₱"
															/>
														</div>
													</PaymentRow>

													<PaymentRow title="20 - Check">
														<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id="bir-0619-e-check-bank"
																label="Drawee Bank / Agency"
																value={form.checkBankAgency}
																onChange={value =>
																	setField("checkBankAgency", value.toUpperCase().slice(0, 60))
																}
															/>
															<TextControl
																id="bir-0619-e-check-number"
																label="Number"
																value={form.checkNumber}
																onChange={value =>
																	setField("checkNumber", value.toUpperCase().slice(0, 30))
																}
															/>
															<TextControl
																id="bir-0619-e-check-date"
																label="Date"
																type="date"
																value={form.checkDate}
																onChange={value => setField("checkDate", value)}
															/>
															<TextControl
																id="bir-0619-e-check-amount"
																label="Amount"
																value={form.checkAmount}
																onChange={value => setAmount("checkAmount", value)}
																inputMode="decimal"
																prefix="₱"
															/>
														</div>
													</PaymentRow>

													<PaymentRow title="21 - Tax Debit Memo">
														<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id="bir-0619-e-tdm-bank"
																label="Drawee Bank / Agency"
																value={form.taxDebitMemoBankAgency}
																onChange={value =>
																	setField("taxDebitMemoBankAgency", value.toUpperCase().slice(0, 60))
																}
															/>
															<TextControl
																id="bir-0619-e-tdm-number"
																label="Number"
																value={form.taxDebitMemoNumber}
																onChange={value =>
																	setField("taxDebitMemoNumber", value.toUpperCase().slice(0, 30))
																}
															/>
															<TextControl
																id="bir-0619-e-tdm-date"
																label="Date"
																type="date"
																value={form.taxDebitMemoDate}
																onChange={value => setField("taxDebitMemoDate", value)}
															/>
															<TextControl
																id="bir-0619-e-tdm-amount"
																label="Amount"
																value={form.taxDebitMemoAmount}
																onChange={value => setAmount("taxDebitMemoAmount", value)}
																inputMode="decimal"
																prefix="₱"
															/>
														</div>
													</PaymentRow>

													<PaymentRow title="22 - Others">
														<div data-bir-0619-e-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id="bir-0619-e-others-particulars"
																label="Particulars"
																value={form.othersParticulars}
																onChange={value =>
																	setField("othersParticulars", value.toUpperCase().slice(0, 60))
																}
															/>
															<TextControl
																id="bir-0619-e-others-bank"
																label="Drawee Bank / Agency"
																value={form.othersBankAgency}
																onChange={value =>
																	setField("othersBankAgency", value.toUpperCase().slice(0, 60))
																}
															/>
															<TextControl
																id="bir-0619-e-others-number"
																label="Number"
																value={form.othersNumber}
																onChange={value =>
																	setField("othersNumber", value.toUpperCase().slice(0, 30))
																}
															/>
															<TextControl
																id="bir-0619-e-others-date"
																label="Date"
																type="date"
																value={form.othersDate}
																onChange={value => setField("othersDate", value)}
															/>
															<TextControl
																id="bir-0619-e-others-amount"
																label="Amount"
																value={form.othersAmount}
																onChange={value => setAmount("othersAmount", value)}
																inputMode="decimal"
																prefix="₱"
															/>
														</div>
													</PaymentRow>

													<div className="space-y-1.5">
														<Label htmlFor="bir-0619-e-machine-validation">
															Machine Validation / Revenue Official Receipt Details
														</Label>
														<Textarea
															id="bir-0619-e-machine-validation"
																														disabled={inputsLocked || !monthValid || Boolean(blockedReason)}
															value={form.machineValidationDetails}
															onChange={event =>
																setField("machineValidationDetails", event.target.value.slice(0, 500))
															}
															maxLength={500}
															rows={4}
															placeholder="Machine validation / ROR details (optional)."
														/>
														<p className="text-xs text-muted-foreground">
															Optional. Up to 500 characters.
														</p>
													</div>
												</div>
											</Section>
										</fieldset>
									</LockedContext.Provider>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-0619-e-preview-panel"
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
											title="BIR Form 0619-E PDF preview"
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
							href={BIR_0619_E_TEMPLATE_URL}
							download
							className="border-border bg-background hover:bg-muted inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-sm font-medium transition"
						>
							Download Blank PDF
						</a>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isSaving || isSubmitting}
						>
							Cancel
						</Button>
						<Button
							type="button"
							variant="secondary"
														className={readOnly ? "hidden" : undefined}
							onClick={onSave}
							disabled={isSaving || isSubmitting || readOnly || Boolean(blockedReason)}
						>
							{isSaving && !isSubmitting ? "Saving…" : "Save Draft"}
						</Button>
						{/* Submission exists only for a form that is already saved as a draft. */}
						{editing && !readOnly ? (
							<Button
								type="button"
																onClick={onSubmit}
								disabled={isSaving || isSubmitting || readOnly || Boolean(blockedReason)}
							>
								{isSubmitting ? "Submitting…" : "Submit"}
							</Button>
						) : null}
						<Button
							type="button"
							onClick={onDownload}
							disabled={isGenerating || isSaving || isSubmitting}
						>
							{isGenerating ? "Filling PDF..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
						<DialogTitle>Filled BIR Form No. 0619-E Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 0619-E PDF preview"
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
