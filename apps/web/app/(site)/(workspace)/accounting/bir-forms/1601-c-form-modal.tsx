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
	calculateNetTaxable,
	calculateScheduleRowAdjustment,
	calculateTaxDue,
	calculateTaxesForRemittance,
	calculateTotalAdjustment,
	calculateTotalAmountDue,
	calculateTotalNonTaxable,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxable,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir1601CForm,
	type Bir1601CFormData,
} from "./1601-c-model"
import { BIR_1601_C_TEMPLATE_URL } from "./1601-c-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1601CFormData
	onFormChange: (form: Bir1601CFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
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
	readOnly,
	type = "text",
}: TextControlProps) {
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
				readOnly={readOnly}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? `${id}-error` : undefined}
				className={readOnly ? "bg-muted/50 font-medium" : undefined}
			/>
			{error ? (
				<p id={`${id}-error`} role="alert" className="text-destructive text-xs">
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
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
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
			data-bir-1601-c-section={title}
			className="space-y-4 border-t pt-5 first:border-t-0 first:pt-0"
		>
			<h2 className="text-sm font-semibold">{title}</h2>
			{children}
		</section>
	)
}

function Group({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="bg-muted/20 space-y-3 rounded-lg border p-3">
			<h3 className="text-xs font-semibold tracking-wide uppercase">{title}</h3>
			{children}
		</div>
	)
}

export function Bir1601CFormModal({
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
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1601CForm(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1601CFormData>(key: Key, value: Bir1601CFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setTextField(key: keyof Bir1601CFormData, value: string) {
		onFormChange({ ...form, [key]: value })
	}

	function setAmount(key: keyof Bir1601CFormData, value: string) {
		setTextField(key, normalizeAmount(value))
	}

	function setAdjustmentRow(
		index: number,
		key: keyof Bir1601CFormData["adjustmentRows"][number],
		value: string
	) {
		setField(
			"adjustmentRows",
			form.adjustmentRows.map((row, rowIndex) =>
				rowIndex === index ? { ...row, [key]: value } : row
			)
		)
	}

	const calculationFields = [
		["totalCompensation", "Total Amount of Compensation", form.totalCompensation, false],
		["statutoryMinimumWage", "Statutory Minimum Wage for MWEs", form.statutoryMinimumWage, false],
		[
			"holidayAndHazardPay",
			"Holiday, Overtime, Night Shift Differential and Hazard Pay",
			form.holidayAndHazardPay,
			false,
		],
		["thirteenthMonthPay", "13th Month Pay and Other Benefits", form.thirteenthMonthPay, false],
		["deMinimisBenefits", "De Minimis Benefits", form.deMinimisBenefits, false],
		[
			"mandatoryContributions",
			"Mandatory Contributions and Union Dues",
			form.mandatoryContributions,
			false,
		],
		[
			"otherNonTaxableAmount",
			"Other Non-Taxable Compensation - Amount",
			form.otherNonTaxableAmount,
			false,
		],
		[
			"totalNonTaxable",
			"Total Non-Taxable Compensation",
			formatMoney(calculateTotalNonTaxable(form)),
			true,
		],
		["totalTaxable", "Total Taxable Compensation", formatMoney(calculateTotalTaxable(form)), true],
		[
			"taxableNotSubjectToWithholding",
			"Taxable Compensation Not Subject to Withholding Tax",
			form.taxableNotSubjectToWithholding,
			false,
		],
		["netTaxable", "Net Taxable Compensation", formatMoney(calculateNetTaxable(form)), true],
		["totalTaxesWithheld", "Total Taxes Withheld", form.totalTaxesWithheld, false],
		[
			"adjustment",
			"Adjustment from Previous Months",
			formatMoney(calculateTotalAdjustment(form)),
			true,
		],
		[
			"taxesForRemittance",
			"Taxes Withheld for Remittance",
			formatMoney(calculateTaxesForRemittance(form)),
			true,
		],
		[
			"previouslyFiledRemittance",
			"Previously Filed Return Remittance",
			form.previouslyFiledRemittance,
			false,
		],
		["otherRemittanceAmount", "Other Remittances - Amount", form.otherRemittanceAmount, false],
		[
			"totalRemittances",
			"Total Tax Remittances Made",
			formatMoney(calculateTotalRemittances(form)),
			true,
		],
		["taxDue", "Tax Still Due / Over-remittance", formatMoney(calculateTaxDue(form)), true],
		["surcharge", "Surcharge", form.surcharge, false],
		["interest", "Interest", form.interest, false],
		["compromise", "Compromise", form.compromise, false],
		["totalPenalties", "Total Penalties", formatMoney(calculateTotalPenalties(form)), true],
		[
			"totalAmountDue",
			"Total Amount Still Due / Over-remittance",
			formatMoney(calculateTotalAmountDue(form)),
			true,
		],
	] as const

	const paymentGroups = [
		{
			title: "37 - Cash / Bank Debit Memo",
			prefix: "cash",
			labels: [
				"Cash / Bank Debit Memo - Drawee Bank / Agency",
				"Cash / Bank Debit Memo - Number",
				"Cash / Bank Debit Memo - Date",
				"Cash / Bank Debit Memo - Amount",
			],
			keys: ["cashBankAgency", "cashNumber", "cashDate", "cashAmount"],
		},
		{
			title: "38 - Check",
			prefix: "check",
			labels: ["Check - Drawee Bank / Agency", "Check - Number", "Check - Date", "Check - Amount"],
			keys: ["checkBankAgency", "checkNumber", "checkDate", "checkAmount"],
		},
		{
			title: "39 - Tax Debit Memo",
			prefix: "tdm",
			labels: [
				"Tax Debit Memo - Drawee Bank / Agency",
				"Tax Debit Memo - Number",
				"Tax Debit Memo - Date",
				"Tax Debit Memo - Amount",
			],
			keys: [
				"taxDebitMemoBankAgency",
				"taxDebitMemoNumber",
				"taxDebitMemoDate",
				"taxDebitMemoAmount",
			],
		},
	] as const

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
							BIR Form 1601-C editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1601-C - Monthly Remittance Return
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
							<Card data-testid="bir-1601-c-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1601-C - Monthly Remittance Return</CardTitle>
									<CardDescription>
										Fields below mirror both pages of the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<fieldset disabled={readOnly || isSaving} className="min-w-0 space-y-6">
										<Section title="Return Details">
											<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-c-month"
													label="For the Month"
													type="month"
													value={form.month}
													onChange={value => setField("month", value)}
													error={errors.month}
												/>
												<TextControl
													id="bir-1601-c-tax-type-code"
													label="Tax Type Code"
													value={form.taxTypeCode}
													onChange={value =>
														setField(
															"taxTypeCode",
															value
																.replace(/[^a-z0-9]/gi, "")
																.toUpperCase()
																.slice(0, 5)
														)
													}
													maxLength={5}
												/>
												<TextControl
													id="bir-1601-c-sheets"
													label="No. of Sheet/s Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 3))}
													inputMode="numeric"
												/>
												<ChoiceGroup legend="Amended Return?">
													<Choice
														id="bir-1601-c-amended-yes"
														label="Amended Return - Yes"
														checked={form.amendedReturn === "yes"}
														onChange={checked => checked && setField("amendedReturn", "yes")}
													/>
													<Choice
														id="bir-1601-c-amended-no"
														label="Amended Return - No"
														checked={form.amendedReturn === "no"}
														onChange={checked => checked && setField("amendedReturn", "no")}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="Any Taxes Withheld?">
													<Choice
														id="bir-1601-c-withheld-yes"
														label="Any Taxes Withheld - Yes"
														checked={form.taxesWithheld === "yes"}
														onChange={checked => checked && setField("taxesWithheld", "yes")}
													/>
													<Choice
														id="bir-1601-c-withheld-no"
														label="Any Taxes Withheld - No"
														checked={form.taxesWithheld === "no"}
														onChange={checked => checked && setField("taxesWithheld", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-c-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1601-c-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-1601-c-agent-name"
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
														id="bir-1601-c-address"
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
													id="bir-1601-c-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1601-c-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value.slice(0, 24))}
													inputMode="tel"
												/>
												<ChoiceGroup legend="Category of Withholding Agent">
													<Choice
														id="bir-1601-c-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => checked && setField("category", "private")}
													/>
													<Choice
														id="bir-1601-c-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => checked && setField("category", "government")}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1601-c-email"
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
												<ChoiceGroup legend="Payees Availing of Tax Relief">
													<Choice
														id="bir-1601-c-treaty-yes"
														label="Tax Treaty Payees - Yes"
														checked={form.taxTreatyPayees === "yes"}
														onChange={checked => checked && setField("taxTreatyPayees", "yes")}
													/>
													<Choice
														id="bir-1601-c-treaty-no"
														label="Tax Treaty Payees - No"
														checked={form.taxTreatyPayees === "no"}
														onChange={checked => checked && setField("taxTreatyPayees", "no")}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1601-c-tax-relief"
													label="Tax Relief Specification"
													value={form.taxReliefSpecification}
													onChange={value =>
														setField("taxReliefSpecification", value.toUpperCase().slice(0, 100))
													}
												/>
											</div>
										</Section>

										<Section title="Part II - Computation of Tax">
											<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-c-other-nontax-spec"
													label="Other Non-Taxable Compensation - Specification"
													value={form.otherNonTaxableSpecification}
													onChange={value =>
														setField(
															"otherNonTaxableSpecification",
															value.toUpperCase().slice(0, 100)
														)
													}
												/>
												<TextControl
													id="bir-1601-c-other-remit-spec"
													label="Other Remittances - Specification"
													value={form.otherRemittanceSpecification}
													onChange={value =>
														setField(
															"otherRemittanceSpecification",
															value.toUpperCase().slice(0, 100)
														)
													}
												/>
												{calculationFields.map(([key, label, value, readOnly]) => (
													<TextControl
														key={key}
														id={`bir-1601-c-${key}`}
														label={label}
														value={value}
														readOnly={readOnly}
														onChange={readOnly ? undefined : nextValue => setAmount(key, nextValue)}
														inputMode="decimal"
													/>
												))}
											</div>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												{(
													[
														["individualSignatoryName", "Individual Signatory Name"],
														["individualTitle", "Individual Title / Designation"],
														["individualTin", "Individual TIN"],
														["nonIndividualSignatoryName", "Non-Individual Signatory Name"],
														["nonIndividualTitle", "Non-Individual Title / Designation"],
														["nonIndividualTin", "Non-Individual TIN"],
														[
															"taxAgentAccreditationNo",
															"Tax Agent Accreditation No. / Attorney's Roll No.",
														],
													] as const
												).map(([key, label]) => (
													<TextControl
														key={key}
														id={`bir-1601-c-${key}`}
														label={label}
														value={form[key as keyof Bir1601CFormData] as string}
														onChange={value =>
															setTextField(
																key as keyof Bir1601CFormData,
																key.toLowerCase().includes("tin")
																	? digitsOnly(value, 14)
																	: value.toUpperCase().slice(0, 100)
															)
														}
													/>
												))}
												<TextControl
													id="bir-1601-c-accreditation-issue"
													label="Accreditation Date of Issue"
													type="date"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
												/>
												<TextControl
													id="bir-1601-c-accreditation-expiry"
													label="Accreditation Date of Expiry"
													type="date"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
												/>
											</div>
										</Section>

										<Section title="Part III - Details of Payment">
											<div className="space-y-3">
												{paymentGroups.map(group => (
													<Group key={group.prefix} title={group.title}>
														<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
															{group.keys.map((key, index) => (
																<TextControl
																	key={key}
																	id={`bir-1601-c-${key}`}
																	label={group.labels[index]!}
																	value={form[key]}
																	type={index === 2 ? "date" : "text"}
																	inputMode={index === 3 ? "decimal" : "text"}
																	onChange={value =>
																		index === 3
																			? setAmount(key, value)
																			: setTextField(
																					key,
																					index === 2 ? value : value.toUpperCase().slice(0, 60)
																				)
																	}
																/>
															))}
														</div>
													</Group>
												))}
												<Group title="40 - Others">
													<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
														{(
															[
																["othersParticulars", "Others - Particulars", "text"],
																["othersBankAgency", "Others - Drawee Bank / Agency", "text"],
																["othersNumber", "Others - Number", "text"],
																["othersDate", "Others - Date", "date"],
																["othersAmount", "Others - Amount", "amount"],
															] as const
														).map(([key, label, kind]) => (
															<TextControl
																key={key}
																id={`bir-1601-c-${key}`}
																label={label}
																value={form[key as keyof Bir1601CFormData] as string}
																type={kind === "date" ? "date" : "text"}
																inputMode={kind === "amount" ? "decimal" : "text"}
																onChange={value =>
																	kind === "amount"
																		? setAmount(key as keyof Bir1601CFormData, value)
																		: setTextField(
																				key as keyof Bir1601CFormData,
																				kind === "date" ? value : value.toUpperCase().slice(0, 60)
																			)
																}
															/>
														))}
													</div>
												</Group>
												<div className="space-y-1.5">
													<Label htmlFor="bir-1601-c-machine-validation">
														Machine Validation / Revenue Official Receipt Details
													</Label>
													<Textarea
														id="bir-1601-c-machine-validation"
														value={form.machineValidationDetails}
														onChange={event =>
															setField("machineValidationDetails", event.target.value.slice(0, 500))
														}
														rows={4}
													/>
												</div>
											</div>
										</Section>

										<Section title="Part IV - Schedule I">
											<div className="space-y-3">
												{form.adjustmentRows.map((row, index) => (
													<Group key={index} title={`Schedule Row ${index + 1}`}>
														<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id={`bir-1601-c-schedule-${index}-month`}
																label={`Schedule Row ${index + 1} - Previous Month`}
																type="month"
																value={row.previousMonth}
																onChange={value => setAdjustmentRow(index, "previousMonth", value)}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-date`}
																label={`Schedule Row ${index + 1} - Date Paid`}
																type="date"
																value={row.datePaid}
																onChange={value => setAdjustmentRow(index, "datePaid", value)}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-bank`}
																label={`Schedule Row ${index + 1} - Drawee Bank / Bank Code / Agency`}
																value={row.bankCodeAgency}
																onChange={value =>
																	setAdjustmentRow(
																		index,
																		"bankCodeAgency",
																		value.toUpperCase().slice(0, 60)
																	)
																}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-number`}
																label={`Schedule Row ${index + 1} - Number`}
																value={row.number}
																onChange={value =>
																	setAdjustmentRow(
																		index,
																		"number",
																		value.toUpperCase().slice(0, 40)
																	)
																}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-paid`}
																label={`Schedule Row ${index + 1} - Tax Paid`}
																value={row.taxPaid}
																inputMode="decimal"
																onChange={value =>
																	setAdjustmentRow(index, "taxPaid", normalizeAmount(value))
																}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-due`}
																label={`Schedule Row ${index + 1} - Tax Due`}
																value={row.shouldBeTaxDue}
																inputMode="decimal"
																onChange={value =>
																	setAdjustmentRow(index, "shouldBeTaxDue", normalizeAmount(value))
																}
															/>
															<TextControl
																id={`bir-1601-c-schedule-${index}-adjustment`}
																label={`Schedule Row ${index + 1} - Adjustment`}
																value={formatMoney(calculateScheduleRowAdjustment(row))}
																readOnly
															/>
														</div>
													</Group>
												))}
												<div data-bir-1601-c-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-1601-c-adjustment-total"
														label="Total Adjustment"
														value={formatMoney(calculateTotalAdjustment(form))}
														readOnly
													/>
												</div>
											</div>
										</Section>
									</fieldset>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1601-c-preview-panel"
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
											title="BIR Form 1601-C PDF preview"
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
							href={BIR_1601_C_TEMPLATE_URL}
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
							disabled={isSaving || readOnly}
						>
							{isSaving ? "Saving…" : "Save Draft"}
						</Button>
						<Button type="button" onClick={onDownload} disabled={isGenerating || isSaving}>
							{isGenerating ? "Filling PDF..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
						<DialogTitle>Filled BIR Form No. 1601-C Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 1601-C PDF preview"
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
