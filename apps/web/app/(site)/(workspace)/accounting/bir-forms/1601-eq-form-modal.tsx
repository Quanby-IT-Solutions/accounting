"use client"

import { Fragment, createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react"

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
	calculateTaxDue,
	calculateTotalAmountDue,
	calculateTotalPenalties,
	calculateTotalRemittances,
	calculateTotalTaxesWithheld,
	digitsOnly,
	formatMoney,
	moneyValue,
	normalizeAmount,
	validateBir1601EQForm,
	type Bir1601EQFormData,
} from "./1601-eq-model"
import { BIR_1601_EQ_TEMPLATE_URL } from "./1601-eq-pdf"

/** Locks every control except the period fields until a valid period is set. */
const LockedContext = createContext(false)

type Props = {
	open: boolean
	editing: boolean
	form: Bir1601EQFormData
	onFormChange: (form: Bir1601EQFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onSubmit?: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	isSubmitting?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	// Set when the backend refuses to calculate the quarter because a monthly
	// 0619-E is not submitted yet; shown inline and locks the return.
	blockedReason?: string | null
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
	readOnly?: boolean
	ignoreLock?: boolean
	disabled?: boolean
	type?: "date" | "email" | "text"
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
	ignoreLock,
	disabled: disabledProp = false,
	type = "text",
}: TextControlProps) {
	const locked = useContext(LockedContext)
	const isDisabled = (locked && !ignoreLock) || disabledProp
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode={inputMode}
				value={value}
				onChange={event => onChange?.(event.target.value)}
				maxLength={maxLength}
				readOnly={readOnly}
				disabled={isDisabled}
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
	ignoreLock = false,
}: {
	id: string
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
	ignoreLock?: boolean
}) {
	const locked = useContext(LockedContext)
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				id={id}
				aria-label={label}
				checked={checked}
				disabled={locked && !ignoreLock}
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
			data-bir-1601-eq-section={title}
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

export function Bir1601EQFormModal({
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
	previewSource,
	previewError,
	blockedReason,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1601EQForm(form)
	const periodValid =
		/^\d{4}$/.test(form.year) && /^[1-4]$/.test(form.quarter) && !errors.year

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1601EQFormData>(key: Key, value: Bir1601EQFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setTextField(key: keyof Bir1601EQFormData, value: string) {
		onFormChange({ ...form, [key]: value })
	}

	function setAmount(key: keyof Bir1601EQFormData, value: string) {
		setTextField(key, normalizeAmount(value))
	}

	function setWithholdingRow(
		index: number,
		key: keyof Bir1601EQFormData["withholdingRows"][number],
		value: string
	) {
		setField(
			"withholdingRows",
			form.withholdingRows.map((row, rowIndex) =>
				rowIndex === index ? { ...row, [key]: value } : row
			)
		)
	}

	const totalTaxes = calculateTotalTaxesWithheld(form)
	const totalRemittances = calculateTotalRemittances(form)
	const taxDue = calculateTaxDue(form)
	const totalPenalties = calculateTotalPenalties(form)
	const totalAmountDue = calculateTotalAmountDue(form)

	const paymentGroups = [
		{
			title: "32 - Cash / Bank Debit Memo",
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
			title: "33 - Check",
			prefix: "check",
			labels: ["Check - Drawee Bank / Agency", "Check - Number", "Check - Date", "Check - Amount"],
			keys: ["checkBankAgency", "checkNumber", "checkDate", "checkAmount"],
		},
		{
			title: "34 - Tax Debit Memo",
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
							BIR Form 1601-EQ editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1601-EQ - Quarterly Remittance Return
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
							<Card data-testid="bir-1601-eq-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1601-EQ - Quarterly Remittance Return</CardTitle>
									<CardDescription>
										Fields below mirror the January 2019 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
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
									) : null}
									<LockedContext.Provider value={!periodValid || Boolean(blockedReason)}>
										<fieldset disabled={readOnly || isSaving} className="min-w-0 space-y-6">
		<Section title="Return Details">
			<div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-4 mb-6 space-y-3">
				<p className="text-sm font-semibold text-primary">
					Set the period (required first)
				</p>
				<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
					<TextControl
						id="bir-1601-eq-year"
						label="For the Year"
						value={form.year}
						onChange={value => setField("year", digitsOnly(value, 4))}
						inputMode="numeric"
						error={errors.year}
						ignoreLock
					/>
					<TextControl
						id="bir-1601-eq-due-date"
						label="Due Date (statutory)"
						type="date"
						value={form.dueDate}
						readOnly
						error={errors.dueDate}
						ignoreLock
					/>
				</div>
				<ChoiceGroup legend="Quarter">
					{(["1", "2", "3", "4"] as const).map(quarter => (
						<Choice
							key={quarter}
							id={`bir-1601-eq-quarter-${quarter}`}
							label={`${quarter}${quarter === "1" ? "st" : quarter === "2" ? "nd" : quarter === "3" ? "rd" : "th"} Quarter`}
							checked={form.quarter === quarter}
							onChange={checked => checked && setField("quarter", quarter)}
							ignoreLock
						/>
					))}
				</ChoiceGroup>
			</div>
			<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
				<TextControl
					id="bir-1601-eq-sheets"
					label="No. of Sheet/s Attached"
					value={form.sheetsAttached}
					onChange={value => setField("sheetsAttached", digitsOnly(value, 3))}
					inputMode="numeric"
				/>
				<div className="sm:col-span-2 space-y-1">
					<label className="flex items-start gap-2 text-sm leading-5">
																				<input
															type="checkbox"
															checked={form.willfulNeglectOrFraud}
															onChange={e => setField("willfulNeglectOrFraud", e.target.checked)}
															disabled={!periodValid}
															className="mt-0.5"
														/>
						<span>Willful Neglect or Fraud (per BIR finding/assessment)</span>
					</label>
					<p className="text-xs text-muted-foreground">
						Check only if the BIR has issued a finding of willful neglect or fraud for this return. Applies a 50% surcharge.
					</p>
				</div>
				<ChoiceGroup legend="Amended Return?">
					<Choice
						id="bir-1601-eq-amended-yes"
						label="Amended Return - Yes"
						checked={form.amendedReturn === "yes"}
						onChange={checked => checked && setField("amendedReturn", "yes")}
					/>
					<Choice
						id="bir-1601-eq-amended-no"
						label="Amended Return - No"
						checked={form.amendedReturn === "no"}
						onChange={checked => checked && setField("amendedReturn", "no")}
					/>
				</ChoiceGroup>
				<ChoiceGroup legend="Any Taxes Withheld?">
					<Choice
						id="bir-1601-eq-withheld-yes"
						label="Any Taxes Withheld - Yes"
						checked={form.taxesWithheld === "yes"}
						onChange={checked => checked && setField("taxesWithheld", "yes")}
					/>
					<Choice
						id="bir-1601-eq-withheld-no"
						label="Any Taxes Withheld - No"
						checked={form.taxesWithheld === "no"}
						onChange={checked => checked && setField("taxesWithheld", "no")}
					/>
				</ChoiceGroup>
			</div>
		</Section>


										<Section title="Part I - Background Information">
											<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1601-eq-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1601-eq-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<div className="sm:col-span-2">
													<TextControl
														id="bir-1601-eq-agent-name"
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
														id="bir-1601-eq-address"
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
													id="bir-1601-eq-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1601-eq-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value.slice(0, 24))}
													inputMode="tel"
												/>
												<ChoiceGroup legend="Category of Withholding Agent">
													<Choice
														id="bir-1601-eq-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => checked && setField("category", "private")}
													/>
													<Choice
														id="bir-1601-eq-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => checked && setField("category", "government")}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1601-eq-email"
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
										</Section>

										<Section title="Part II - Computation of Tax">
							<div className="space-y-3">
								<p className="text-xs text-muted-foreground">
									Lines 13-18 withholding rows. Edit inline; totals update automatically.
								</p>
								<div className="overflow-x-auto rounded-lg border">
									<div className="min-w-[640px]">
										<div className="grid grid-cols-[2.5rem_1fr_1fr_1fr_1fr] gap-3 border-b bg-muted/40 px-4 py-3 text-xs font-semibold">
											<span>#</span>
											<span>ATC</span>
											<span>Tax Base</span>
											<span>Tax Rate</span>
											<span>Tax Withheld</span>
										</div>
										{form.withholdingRows.map((row, index) => (
											<Fragment key={index}>
												{index === 6 ? (
													<div className="border-t bg-muted/30 px-4 py-2 text-xs font-semibold text-muted-foreground">
														Additional ATC rows (continuation sheets)
													</div>
												) : null}
												<div
													key={index}
													className="grid grid-cols-[2.5rem_1fr_1fr_1fr_1fr] gap-3 border-t px-4 py-3"
												>
													<span className="flex items-center text-xs font-medium text-muted-foreground">
														{13 + index}
													</span>
												<Input
													id={`bir-1601-eq-row-${index}-atc`}
													aria-label={`Withholding Row ${index + 1} - ATC`}
													value={row.atc}
													onChange={event =>
														setWithholdingRow(index, "atc", event.target.value.toUpperCase().slice(0, 8))
													}
													maxLength={8}
													className="h-9"
												/>
												<Input
													id={`bir-1601-eq-row-${index}-base`}
													aria-label={`Withholding Row ${index + 1} - Tax Base`}
													inputMode="decimal"
													value={row.taxBase}
													onChange={event =>
														setWithholdingRow(index, "taxBase", normalizeAmount(event.target.value))
													}
													className="h-9"
												/>
												<Input
													id={`bir-1601-eq-row-${index}-rate`}
													aria-label={`Withholding Row ${index + 1} - Tax Rate`}
													inputMode="decimal"
													value={row.taxRate}
													onChange={event =>
														setWithholdingRow(index, "taxRate", normalizeBirRate(event.target.value))
													}
													className="h-9"
												/>
												<Input
													id={`bir-1601-eq-row-${index}-withheld`}
													aria-label={`Withholding Row ${index + 1} - Tax Withheld`}
													inputMode="decimal"
													value={row.taxWithheld}
													onChange={event =>
														setWithholdingRow(index, "taxWithheld", normalizeAmount(event.target.value))
													}
													aria-invalid={Boolean(
														(errors as Record<string, string>)[`withholdingRows[${index}].taxWithheld`]
													)}
													className={`h-8 ${
														(errors as Record<string, string>)[`withholdingRows[${index}].taxWithheld`]
															? "border-destructive"
															: ""
													}`}
																									/>
												</div>
											</Fragment>
										))}
									</div>
									<div className="border-t px-4 py-2">
										<span className="text-xs text-muted-foreground">
											Extra rows (7+) are populated from the preview and print on continuation sheets.
										</span>
									</div>
								</div>
							</div>
							<Group title="3rd Month (Auto-calculated)">
								<div className="grid gap-3 sm:grid-cols-3">
									<TextControl
										id="bir-1601-eq-third-month-period"
										label="3rd Month Period"
										value={form.thirdMonth.period || "—"}
										readOnly
									/>
									<TextControl
										id="bir-1601-eq-third-month-base"
										label="3rd Month Tax Base"
										value={formatMoney(moneyValue(form.thirdMonth.totalIncome))}
										readOnly
									/>
									<TextControl
										id="bir-1601-eq-third-month-withheld"
										label="3rd Month Tax Withheld"
										value={formatMoney(moneyValue(form.thirdMonth.totalTaxWithheld))}
										readOnly
									/>
								</div>
							</Group>
							<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
								<TextControl
									id="bir-1601-eq-total-taxes"
									label="Total Taxes Withheld for the Quarter"
									value={formatMoney(totalTaxes)}
									readOnly
								/>
								{(
									[
										[
											"firstMonthRemittance",
											"First Month Remittance",
											form.firstMonthRemittance,
										],
										[
											"secondMonthRemittance",
											"Second Month Remittance",
											form.secondMonthRemittance,
										],
										[
											"previouslyFiledRemittance",
											"Previously Filed Return Remittance",
											form.previouslyFiledRemittance,
										],
										[
											"previousQuarterOverRemittance",
											"Previous Quarter Over-remittance",
											form.previousQuarterOverRemittance,
										],
										["otherPayments", "Other Payments Made", form.otherPayments],
									] as const
								).map(([key, label, value]) => (
									<TextControl
										key={key}
										id={`bir-1601-eq-${key}`}
										label={label}
										value={value}
										onChange={nextValue => setAmount(key, nextValue)}
										inputMode="decimal"
									/>
								))}
								<TextControl
									id="bir-1601-eq-total-remittances"
									label="Total Remittances Made"
									value={formatMoney(totalRemittances)}
									readOnly
								/>
								<TextControl
									id="bir-1601-eq-tax-due"
									label="Tax Still Due / Over-remittance"
									value={formatMoney(taxDue)}
									readOnly
								/>
								{(
									[
										["surcharge", "Surcharge", form.surcharge],
										["interest", "Interest", form.interest],
										["compromise", "Compromise", form.compromise],
									] as const
								).map(([key, label, value]) => (
									<TextControl
										key={key}
										id={`bir-1601-eq-${key}`}
										label={label}
										value={value}
										onChange={nextValue => setAmount(key, nextValue)}
										inputMode="decimal"
									/>
								))}
								<TextControl
									id="bir-1601-eq-total-penalties"
									label="Total Penalties"
									value={formatMoney(totalPenalties)}
									readOnly
								/>
								<TextControl
									id="bir-1601-eq-total-due"
									label="Total Amount Still Due / Over-remittance"
									value={formatMoney(totalAmountDue)}
									readOnly
								/>
							</div>
						</Section>


<Section title="Over-remittance Disposition">
											<ChoiceGroup legend="If over-remittance, mark one box only">
												<Choice
													id="bir-1601-eq-refund"
													label="To be refunded"
													checked={form.overRemittanceDisposition === "refund"}
													onChange={checked =>
														checked && setField("overRemittanceDisposition", "refund")
													}
												/>
												<Choice
													id="bir-1601-eq-tax-credit"
													label="To be issued Tax Credit Certificate"
													checked={form.overRemittanceDisposition === "tax-credit"}
													onChange={checked =>
														checked && setField("overRemittanceDisposition", "tax-credit")
													}
												/>
												<Choice
													id="bir-1601-eq-carryover"
													label="Carry over to next quarter"
													checked={form.overRemittanceDisposition === "carryover"}
													onChange={checked =>
														checked && setField("overRemittanceDisposition", "carryover")
													}
												/>
											</ChoiceGroup>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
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
														id={`bir-1601-eq-${key}`}
														label={label}
														value={form[key]}
														onChange={value =>
															setTextField(
																key,
																key.toLowerCase().includes("tin")
																	? digitsOnly(value, 14)
																	: value.toUpperCase().slice(0, 100)
															)
														}
													/>
												))}
												<TextControl
													id="bir-1601-eq-accreditation-issue"
													label="Accreditation Date of Issue"
													type="date"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
												/>
												<TextControl
													id="bir-1601-eq-accreditation-expiry"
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
														<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
															{group.keys.map((key, index) => (
																<TextControl
																	key={key}
																	id={`bir-1601-eq-${key}`}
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
												<Group title="35 - Others">
													<div data-bir-1601-eq-fields-grid className="grid gap-3 sm:grid-cols-2">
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
																id={`bir-1601-eq-${key}`}
																label={label}
																value={form[key]}
																type={kind === "date" ? "date" : "text"}
																inputMode={kind === "amount" ? "decimal" : "text"}
																onChange={value =>
																	kind === "amount"
																		? setAmount(key, value)
																		: setTextField(
																				key,
																				kind === "date" ? value : value.toUpperCase().slice(0, 60)
																			)
																}
															/>
														))}
													</div>
												</Group>
												<div className="space-y-1.5">
													<Label htmlFor="bir-1601-eq-machine-validation">
														Machine Validation / Revenue Official Receipt Details
													</Label>
													<Textarea
														id="bir-1601-eq-machine-validation"
														value={form.machineValidationDetails}
														onChange={event =>
															setField("machineValidationDetails", event.target.value.slice(0, 500))
														}
														rows={4}
													/>
												</div>
											</div>
										</Section>
									</fieldset>
									</LockedContext.Provider>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1601-eq-preview-panel"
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
											title="BIR Form 1601-EQ PDF preview"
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
							href={BIR_1601_EQ_TEMPLATE_URL}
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
						{editing && !readOnly && onSubmit ? (
							<Button
								type="button"
								onClick={onSubmit}
								disabled={isSaving || isSubmitting || readOnly || Boolean(blockedReason)}
							>
								{isSubmitting ? "Submitting…" : "Submit"}
							</Button>
						) : null}
						<Button type="button" onClick={onDownload} disabled={isGenerating || isSaving || isSubmitting}>
							{isGenerating ? "Filling PDF..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
						<DialogTitle>Filled BIR Form No. 1601-EQ Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 1601-EQ PDF preview"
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
