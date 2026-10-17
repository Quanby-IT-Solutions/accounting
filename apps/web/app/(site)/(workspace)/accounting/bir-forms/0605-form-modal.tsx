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
	calculateTotalAmount,
	calculateTotalPenalties,
	digitsOnly,
	formatMoney,
	MONTH_OPTIONS,
	normalizeAmount,
	validateBir0605Form,
	type Bir0605FormData,
	type Quarter,
} from "./0605-model"
import { BIR_0605_TEMPLATE_URL } from "./0605-pdf"

type Bir0605FormModalProps = {
	open: boolean
	editing: boolean
	form: Bir0605FormData
	onFormChange: (form: Bir0605FormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	downloadDisabled?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	isReportLinked?: boolean
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange: (value: string) => void
	error?: string
	inputMode?: "decimal" | "numeric" | "text" | "tel"
	maxLength?: number
	placeholder?: string
	type?: "text" | "date"
	readOnly?: boolean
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
	type = "text",
	readOnly = false,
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
				onChange={event => onChange(event.target.value)}
				placeholder={placeholder}
				readOnly={readOnly}
				className={readOnly ? "bg-muted/50 font-medium" : undefined}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? errorId : undefined}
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
				aria-label={label}
				checked={checked}
				onCheckedChange={value => onChange(value === true)}
				disabled={disabled}
				className="mt-0.5"
			/>
			<span>{label}</span>
		</label>
	)
}

function ChoiceGroup({
	legend,
	children,
	className = "",
}: {
	legend: string
	children: ReactNode
	className?: string
}) {
	return (
		<fieldset className={`space-y-2 ${className}`}>
			<legend className="text-sm font-medium">{legend}</legend>
			<div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">{children}</div>
		</fieldset>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-0605-section={title}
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
			<h3 className="text-xs font-semibold tracking-wide uppercase">{title}</h3>
			{children}
		</div>
	)
}

export function Bir0605FormModal({
	open,
	editing,
	form,
	onFormChange,
	onOpenChange,
	onSave,
	onDownload,
	isGenerating,
	isSaving = false,
	downloadDisabled = false,
	readOnly = false,
	previewSource,
	previewError,
	isReportLinked = false,
}: Bir0605FormModalProps) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir0605Form(form)
	const totalPenalties = calculateTotalPenalties(form)
	const totalAmount = calculateTotalAmount(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir0605FormData>(key: Key, value: Bir0605FormData[Key]) {
		if (
			isReportLinked &&
			new Set<keyof Bir0605FormData>([
				"yearEndedMonth",
				"yearEndedYear",
				"quarter",
				"atc",
				"returnPeriod",
				"taxTypeCode",
				"tin",
				"rdoCode",
				"classification",
				"lineOfBusiness",
				"taxpayerName",
				"telephone",
				"registeredAddress",
				"zipCode",
				"fullPayment",
				"partialPayment",
				"basicTax",
			]).has(key)
		)
			return
		onFormChange({ ...form, [key]: value })
	}

	function setExclusive(
		checkedKey: "calendar" | "fiscal" | "partialPayment" | "fullPayment",
		otherKey: "calendar" | "fiscal" | "partialPayment" | "fullPayment",
		checked: boolean
	) {
		if (isReportLinked && (checkedKey === "fullPayment" || checkedKey === "partialPayment")) return
		onFormChange({
			...form,
			[checkedKey]: checked,
			...(checked ? { [otherKey]: false } : {}),
		})
	}

	function setQuarter(quarter: Quarter, checked: boolean) {
		if (isReportLinked) return
		setField("quarter", checked ? quarter : "")
	}

	function setAmount(
		key:
			| "basicTax"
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
					if (!nextOpen) setFullscreen(false)
					onOpenChange(nextOpen)
				}}
			>
				<DialogContent
					showCloseButton={!isSaving}
					initialFocus={initialFocusRef}
					className="flex max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]"
				>
					<DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 sm:px-6 sm:py-5">
						<span ref={initialFocusRef} tabIndex={-1} className="sr-only">
							BIR Form 0605 editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 0605 - Payment Form
						</DialogTitle>
						<DialogDescription>
							{isReportLinked
								? "This payment is linked to a finalized return. Return values are locked; payment evidence and penalties remain editable."
								: "Enter each field in the same order as the printed form. Changes are overlaid onto the fixed BIR PDF preview."}
						</DialogDescription>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
					>
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-0605-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 0605 - Payment Form</CardTitle>
									<CardDescription>
										Fields below mirror page 1 of the supplied BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent>
									<BirValidationSummary data={form} errors={errors} />
									<fieldset disabled={isSaving || readOnly} className="space-y-6">
										<Section title="Official Use">
											<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0605-dln"
													label="DLN"
													value={form.dln}
													onChange={value => setField("dln", value.slice(0, 40))}
													maxLength={40}
												/>
												<TextControl
													id="bir-0605-psic"
													label="PSIC"
													value={form.psic}
													onChange={value => setField("psic", value.slice(0, 12))}
													maxLength={12}
												/>
												<TextControl
													id="bir-0605-psoc"
													label="PSOC"
													value={form.psoc}
													onChange={value => setField("psoc", value.slice(0, 12))}
													maxLength={12}
												/>
											</div>
										</Section>

										<Section title="Return Details">
											<div data-bir-0605-fields-grid className="grid gap-4 lg:grid-cols-2">
												<ChoiceGroup legend="For the">
													<Choice
														id="bir-0605-calendar"
														label="Calendar"
														checked={form.calendar}
														onChange={checked => setExclusive("calendar", "fiscal", checked)}
													/>
													<Choice
														id="bir-0605-fiscal"
														label="Fiscal"
														checked={form.fiscal}
														onChange={checked => setExclusive("fiscal", "calendar", checked)}
													/>
												</ChoiceGroup>
												<div
													data-bir-0605-fields-grid
													className="grid grid-cols-[minmax(0,1fr)_minmax(7rem,0.7fr)] gap-2"
												>
													<div className="space-y-1.5">
														<Label htmlFor="bir-0605-year-month">Year Ended Month</Label>
														<select
															id="bir-0605-year-month"
															value={form.yearEndedMonth}
															onChange={event => setField("yearEndedMonth", event.target.value)}
															disabled={isReportLinked}
															aria-invalid={Boolean(errors.yearEndedMonth)}
															className="border-input bg-background h-9 w-full rounded-lg border px-3 text-sm"
														>
															{MONTH_OPTIONS.map(([value, label]) => (
																<option key={value} value={value}>
																	{label}
																</option>
															))}
														</select>
														{errors.yearEndedMonth ? (
															<p role="alert" className="text-destructive text-xs">
																{errors.yearEndedMonth}
															</p>
														) : null}
													</div>
													<TextControl
														id="bir-0605-year"
														label="Year Ended Year"
														value={form.yearEndedYear}
														onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
														inputMode="numeric"
														placeholder="YYYY"
														error={errors.yearEndedYear}
														readOnly={isReportLinked}
													/>
												</div>
												<ChoiceGroup legend="Quarter">
													{(["1st", "2nd", "3rd", "4th"] as const).map(quarter => (
														<Choice
															key={quarter}
															id={`bir-0605-quarter-${quarter}`}
															label={`${quarter} Quarter`}
															checked={form.quarter === quarter}
															onChange={checked => setQuarter(quarter, checked)}
															disabled={isReportLinked}
														/>
													))}
												</ChoiceGroup>
												<TextControl
													id="bir-0605-due-date"
													label="Due Date"
													type="date"
													value={form.dueDate}
													onChange={value => setField("dueDate", value)}
												/>
												<TextControl
													id="bir-0605-sheets"
													label="No. of Sheets Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 2))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-0605-atc"
													label="ATC"
													value={form.atc}
													onChange={value => setField("atc", value.toUpperCase().slice(0, 12))}
													maxLength={12}
													readOnly={isReportLinked}
												/>
												<TextControl
													id="bir-0605-return-period"
													label="Return Period"
													type="date"
													value={form.returnPeriod}
													onChange={value => setField("returnPeriod", value)}
													readOnly={isReportLinked}
												/>
												<TextControl
													id="bir-0605-tax-type"
													label="Tax Type Code"
													value={form.taxTypeCode}
													onChange={value =>
														setField(
															"taxTypeCode",
															value
																.replace(/[^a-z0-9]/gi, "")
																.toUpperCase()
																.slice(0, 2)
														)
													}
													maxLength={2}
													readOnly={isReportLinked}
												/>
												<TextControl
													id="bir-0605-bcs"
													label="BCS No. / Item No."
													value={form.bcsNo}
													onChange={value => setField("bcsNo", value.slice(0, 40))}
													maxLength={40}
												/>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-0605-fields-grid className="grid gap-3 lg:grid-cols-2">
												<TextControl
													id="bir-0605-tin"
													label="Taxpayer Identification No."
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 12))}
													inputMode="numeric"
													placeholder="000-000-000-000"
													readOnly={isReportLinked}
												/>
												<TextControl
													id="bir-0605-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													readOnly={isReportLinked}
												/>
												<ChoiceGroup legend="Taxpayer Classification">
													<Choice
														id="bir-0605-individual"
														label="Individual"
														checked={form.classification === "individual"}
														onChange={checked => {
															if (checked) setField("classification", "individual")
														}}
														disabled={isReportLinked}
													/>
													<Choice
														id="bir-0605-non-individual"
														label="Non-Individual"
														checked={form.classification === "non-individual"}
														onChange={checked => {
															if (checked) setField("classification", "non-individual")
														}}
														disabled={isReportLinked}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-0605-line-business"
													label="Line of Business / Occupation"
													value={form.lineOfBusiness}
													onChange={value => setField("lineOfBusiness", value.slice(0, 80))}
													maxLength={80}
													readOnly={isReportLinked}
												/>
												<div
													data-bir-0605-fields-grid
													className="grid gap-3 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_15rem]"
												>
													<TextControl
														id="bir-0605-name"
														label="Taxpayer's Name"
														value={form.taxpayerName}
														onChange={value => setField("taxpayerName", value.slice(0, 120))}
														maxLength={120}
														readOnly={isReportLinked}
													/>
													<TextControl
														id="bir-0605-telephone"
														label="Telephone Number"
														value={form.telephone}
														onChange={value => setField("telephone", value.slice(0, 24))}
														inputMode="tel"
														maxLength={24}
														readOnly={isReportLinked}
													/>
												</div>
												<div
													data-bir-0605-fields-grid
													className="grid gap-3 lg:col-span-2 lg:grid-cols-[minmax(0,1fr)_9rem]"
												>
													<TextControl
														id="bir-0605-address"
														label="Registered Address"
														value={form.registeredAddress}
														onChange={value => setField("registeredAddress", value.slice(0, 150))}
														maxLength={150}
														readOnly={isReportLinked}
													/>
													<TextControl
														id="bir-0605-zip"
														label="ZIP Code"
														value={form.zipCode}
														onChange={value => setField("zipCode", digitsOnly(value, 4))}
														inputMode="numeric"
														readOnly={isReportLinked}
													/>
												</div>
											</div>
										</Section>

										<Section title="Part I - Manner and Type of Payment">
											<div data-bir-0605-fields-grid className="grid gap-3 lg:grid-cols-2">
												<fieldset className="bg-muted/20 space-y-3 rounded-lg border p-3">
													<legend className="px-1 text-sm font-semibold">Voluntary Payment</legend>
													<Choice
														id="bir-0605-self-assessment"
														label="Self-Assessment"
														checked={form.voluntarySelfAssessment}
														onChange={checked => setField("voluntarySelfAssessment", checked)}
													/>
													<Choice
														id="bir-0605-voluntary-penalties"
														label="Penalties"
														checked={form.voluntaryPenalties}
														onChange={checked => setField("voluntaryPenalties", checked)}
													/>
													<Choice
														id="bir-0605-tax-deposit"
														label="Tax Deposit / Advance Payment"
														checked={form.voluntaryTaxDeposit}
														onChange={checked => setField("voluntaryTaxDeposit", checked)}
													/>
													<Choice
														id="bir-0605-income-installment"
														label="Income Tax Second Installment (Individual)"
														checked={form.voluntaryIncomeTaxSecondInstallment}
														onChange={checked =>
															setField("voluntaryIncomeTaxSecondInstallment", checked)
														}
													/>
													<Choice
														id="bir-0605-voluntary-others"
														label="Other Voluntary Payment"
														checked={form.voluntaryOthers}
														onChange={checked => setField("voluntaryOthers", checked)}
													/>
													<TextControl
														id="bir-0605-others-specify"
														label="Others (Specify)"
														value={form.voluntaryOthersSpecify}
														onChange={value =>
															setField("voluntaryOthersSpecify", value.slice(0, 60))
														}
														maxLength={60}
													/>
												</fieldset>
												<fieldset className="bg-muted/20 space-y-3 rounded-lg border p-3">
													<legend className="px-1 text-sm font-semibold">
														Per Audit / Delinquent Account
													</legend>
													<Choice
														id="bir-0605-preliminary-assessment"
														label="Preliminary / Final Assessment / Deficiency Tax"
														checked={form.auditPreliminaryFinalAssessment}
														onChange={checked =>
															setField("auditPreliminaryFinalAssessment", checked)
														}
													/>
													<Choice
														id="bir-0605-accounts-receivable"
														label="Accounts Receivable / Delinquent Account"
														checked={form.auditAccountsReceivable}
														onChange={checked => setField("auditAccountsReceivable", checked)}
													/>
												</fieldset>
												<fieldset className="bg-muted/20 space-y-3 rounded-lg border p-3">
													<legend className="px-1 text-sm font-semibold">Type of Payment</legend>
													<Choice
														id="bir-0605-installment"
														label="Installment"
														checked={form.installment}
														onChange={checked => setField("installment", checked)}
													/>
													<TextControl
														id="bir-0605-installment-number"
														label="No. of Installment"
														value={form.installmentNo}
														onChange={value => setField("installmentNo", digitsOnly(value, 2))}
														inputMode="numeric"
													/>
													<Choice
														id="bir-0605-partial"
														label="Partial Payment"
														checked={form.partialPayment}
														onChange={checked =>
															setExclusive("partialPayment", "fullPayment", checked)
														}
														disabled={isReportLinked}
													/>
													<Choice
														id="bir-0605-full"
														label="Full Payment"
														checked={form.fullPayment}
														onChange={checked =>
															setExclusive("fullPayment", "partialPayment", checked)
														}
														disabled={isReportLinked}
													/>
												</fieldset>
											</div>
										</Section>

										<Section title="Part II - Computation of Tax">
											<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0605-basic-tax"
													label="Basic Tax / Deposit / Advance Payment"
													value={form.basicTax}
													onChange={value => setAmount("basicTax", value)}
													inputMode="decimal"
													readOnly={isReportLinked}
												/>
												<TextControl
													id="bir-0605-surcharge"
													label="Surcharge"
													value={form.surcharge}
													onChange={value => setAmount("surcharge", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0605-interest"
													label="Interest"
													value={form.interest}
													onChange={value => setAmount("interest", value)}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-0605-compromise"
													label="Compromise"
													value={form.compromise}
													onChange={value => setAmount("compromise", value)}
													inputMode="decimal"
												/>
												<div className="bg-muted/40 rounded-lg border p-3">
													<div className="text-muted-foreground text-xs font-medium">
														Total Penalties
													</div>
													<div className="mt-1 text-lg font-semibold">
														PHP {formatMoney(totalPenalties)}
													</div>
												</div>
												<div className="bg-primary/5 border-primary/20 rounded-lg border p-3">
													<div className="text-muted-foreground text-xs font-medium">
														Total Amount Payable
													</div>
													<div className="mt-1 text-lg font-semibold">
														PHP {formatMoney(totalAmount)}
													</div>
												</div>
											</div>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-0605-signatory-name"
													label="Taxpayer / Authorized Representative"
													value={form.signatoryName}
													onChange={value => setField("signatoryName", value.slice(0, 100))}
													maxLength={100}
												/>
												<TextControl
													id="bir-0605-signatory-title"
													label="Title / Position of Signatory"
													value={form.signatoryTitle}
													onChange={value => setField("signatoryTitle", value.slice(0, 60))}
													maxLength={60}
												/>
												<TextControl
													id="bir-0605-head-office"
													label="Head of Office"
													value={form.headOfficeName}
													onChange={value => setField("headOfficeName", value.slice(0, 100))}
													maxLength={100}
												/>
											</div>
										</Section>

										<Section title="Part III - Details of Payment">
											<div className="space-y-3">
												<PaymentRow title="23 - Cash / Bank Debit Memo">
													<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0605-cash-amount"
															label="Cash Amount"
															value={form.cashAmount}
															onChange={value => setAmount("cashAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="24 - Check">
													<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0605-check-bank"
															label="Check Drawee Bank / Agency"
															value={form.checkBank}
															onChange={value => setField("checkBank", value.slice(0, 60))}
															maxLength={60}
														/>
														<TextControl
															id="bir-0605-check-number"
															label="Check Number"
															value={form.checkNumber}
															onChange={value => setField("checkNumber", value.slice(0, 30))}
															maxLength={30}
														/>
														<TextControl
															id="bir-0605-check-date"
															label="Check Date"
															type="date"
															value={form.checkDate}
															onChange={value => setField("checkDate", value)}
														/>
														<TextControl
															id="bir-0605-check-amount"
															label="Check Amount"
															value={form.checkAmount}
															onChange={value => setAmount("checkAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="25 - Tax Debit Memo">
													<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0605-tdm-number"
															label="Tax Debit Memo Number"
															value={form.taxDebitMemoNumber}
															onChange={value => setField("taxDebitMemoNumber", value.slice(0, 30))}
															maxLength={30}
														/>
														<TextControl
															id="bir-0605-tdm-date"
															label="Tax Debit Memo Date"
															type="date"
															value={form.taxDebitMemoDate}
															onChange={value => setField("taxDebitMemoDate", value)}
														/>
														<TextControl
															id="bir-0605-tdm-amount"
															label="Tax Debit Memo Amount"
															value={form.taxDebitMemoAmount}
															onChange={value => setAmount("taxDebitMemoAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<PaymentRow title="26 - Others">
													<div data-bir-0605-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-0605-others-bank"
															label="Others Bank / Agency or Supporting Detail"
															value={form.othersBankAgency}
															onChange={value => setField("othersBankAgency", value.slice(0, 60))}
															maxLength={60}
														/>
														<TextControl
															id="bir-0605-others-number"
															label="Others Number"
															value={form.othersNumber}
															onChange={value => setField("othersNumber", value.slice(0, 30))}
															maxLength={30}
														/>
														<TextControl
															id="bir-0605-others-date"
															label="Others Date"
															type="date"
															value={form.othersDate}
															onChange={value => setField("othersDate", value)}
														/>
														<TextControl
															id="bir-0605-others-amount"
															label="Others Amount"
															value={form.othersAmount}
															onChange={value => setAmount("othersAmount", value)}
															inputMode="decimal"
														/>
													</div>
												</PaymentRow>
												<div className="space-y-1.5">
													<Label htmlFor="bir-0605-machine-validation">
														Machine Validation / Revenue Official Receipt Details
													</Label>
													<Textarea
														id="bir-0605-machine-validation"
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
								data-testid="bir-0605-preview-panel"
								className="min-w-0 xl:sticky xl:top-4 xl:self-start"
							>
								<CardHeader>
									<div className="flex items-start justify-between gap-3">
										<div>
											<CardTitle>Fixed PDF Preview</CardTitle>
											<CardDescription>
												The supplied template is flattened. Values appear as a live PDF overlay.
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
											title="BIR Form 0605 PDF preview"
											src={previewSource}
											className="h-[760px] w-full bg-white"
										/>
									</div>
									<p className="text-muted-foreground mt-3 text-xs">
										Page 2 contains the original ATC reference and filing instructions and is
										included unchanged.
									</p>
								</CardContent>
							</Card>
						</div>
					</div>

					<DialogFooter className="m-0 shrink-0 gap-2 border-t px-4 py-3 sm:px-6 sm:py-4">
						<a
							href={BIR_0605_TEMPLATE_URL}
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
							disabled={isSaving || readOnly || isGenerating}
						>
							{isSaving ? "Saving..." : "Save Draft"}
						</Button>
						<Button
							type="button"
							onClick={onDownload}
							disabled={isGenerating || isSaving || downloadDisabled}
						>
							{isGenerating ? "Filling PDF..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4 pr-14">
						<DialogTitle>Filled BIR Form No. 0605 Preview</DialogTitle>
						<DialogDescription>Live preview of all values entered in the form.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<object data={previewSource} type="application/pdf" className="h-full w-full">
							<iframe
								title="Fullscreen BIR Form 0605 PDF preview"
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
