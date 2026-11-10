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
import { normalizeBirRate } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateRegularTaxes,
	calculateTaxDue,
	calculateTotalAmountDue,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxes,
	calculateTreatyRowTax,
	calculateTreatyTaxes,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir1601FQForm,
	type Bir1601FQFormData,
} from "./1601-fq-model"
import { BIR_1601_FQ_TEMPLATE_URL } from "./1601-fq-pdf"

export const Bir1601FQGeneratedContext = createContext(false)

type Bir1601FQFormModalProps = {
	open: boolean
	editing: boolean
	form: Bir1601FQFormData
	onFormChange: (form: Bir1601FQFormData) => void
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
	const generated = useContext(Bir1601FQGeneratedContext)
	readOnly =
		readOnly ||
		(generated &&
			/bir-1601-fq-(year|tin|rdo|agent-name|address|zip|contact|email|tax-relief|regular-|schedule-|first-remittance|second-remittance|previous-remittance)/.test(
				id
			))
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
}: {
	id: string
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
}) {
	const generated = useContext(Bir1601FQGeneratedContext)
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				disabled={generated && /bir-1601-fq-(quarter|amended|withheld|treaty)/.test(id)}
				id={id}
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
			data-bir-1601-fq-section={title}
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

export function Bir1601FQFormModal({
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
}: Bir1601FQFormModalProps) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1601FQForm(form)
	const regularTaxes = calculateRegularTaxes(form)
	const treatyTaxes = calculateTreatyTaxes(form)
	const totalTaxes = calculateTotalTaxes(form)
	const totalRemittances = calculateTotalRemittances(form)
	const taxDue = calculateTaxDue(form)
	const totalPenalties = calculateTotalPenalties(form)
	const totalAmountDue = calculateTotalAmountDue(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1601FQFormData>(key: Key, value: Bir1601FQFormData[Key]) {
		if (
			form.fqVersion === 1 &&
			[
				"year",
				"quarter",
				"amendedReturn",
				"taxesWithheld",
				"regularTaxRows",
				"treatyScheduleRows",
				"firstMonthRemittance",
				"secondMonthRemittance",
				"previouslyFiledRemittance",
				"taxTreatyPayees",
				"taxReliefSpecification",
				"tin",
				"withholdingAgentName",
				"registeredAddress",
				"zipCode",
				"rdoCode",
				"contactNumber",
				"emailAddress",
			].includes(key)
		)
			return
		onFormChange({ ...form, [key]: value })
	}

	function setAmount(
		key:
			| "firstMonthRemittance"
			| "secondMonthRemittance"
			| "previouslyFiledRemittance"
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

	function setRegularRow(
		index: number,
		key: keyof Bir1601FQFormData["regularTaxRows"][number],
		value: string
	) {
		const regularTaxRows = form.regularTaxRows.map((row, rowIndex) =>
			rowIndex === index ? { ...row, [key]: value } : row
		)
		setField("regularTaxRows", regularTaxRows)
	}

	function setTreatyRow(
		index: number,
		key: keyof Bir1601FQFormData["treatyScheduleRows"][number],
		value: string
	) {
		const treatyScheduleRows = form.treatyScheduleRows.map((row, rowIndex) =>
			rowIndex === index ? { ...row, [key]: value } : row
		)
		setField("treatyScheduleRows", treatyScheduleRows)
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
							BIR Form 1601-FQ editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1601-FQ - Quarterly Remittance Return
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
							<Card data-testid="bir-1601-fq-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1601-FQ - Quarterly Remittance Return</CardTitle>
									<CardDescription>
										Fields below mirror the September 2020 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<fieldset
										disabled={readOnly || isSaving || isAutoFilling}
										className="min-w-0 space-y-6"
									>
										{form.fqVersion === 1 && (
											<Section title="Generated source review">
												<p className="text-muted-foreground text-sm">
													Amounts come from the reviewed quarterly register. Correct sources and
													refresh the draft to change them.
												</p>
												<TextControl
													id="bir-1601-fq-last-name"
													label="Withholding agent's last name (individuals only, page 2)"
													value={form.pageTwoLastName ?? ""}
													onChange={value => setField("pageTwoLastName", value)}
												/>
												<Choice
													id="bir-1601-fq-confirm"
													label="I verified the filing details, signatory, relief, attachments and penalties. This does not file or pay the return."
													checked={form.filingDetailsConfirmed === true}
													onChange={value => setField("filingDetailsConfirmed", value)}
												/>
											</Section>
										)}
										<Section title="Return Details">
											<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-fq-year"
													label="For the Year"
													value={form.year}
													onChange={value => setField("year", digitsOnly(value, 4))}
													inputMode="numeric"
													maxLength={4}
													error={errors.year}
												/>
												<TextControl
													id="bir-1601-fq-sheets"
													label="No. of Sheet/s Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 3))}
													inputMode="numeric"
													maxLength={3}
												/>
												<ChoiceGroup legend="Quarter">
													{(["1", "2", "3", "4"] as const).map(quarter => (
														<Choice
															key={quarter}
															id={`bir-1601-fq-quarter-${quarter}`}
															label={`${quarter}${quarter === "1" ? "st" : quarter === "2" ? "nd" : quarter === "3" ? "rd" : "th"} Quarter`}
															checked={form.quarter === quarter}
															onChange={checked => {
																if (checked) setField("quarter", quarter)
															}}
														/>
													))}
												</ChoiceGroup>
												<ChoiceGroup legend="Amended Return?">
													<Choice
														id="bir-1601-fq-amended-yes"
														label="Amended Return - Yes"
														checked={form.amendedReturn === "yes"}
														onChange={checked => {
															if (checked) setField("amendedReturn", "yes")
														}}
													/>
													<Choice
														id="bir-1601-fq-amended-no"
														label="Amended Return - No"
														checked={form.amendedReturn === "no"}
														onChange={checked => {
															if (checked) setField("amendedReturn", "no")
														}}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="Any Taxes Withheld?">
													<Choice
														id="bir-1601-fq-withheld-yes"
														label="Any Taxes Withheld - Yes"
														checked={form.taxesWithheld === "yes"}
														onChange={checked => {
															if (checked) setField("taxesWithheld", "yes")
														}}
													/>
													<Choice
														id="bir-1601-fq-withheld-no"
														label="Any Taxes Withheld - No"
														checked={form.taxesWithheld === "no"}
														onChange={checked => {
															if (checked) setField("taxesWithheld", "no")
														}}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-fq-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1601-fq-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-1601-fq-agent-name"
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
														id="bir-1601-fq-address"
														label="Registered Address"
														value={form.registeredAddress}
														onChange={value =>
															setField("registeredAddress", value.toUpperCase().slice(0, 71))
														}
														maxLength={71}
														error={errors.registeredAddress}
													/>
												</div>
												<TextControl
													id="bir-1601-fq-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1601-fq-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value.slice(0, 24))}
													inputMode="tel"
													maxLength={24}
												/>
												<ChoiceGroup legend="Category of Withholding Agent">
													<Choice
														id="bir-1601-fq-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => {
															if (checked) setField("category", "private")
														}}
													/>
													<Choice
														id="bir-1601-fq-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => {
															if (checked) setField("category", "government")
														}}
													/>
												</ChoiceGroup>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-1601-fq-email"
														label="Email Address"
														type="email"
														value={form.emailAddress}
														onChange={value =>
															setField("emailAddress", value.toUpperCase().slice(0, 34))
														}
														inputMode="email"
														maxLength={34}
														error={errors.emailAddress}
													/>
												</div>
												<ChoiceGroup legend="Payees Availing of Tax Relief">
													<Choice
														id="bir-1601-fq-treaty-yes"
														label="Tax Treaty Payees - Yes"
														checked={form.taxTreatyPayees === "yes"}
														onChange={checked => {
															if (checked) setField("taxTreatyPayees", "yes")
														}}
													/>
													<Choice
														id="bir-1601-fq-treaty-no"
														label="Tax Treaty Payees - No"
														checked={form.taxTreatyPayees === "no"}
														onChange={checked => {
															if (checked) setField("taxTreatyPayees", "no")
														}}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1601-fq-tax-relief"
													label="Tax Relief Specification"
													value={form.taxReliefSpecification}
													onChange={value =>
														setField("taxReliefSpecification", value.toUpperCase().slice(0, 80))
													}
												/>
											</div>
										</Section>

										<Section title="Part II - Computation of Tax">
											<div className="space-y-3">
												{form.regularTaxRows.map((row, index) => (
													<PaymentRow
														key={index}
														title={`${14 + index} - Regular Tax Row ${index + 1}`}
													>
														<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id={`bir-1601-fq-regular-${index}-atc`}
																label={`Regular Row ${index + 1} - ATC`}
																value={row.atc}
																onChange={value =>
																	setRegularRow(index, "atc", value.toUpperCase().slice(0, 8))
																}
															/>
															<TextControl
																id={`bir-1601-fq-regular-${index}-base`}
																label={`Regular Row ${index + 1} - Tax Base`}
																value={row.taxBase}
																onChange={value =>
																	setRegularRow(index, "taxBase", normalizeAmount(value))
																}
																inputMode="decimal"
															/>
															<TextControl
																id={`bir-1601-fq-regular-${index}-rate`}
																label={`Regular Row ${index + 1} - Tax Rate`}
																value={row.taxRate}
																onChange={value =>
																	setRegularRow(index, "taxRate", normalizeBirRate(value))
																}
																inputMode="decimal"
															/>
															<TextControl
																id={`bir-1601-fq-regular-${index}-withheld`}
																label={`Regular Row ${index + 1} - Tax Withheld`}
																value={row.taxWithheld}
																onChange={value =>
																	setRegularRow(index, "taxWithheld", normalizeAmount(value))
																}
																inputMode="decimal"
															/>
														</div>
													</PaymentRow>
												))}
											</div>
											<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-fq-regular-total"
													label="Taxes Withheld at Regular Rates"
													value={formatMoney(regularTaxes)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-treaty-total"
													label="Taxes Withheld at Tax Treaty Rates"
													value={formatMoney(treatyTaxes)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-total-taxes"
													label="Total Taxes Withheld for the Quarter"
													value={formatMoney(totalTaxes)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-first-remittance"
													label="First Month Remittance"
													value={form.firstMonthRemittance}
													onChange={value => setAmount("firstMonthRemittance", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-second-remittance"
													label="Second Month Remittance"
													value={form.secondMonthRemittance}
													onChange={value => setAmount("secondMonthRemittance", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-previous-remittance"
													label="Previously Filed Return Remittance"
													value={form.previouslyFiledRemittance}
													onChange={value => setAmount("previouslyFiledRemittance", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-total-remittances"
													label="Total Remittances Made"
													value={formatMoney(totalRemittances)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-tax-due"
													label="Tax Still Due / Over-remittance"
													value={formatMoney(taxDue)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-surcharge"
													label="Surcharge"
													value={form.surcharge}
													onChange={value => setAmount("surcharge", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-interest"
													label="Interest"
													value={form.interest}
													onChange={value => setAmount("interest", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-compromise"
													label="Compromise"
													value={form.compromise}
													onChange={value => setAmount("compromise", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1601-fq-total-penalties"
													label="Total Penalties"
													value={formatMoney(totalPenalties)}
													readOnly
												/>
												<TextControl
													id="bir-1601-fq-total-amount-due"
													label="Total Amount Still Due / Over-remittance"
													value={formatMoney(totalAmountDue)}
													readOnly
												/>
											</div>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-fq-individual-name"
													label="Individual Signatory Name"
													value={form.individualSignatoryName}
													onChange={value =>
														setField("individualSignatoryName", value.toUpperCase().slice(0, 100))
													}
												/>
												<TextControl
													id="bir-1601-fq-individual-title"
													label="Individual Title / Designation"
													value={form.individualTitle}
													onChange={value =>
														setField("individualTitle", value.toUpperCase().slice(0, 60))
													}
												/>
												<TextControl
													id="bir-1601-fq-individual-tin"
													label="Individual TIN"
													value={form.individualTin}
													onChange={value => setField("individualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-1601-fq-non-individual-name"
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
													id="bir-1601-fq-non-individual-title"
													label="Non-Individual Title / Designation"
													value={form.nonIndividualTitle}
													onChange={value =>
														setField("nonIndividualTitle", value.toUpperCase().slice(0, 60))
													}
												/>
												<TextControl
													id="bir-1601-fq-non-individual-tin"
													label="Non-Individual TIN"
													value={form.nonIndividualTin}
													onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-1601-fq-accreditation"
													label="Tax Agent Accreditation No. / Attorney's Roll No."
													value={form.taxAgentAccreditationNo}
													onChange={value =>
														setField("taxAgentAccreditationNo", value.toUpperCase().slice(0, 50))
													}
												/>
												<TextControl
													id="bir-1601-fq-accreditation-issue"
													label="Accreditation Date of Issue"
													type="date"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
												/>
												<TextControl
													id="bir-1601-fq-accreditation-expiry"
													label="Accreditation Date of Expiry"
													type="date"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
												/>
											</div>
										</Section>

										<Section title="Part III - Details of Payment">
											<div className="space-y-3">
												<PaymentRow title="33 - Cash / Bank Debit Memo">
													<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-1601-fq-cash-bank"
															label="Cash / Bank Debit Memo - Drawee Bank / Agency"
															value={form.cashBankAgency}
															onChange={value =>
																setField("cashBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-1601-fq-cash-number"
															label="Cash / Bank Debit Memo - Number"
															value={form.cashNumber}
															onChange={value =>
																setField("cashNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-1601-fq-cash-date"
															label="Cash / Bank Debit Memo - Date"
															type="date"
															value={form.cashDate}
															onChange={value => setField("cashDate", value)}
														/>
														<TextControl
															id="bir-1601-fq-cash-amount"
															label="Cash / Bank Debit Memo - Amount"
															value={form.cashAmount}
															onChange={value => setAmount("cashAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="34 - Check">
													<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-1601-fq-check-bank"
															label="Check - Drawee Bank / Agency"
															value={form.checkBankAgency}
															onChange={value =>
																setField("checkBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-1601-fq-check-number"
															label="Check - Number"
															value={form.checkNumber}
															onChange={value =>
																setField("checkNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-1601-fq-check-date"
															label="Check - Date"
															type="date"
															value={form.checkDate}
															onChange={value => setField("checkDate", value)}
														/>
														<TextControl
															id="bir-1601-fq-check-amount"
															label="Check - Amount"
															value={form.checkAmount}
															onChange={value => setAmount("checkAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="35 - Tax Debit Memo">
													<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-1601-fq-tdm-bank"
															label="Tax Debit Memo - Drawee Bank / Agency"
															value={form.taxDebitMemoBankAgency}
															onChange={value =>
																setField("taxDebitMemoBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-1601-fq-tdm-number"
															label="Tax Debit Memo - Number"
															value={form.taxDebitMemoNumber}
															onChange={value =>
																setField("taxDebitMemoNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-1601-fq-tdm-date"
															label="Tax Debit Memo - Date"
															type="date"
															value={form.taxDebitMemoDate}
															onChange={value => setField("taxDebitMemoDate", value)}
														/>
														<TextControl
															id="bir-1601-fq-tdm-amount"
															label="Tax Debit Memo - Amount"
															value={form.taxDebitMemoAmount}
															onChange={value => setAmount("taxDebitMemoAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="36 - Others">
													<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-1601-fq-others-particulars"
															label="Others - Particulars"
															value={form.othersParticulars}
															onChange={value =>
																setField("othersParticulars", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-1601-fq-others-bank"
															label="Others - Drawee Bank / Agency"
															value={form.othersBankAgency}
															onChange={value =>
																setField("othersBankAgency", value.toUpperCase().slice(0, 60))
															}
														/>
														<TextControl
															id="bir-1601-fq-others-number"
															label="Others - Number"
															value={form.othersNumber}
															onChange={value =>
																setField("othersNumber", value.toUpperCase().slice(0, 30))
															}
														/>
														<TextControl
															id="bir-1601-fq-others-date"
															label="Others - Date"
															type="date"
															value={form.othersDate}
															onChange={value => setField("othersDate", value)}
														/>
														<TextControl
															id="bir-1601-fq-others-amount"
															label="Others - Amount"
															value={form.othersAmount}
															onChange={value => setAmount("othersAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<div className="space-y-1.5">
													<Label htmlFor="bir-1601-fq-machine-validation">
														Machine Validation / Revenue Official Receipt Details
													</Label>
													<Textarea
														id="bir-1601-fq-machine-validation"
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

										<Section title="Part IV - Schedule 1">
											<div className="space-y-3">
												{form.treatyScheduleRows.map((row, index) => (
													<PaymentRow key={index} title={`Schedule Row ${index + 1}`}>
														<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id={`bir-1601-fq-schedule-${index}-treaty`}
																label={`Schedule Row ${index + 1} - Treaty Code / Country`}
																value={row.treatyCodeCountry}
																onChange={value =>
																	setTreatyRow(
																		index,
																		"treatyCodeCountry",
																		value.toUpperCase().slice(0, 60)
																	)
																}
															/>
															<TextControl
																id={`bir-1601-fq-schedule-${index}-atc`}
																label={`Schedule Row ${index + 1} - ATC`}
																value={row.atc}
																onChange={value =>
																	setTreatyRow(index, "atc", value.toUpperCase().slice(0, 8))
																}
															/>
															<TextControl
																id={`bir-1601-fq-schedule-${index}-nature`}
																label={`Schedule Row ${index + 1} - Nature of Income Payment`}
																value={row.natureOfIncome}
																onChange={value =>
																	setTreatyRow(
																		index,
																		"natureOfIncome",
																		value.toUpperCase().slice(0, 100)
																	)
																}
															/>
															<TextControl
																id={`bir-1601-fq-schedule-${index}-income`}
																label={`Schedule Row ${index + 1} - Amount of Income Payment`}
																value={row.incomePayment}
																onChange={value =>
																	setTreatyRow(index, "incomePayment", normalizeAmount(value))
																}
																inputMode="decimal"
															/>
															<TextControl
																id={`bir-1601-fq-schedule-${index}-rate`}
																label={`Schedule Row ${index + 1} - Tax Rate`}
																value={row.taxRate}
																onChange={value =>
																	setTreatyRow(index, "taxRate", normalizeBirRate(value))
																}
																inputMode="decimal"
															/>
															<TextControl
																id={`bir-1601-fq-schedule-${index}-withheld`}
																label={`Schedule Row ${index + 1} - Amount of Tax Withheld`}
																value={formatMoney(calculateTreatyRowTax(row))}
																readOnly
															/>
														</div>
													</PaymentRow>
												))}
												<div data-bir-1601-fq-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-1601-fq-schedule-total"
														label="Total Tax Treaty Withholding"
														value={formatMoney(treatyTaxes)}
														readOnly
													/>
												</div>
											</div>
										</Section>
									</fieldset>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1601-fq-preview-panel"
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
											title="BIR Form 1601-FQ PDF preview"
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
							href={BIR_1601_FQ_TEMPLATE_URL}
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
						<DialogTitle>Filled BIR Form No. 1601-FQ Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 1601-FQ PDF preview"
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
