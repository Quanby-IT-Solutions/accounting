"use client"

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"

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
import { BirCorporateTaxBasis } from "@/features/bir-compliance/components/bir-corporate-tax-basis"
import { BirValidationSummary } from "@/features/bir-compliance/components/bir-validation-summary"
import { normalizeBirRate } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateBir1702Q,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	validateBir1702QForm,
	type Bir1702QFormData,
	type CreditScheduleInput,
	type DeclarationScheduleInput,
	type McitScheduleInput,
	type PaymentRow,
	type RegularScheduleInput,
	type Signatory,
} from "./1702q-model"
import { BIR_1702Q_TEMPLATE_URL } from "./1702q-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1702QFormData
	onFormChange: (form: Bir1702QFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
}

function TextControl({
	id,
	label,
	value,
	onChange,
	readOnly,
	type = "text",
	error,
}: {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	readOnly?: boolean
	type?: "date" | "email" | "text"
	error?: string
}) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				value={value}
				onChange={event => onChange?.(event.target.value)}
				readOnly={readOnly}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? `${id}-error` : undefined}
				className={readOnly ? "bg-muted/50 font-medium tabular-nums" : undefined}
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
	onChange: () => void
}) {
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm">
			<Checkbox
				id={id}
				aria-label={label}
				checked={checked}
				onCheckedChange={onChange}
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
			<div className="flex flex-wrap gap-x-4 gap-y-2">{children}</div>
		</fieldset>
	)
}

function Fields({ children }: { children: ReactNode }) {
	return (
		<div data-bir-1702q-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1702q-section={title}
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

export function Bir1702QFormModal({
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
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1702QForm(form)
	const computed = calculateBir1702Q(form)

	useEffect(() => {
		if (!open) return
		const frame = requestAnimationFrame(() => {
			if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0
		})
		return () => cancelAnimationFrame(frame)
	}, [open])

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1702QFormData>(key: Key, value: Bir1702QFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setSignatory(party: "president" | "treasurer", key: keyof Signatory, value: string) {
		setField(party, { ...form[party], [key]: value })
	}

	function setPayment(index: number, key: keyof PaymentRow, value: string) {
		setField(
			"paymentRows",
			form.paymentRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function setDeclaration(
		field: "schedule1Exempt" | "schedule1Special",
		key: keyof DeclarationScheduleInput,
		value: string
	) {
		setField(field, { ...form[field], [key]: value })
	}

	function setRegular(key: keyof RegularScheduleInput, value: string) {
		setField("schedule2Regular", { ...form.schedule2Regular, [key]: value })
	}

	function setMcit(key: keyof McitScheduleInput, value: string) {
		setField("schedule3Mcit", { ...form.schedule3Mcit, [key]: value })
	}

	function setCredit(key: keyof CreditScheduleInput, value: string) {
		setField("schedule4Credits", { ...form.schedule4Credits, [key]: value })
	}

	function amount(id: string, label: string, value: string, onChange: (value: string) => void) {
		return (
			<TextControl
				id={id}
				label={label}
				value={value}
				onChange={next =>
					onChange(id.endsWith("-rate") ? normalizeBirRate(next) : normalizeWholeAmount(next))
				}
			/>
		)
	}

	function result(id: string, label: string, value: number) {
		return <TextControl id={id} label={label} value={formatWhole(value)} readOnly />
	}

	function declarationGroup(
		kind: "Exempt" | "Special",
		field: "schedule1Exempt" | "schedule1Special",
		values: DeclarationScheduleInput,
		results: typeof computed.exempt
	) {
		const prefix = kind.toLowerCase()
		return (
			<Group title={`${kind} Income`}>
				<Fields>
					{amount(
						`${prefix}-sales`,
						`${kind} - Sales / Receipts / Revenues / Fees`,
						values.sales,
						value => setDeclaration(field, "sales", value)
					)}
					{amount(
						`${prefix}-cost`,
						`${kind} - Cost of Sales / Services`,
						values.costOfSales,
						value => setDeclaration(field, "costOfSales", value)
					)}
					{result(
						`${prefix}-gross-operation`,
						`${kind} - Gross Income from Operation`,
						results.grossIncomeFromOperation
					)}
					{amount(
						`${prefix}-non-operating`,
						`${kind} - Non-operating and Other Taxable Income`,
						values.nonOperatingIncome,
						value => setDeclaration(field, "nonOperatingIncome", value)
					)}
					{result(`${prefix}-gross`, `${kind} - Total Gross Income`, results.totalGrossIncome)}
					{amount(`${prefix}-deductions`, `${kind} - Deductions`, values.deductions, value =>
						setDeclaration(field, "deductions", value)
					)}
					{result(
						`${prefix}-taxable-quarter`,
						`${kind} - Taxable Income This Quarter`,
						results.taxableIncomeThisQuarter
					)}
					{amount(
						`${prefix}-previous-taxable`,
						`${kind} - Taxable Income Previous Quarter`,
						values.previousQuarterTaxableIncome,
						value => setDeclaration(field, "previousQuarterTaxableIncome", value)
					)}
					{result(
						`${prefix}-taxable-date`,
						`${kind} - Total Taxable Income to Date`,
						results.totalTaxableIncomeToDate
					)}
					{amount(
						`${prefix}-rate`,
						`${kind} - Applicable Income Tax Rate`,
						values.applicableRate,
						value => setDeclaration(field, "applicableRate", value)
					)}
					{result(`${prefix}-tax-due`, `${kind} - Income Tax Due`, results.incomeTaxDue)}
					{amount(
						`${prefix}-agency-share`,
						`${kind} - Share of Other Agencies`,
						values.shareOtherAgencies,
						value => setDeclaration(field, "shareOtherAgencies", value)
					)}
					{result(`${prefix}-net-tax`, `${kind} - Net Income Tax Due`, results.netIncomeTaxDue)}
				</Fields>
			</Group>
		)
	}

	return (
		<Dialog open={open} onOpenChange={value => !isSaving && onOpenChange(value)}>
			<DialogContent
				showCloseButton={!isSaving}
				className={
					fullscreen
						? "flex h-screen max-h-screen w-screen max-w-none flex-col rounded-none p-0 sm:max-w-none"
						: "flex h-[92vh] max-h-[92vh] w-[96vw] max-w-[96vw] flex-col p-0 sm:max-w-[96vw]"
				}
			>
				<DialogHeader className="border-b px-6 py-4">
					<DialogTitle>
						{editing ? "Edit" : "Create"} BIR Form No. 1702Q - Quarterly Income Tax Return
					</DialogTitle>
					<DialogDescription>
						Enter each field in printed-form order. Values are overlaid on the supplied three-page
						January 2018 ENCS template.
					</DialogDescription>
				</DialogHeader>

				<div
					ref={setScrollAreaRef}
					className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]"
				>
					<Card data-testid="bir-1702q-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 1702Q - Quarterly Income Tax Return</CardTitle>
							<CardDescription>
								Enter the return details and schedules to update the PDF preview.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							<fieldset disabled={isSaving || readOnly} className="space-y-6">
								<Section title="Return Details">
									<Fields>
										<ChoiceGroup legend="Period Type">
											<Choice
												id="1702q-period-calendar"
												label="Period Type - Calendar"
												checked={form.periodType === "calendar"}
												onChange={() => setField("periodType", "calendar")}
											/>
											<Choice
												id="1702q-period-fiscal"
												label="Period Type - Fiscal"
												checked={form.periodType === "fiscal"}
												onChange={() => setField("periodType", "fiscal")}
											/>
										</ChoiceGroup>
										<ChoiceGroup legend="Quarter">
											{(["first", "second", "third"] as const).map((quarter, index) => (
												<Choice
													key={quarter}
													id={`1702q-quarter-${quarter}`}
													label={`Quarter - ${["First", "Second", "Third"][index]}`}
													checked={form.quarter === quarter}
													onChange={() => setField("quarter", quarter)}
												/>
											))}
										</ChoiceGroup>
									</Fields>
									<Fields>
										<TextControl
											id="1702q-year-month"
											label="Year Ended Month"
											value={form.yearEndedMonth}
											onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
											error={errors.yearEndedMonth}
										/>
										<TextControl
											id="1702q-year-year"
											label="Year Ended Year"
											value={form.yearEndedYear}
											onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
											error={errors.yearEndedYear}
										/>
										<ChoiceGroup legend="Amended Return">
											<Choice
												id="1702q-amended-yes"
												label="Amended Return - Yes"
												checked={form.amendedReturn === "yes"}
												onChange={() => setField("amendedReturn", "yes")}
											/>
											<Choice
												id="1702q-amended-no"
												label="Amended Return - No"
												checked={form.amendedReturn === "no"}
												onChange={() => setField("amendedReturn", "no")}
											/>
										</ChoiceGroup>
										<TextControl
											id="1702q-atc"
											label="Alphanumeric Tax Code"
											value={form.atc}
											onChange={value => setField("atc", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part I - Background Information">
									<Fields>
										<TextControl
											id="1702q-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<TextControl
											id="1702q-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<TextControl
											id="1702q-name"
											label="Registered Name"
											value={form.registeredName}
											onChange={value => setField("registeredName", value)}
											error={errors.registeredName}
										/>
										<TextControl
											id="1702q-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
										/>
										<TextControl
											id="1702q-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
										/>
										<TextControl
											id="1702q-contact"
											label="Contact Number"
											value={form.contactNumber}
											onChange={value => setField("contactNumber", value)}
										/>
										<TextControl
											id="1702q-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
										/>
										<ChoiceGroup legend="Method of Deduction">
											<Choice
												id="1702q-deduction-itemized"
												label="Method of Deduction - Itemized"
												checked={form.deductionMethod === "itemized"}
												onChange={() => setField("deductionMethod", "itemized")}
											/>
											<Choice
												id="1702q-deduction-osd"
												label="Method of Deduction - OSD"
												checked={form.deductionMethod === "osd"}
												onChange={() => setField("deductionMethod", "osd")}
											/>
										</ChoiceGroup>
										<ChoiceGroup legend="Availing of Tax Relief / Treaty">
											<Choice
												id="1702q-relief-yes"
												label="Tax Relief / Treaty - Yes"
												checked={form.availingTaxRelief === "yes"}
												onChange={() => setField("availingTaxRelief", "yes")}
											/>
											<Choice
												id="1702q-relief-no"
												label="Tax Relief / Treaty - No"
												checked={form.availingTaxRelief === "no"}
												onChange={() => setField("availingTaxRelief", "no")}
											/>
										</ChoiceGroup>
										<TextControl
											id="1702q-relief-basis"
											label="Tax Relief / Treaty Basis"
											value={form.taxReliefBasis}
											onChange={value => setField("taxReliefBasis", value)}
											error={errors.taxReliefBasis}
										/>
									</Fields>
								</Section>

								<Section title="Part II - Total Tax Payable">
									<Fields>
										{result(
											"1702q-regular-due",
											"Income Tax Due - Regular / Normal Rate",
											computed.incomeTaxDueRegular
										)}
										{amount(
											"1702q-prior-mcit",
											"Unexpired Excess MCIT from Prior Year",
											form.unexpiredPriorYearMcit,
											value => setField("unexpiredPriorYearMcit", value)
										)}
										{result(
											"1702q-balance-regular",
											"Balance of Income Tax Due - Regular / Normal Rate",
											computed.balanceRegularIncomeTax
										)}
										{result(
											"1702q-special-due",
											"Income Tax Due - Special Rate",
											computed.incomeTaxDueSpecial
										)}
										{result(
											"1702q-aggregate",
											"Aggregate Income Tax Due",
											computed.aggregateIncomeTaxDue
										)}
										{result(
											"1702q-credits-total",
											"Total Tax Credits / Payments",
											computed.totalCredits
										)}
										{result("1702q-net", "Net Tax Payable / Overpayment", computed.netTaxPayable)}
										{amount("1702q-surcharge", "Surcharge", form.surcharge, value =>
											setField("surcharge", value)
										)}
										{amount("1702q-interest", "Interest", form.interest, value =>
											setField("interest", value)
										)}
										{amount("1702q-compromise", "Compromise", form.compromise, value =>
											setField("compromise", value)
										)}
										{result("1702q-penalties", "Total Penalties", computed.totalPenalties)}
										{result(
											"1702q-total-payable",
											"Total Amount Payable / Overpayment",
											computed.totalAmountPayable
										)}
									</Fields>
								</Section>

								<Section title="Declaration and Signatories">
									<Fields>
										<TextControl
											id="1702q-attachments"
											label="Number of Attachments"
											value={form.numberOfAttachments}
											onChange={value => setField("numberOfAttachments", digitsOnly(value, 5))}
										/>
										<TextControl
											id="1702q-president-name"
											label="President / Principal Officer Printed Name"
											value={form.president.name}
											onChange={value => setSignatory("president", "name", value)}
											error={errors.presidentName}
										/>
										<TextControl
											id="1702q-president-title"
											label="President / Principal Officer Title"
											value={form.president.title}
											onChange={value => setSignatory("president", "title", value)}
										/>
										<TextControl
											id="1702q-president-tin"
											label="President / Principal Officer TIN"
											value={form.president.tin}
											onChange={value => setSignatory("president", "tin", digitsOnly(value, 14))}
										/>
										<TextControl
											id="1702q-treasurer-name"
											label="Treasurer / Assistant Treasurer Printed Name"
											value={form.treasurer.name}
											onChange={value => setSignatory("treasurer", "name", value)}
											error={errors.treasurerName}
										/>
										<TextControl
											id="1702q-treasurer-title"
											label="Treasurer / Assistant Treasurer Title"
											value={form.treasurer.title}
											onChange={value => setSignatory("treasurer", "title", value)}
										/>
										<TextControl
											id="1702q-treasurer-tin"
											label="Treasurer / Assistant Treasurer TIN"
											value={form.treasurer.tin}
											onChange={value => setSignatory("treasurer", "tin", digitsOnly(value, 14))}
										/>
									</Fields>
								</Section>

								<Section title="Part III - Details of Payment">
									{form.paymentRows.map((row, index) => (
										<Group key={index} title={`Payment Row ${index + 1}`}>
											<Fields>
												<TextControl
													id={`1702q-payment-${index}-particulars`}
													label={
														index === 0
															? "Cash / Bank Debit Memo - Particulars"
															: `Payment ${index + 1} - Particulars`
													}
													value={row.particulars}
													onChange={value => setPayment(index, "particulars", value)}
													error={errors[`paymentRows[${index}].particulars`]}
												/>
												<TextControl
													id={`1702q-payment-${index}-bank`}
													label={
														index === 0
															? "Cash / Bank Debit Memo - Drawee Bank / Agency"
															: `Payment ${index + 1} - Drawee Bank / Agency`
													}
													value={row.draweeBank}
													onChange={value => setPayment(index, "draweeBank", value)}
													error={errors[`paymentRows[${index}].draweeBank`]}
												/>
												<TextControl
													id={`1702q-payment-${index}-number`}
													label={`Payment ${index + 1} - Number`}
													value={row.number}
													onChange={value => setPayment(index, "number", value)}
													error={errors[`paymentRows[${index}].number`]}
												/>
												<TextControl
													id={`1702q-payment-${index}-date`}
													label={`Payment ${index + 1} - Date`}
													type="date"
													value={row.date}
													onChange={value => setPayment(index, "date", value)}
													error={errors[`paymentRows[${index}].date`]}
												/>
												{amount(
													`1702q-payment-${index}-amount`,
													`Payment ${index + 1} - Amount`,
													row.amount,
													value => setPayment(index, "amount", value)
												)}
											</Fields>
										</Group>
									))}
									<Fields>
										<TextControl
											id="1702q-machine-validation"
											label="Machine Validation / Revenue Official Receipt Details"
											value={form.machineValidationDetails}
											onChange={value => setField("machineValidationDetails", value)}
										/>
										<TextControl
											id="1702q-receiving-office"
											label="Stamp of Receiving Office / Date of Receipt"
											value={form.receivingOfficeDetails}
											onChange={value => setField("receivingOfficeDetails", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part IV - Schedule 1 - Exempt and Special Rate">
									{declarationGroup(
										"Exempt",
										"schedule1Exempt",
										form.schedule1Exempt,
										computed.exempt
									)}
									{declarationGroup(
										"Special",
										"schedule1Special",
										form.schedule1Special,
										computed.special
									)}
								</Section>

								<Section title="Part IV - Schedule 2 - Regular / Normal Rate">
									<Fields>
										{amount(
											"1702q-regular-sales",
											"Regular - Sales / Receipts / Revenues / Fees",
											form.schedule2Regular.sales,
											value => setRegular("sales", value)
										)}
										{amount(
											"1702q-regular-cost",
											"Regular - Cost of Sales / Services",
											form.schedule2Regular.costOfSales,
											value => setRegular("costOfSales", value)
										)}
										{result(
											"1702q-regular-operation",
											"Regular - Gross Income from Operation",
											computed.regular.grossIncomeFromOperation
										)}
										{amount(
											"1702q-regular-non-operating",
											"Regular - Non-operating and Other Taxable Income",
											form.schedule2Regular.nonOperatingIncome,
											value => setRegular("nonOperatingIncome", value)
										)}
										{result(
											"1702q-regular-gross",
											"Regular - Total Gross Income",
											computed.regular.totalGrossIncome
										)}
										{amount(
											"1702q-regular-itemized",
											"Regular - Itemized Deductions",
											form.schedule2Regular.itemizedDeductions,
											value => setRegular("itemizedDeductions", value)
										)}
										{result(
											"1702q-regular-osd",
											"Regular - Optional Standard Deduction",
											computed.regular.optionalStandardDeduction
										)}
										{result(
											"1702q-regular-taxable-quarter",
											"Regular - Taxable Income This Quarter",
											computed.regular.taxableIncomeThisQuarter
										)}
										{amount(
											"1702q-regular-previous",
											"Regular - Taxable Income Previous Quarter",
											form.schedule2Regular.previousQuarterTaxableIncome,
											value => setRegular("previousQuarterTaxableIncome", value)
										)}
										{result(
											"1702q-regular-taxable-date",
											"Regular - Total Taxable Income to Date",
											computed.regular.totalTaxableIncomeToDate
										)}
										{amount(
											"1702q-regular-rate",
											"Regular - Applicable Income Tax Rate",
											form.schedule2Regular.applicableRate,
											value => setRegular("applicableRate", value)
										)}
										{result(
											"1702q-regular-before-mcit",
											"Regular - Income Tax Due Other than MCIT",
											computed.regular.incomeTaxDueOtherThanMcit
										)}
										{result(
											"1702q-regular-income-tax-due",
											"Regular - Income Tax Due",
											computed.regular.incomeTaxDue
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Schedule 3 - Minimum Corporate Income Tax">
									<BirCorporateTaxBasis
										id="1702q"
										mcitApplicable={form.mcitApplicable}
										onMcitChange={value => setField("mcitApplicable", value)}
									/>
									<Fields>
										{amount(
											"1702q-mcit-first",
											"MCIT - First Quarter Gross Income",
											form.schedule3Mcit.firstQuarterGrossIncome,
											value => setMcit("firstQuarterGrossIncome", value)
										)}
										{amount(
											"1702q-mcit-second",
											"MCIT - Second Quarter Gross Income",
											form.schedule3Mcit.secondQuarterGrossIncome,
											value => setMcit("secondQuarterGrossIncome", value)
										)}
										{amount(
											"1702q-mcit-third",
											"MCIT - Third Quarter Gross Income",
											form.schedule3Mcit.thirdQuarterGrossIncome,
											value => setMcit("thirdQuarterGrossIncome", value)
										)}
										{result(
											"1702q-mcit-total",
											"MCIT - Total Gross Income",
											computed.mcit.totalGrossIncome
										)}
										{amount(
											"1702q-mcit-rate",
											"MCIT - Applicable Rate",
											form.schedule3Mcit.rate,
											value => setMcit("rate", value)
										)}
										{result(
											"1702q-mcit-due",
											"Minimum Corporate Income Tax",
											computed.mcit.minimumCorporateIncomeTax
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Schedule 4 - Tax Credits / Payments">
									<Fields>
										{amount(
											"1702q-credit-prior",
											"Prior Year's Excess Credits",
											form.schedule4Credits.priorYearExcessCredits,
											value => setCredit("priorYearExcessCredits", value)
										)}
										{amount(
											"1702q-credit-payments",
											"Previous Quarter Income Tax Payments",
											form.schedule4Credits.previousQuarterTaxPayments,
											value => setCredit("previousQuarterTaxPayments", value)
										)}
										{amount(
											"1702q-credit-mcit",
											"Previous Quarter MCIT Payments",
											form.schedule4Credits.previousQuarterMcitPayments,
											value => setCredit("previousQuarterMcitPayments", value)
										)}
										{amount(
											"1702q-credit-withheld-previous",
											"Previous Quarter Creditable Tax Withheld",
											form.schedule4Credits.previousQuarterWithheld,
											value => setCredit("previousQuarterWithheld", value)
										)}
										{amount(
											"1702q-credit-withheld-current",
											"Current Quarter Creditable Tax Withheld",
											form.schedule4Credits.currentQuarterWithheld,
											value => setCredit("currentQuarterWithheld", value)
										)}
										{amount(
											"1702q-credit-amended",
											"Payment Made in Previously Filed Return",
											form.schedule4Credits.previouslyFiledPayment,
											value => setCredit("previouslyFiledPayment", value)
										)}
										<TextControl
											id="1702q-credit-other-a-description"
											label="Other Tax Credit A Description"
											value={form.schedule4Credits.otherCreditADescription}
											onChange={value => setCredit("otherCreditADescription", value)}
										/>
										{amount(
											"1702q-credit-other-a",
											"Other Tax Credit A Amount",
											form.schedule4Credits.otherCreditAAmount,
											value => setCredit("otherCreditAAmount", value)
										)}
										<TextControl
											id="1702q-credit-other-b-description"
											label="Other Tax Credit B Description"
											value={form.schedule4Credits.otherCreditBDescription}
											onChange={value => setCredit("otherCreditBDescription", value)}
										/>
										{amount(
											"1702q-credit-other-b",
											"Other Tax Credit B Amount",
											form.schedule4Credits.otherCreditBAmount,
											value => setCredit("otherCreditBAmount", value)
										)}
										{result(
											"1702q-credit-total",
											"Schedule 4 - Total Tax Credits / Payments",
											computed.totalCredits
										)}
									</Fields>
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card data-testid="bir-1702q-preview-panel" className="h-fit min-w-0 xl:sticky xl:top-0">
						<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Fixed PDF Preview</CardTitle>
								<CardDescription>
									The flattened template updates live with every entered value.
								</CardDescription>
							</div>
							<Button
								type="button"
								variant="outline"
								onClick={() => setFullscreen(value => !value)}
							>
								{fullscreen ? "Exit Fullscreen" : "Fullscreen"}
							</Button>
						</CardHeader>
						<CardContent>
							{previewError ? (
								<div className="text-destructive rounded-md border p-4 text-sm">{previewError}</div>
							) : (
								<iframe
									title="BIR Form 1702Q PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_1702Q_TEMPLATE_URL} download>
						<Button type="button" variant="outline">
							Download Blank PDF
						</Button>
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
					<Button type="button" onClick={onDownload} disabled={isGenerating || isSaving}>
						{isGenerating ? "Generating…" : "Fill & Download PDF"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
