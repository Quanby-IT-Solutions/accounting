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
import { BirValidationSummary } from "@/features/bir-compliance/components/bir-validation-summary"

import {
	calculateBir1702Ex,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	ORDINARY_DEDUCTION_FIELDS,
	validateBir1702ExForm,
	type Bir1702ExFormData,
	type PaymentRow,
	type ReconciliationRow,
	type Signatory,
	type SpecialDeductionRow,
} from "./1702-ex-model"
import { BIR_1702_EX_TEMPLATE_URL } from "./1702-ex-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1702ExFormData
	onFormChange: (form: Bir1702ExFormData) => void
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
		<div data-bir-1702-ex-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1702-ex-section={title}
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

export function Bir1702ExFormModal({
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
	const errors = validateBir1702ExForm(form)
	const computed = calculateBir1702Ex(form)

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

	function setField<Key extends keyof Bir1702ExFormData>(key: Key, value: Bir1702ExFormData[Key]) {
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

	function setSpecialDeduction(index: number, key: keyof SpecialDeductionRow, value: string) {
		setField(
			"specialDeductions",
			form.specialDeductions.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function setReconciliation(
		field:
			"reconciliationAdditions" | "reconciliationNonTaxable" | "reconciliationSpecialDeductions",
		index: number,
		key: keyof ReconciliationRow,
		value: string
	) {
		setField(
			field,
			form[field].map((row, candidate) => (candidate === index ? { ...row, [key]: value } : row))
		)
	}

	function amount(id: string, label: string, value: string, onChange: (value: string) => void) {
		return (
			<TextControl
				key={id}
				id={id}
				label={label}
				value={value}
				onChange={next => onChange(normalizeWholeAmount(next))}
			/>
		)
	}

	function result(id: string, label: string, value: number) {
		return <TextControl key={id} id={id} label={label} value={formatWhole(value)} readOnly />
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
						{editing ? "Edit" : "Create"} BIR Form No. 1702-EX - Annual Income Tax Return
					</DialogTitle>
					<DialogDescription>
						All three pages mirror the January 2018 ENCS form. Changes update the fixed PDF overlay
						immediately.
					</DialogDescription>
				</DialogHeader>

				<div
					ref={setScrollAreaRef}
					className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]"
				>
					<Card data-testid="bir-1702-ex-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 1702-EX - Annual Income Tax Return</CardTitle>
							<CardDescription>
								Enter the return details and schedules to update the PDF preview.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							<fieldset disabled={isSaving || readOnly} className="space-y-6">
								<Section title="Return Details">
									<Fields>
										<ChoiceGroup legend="For the">
											<Choice
												id="1702-ex-calendar"
												label="Calendar"
												checked={form.periodType === "calendar"}
												onChange={() => setField("periodType", "calendar")}
											/>
											<Choice
												id="1702-ex-fiscal"
												label="Fiscal"
												checked={form.periodType === "fiscal"}
												onChange={() => setField("periodType", "fiscal")}
											/>
										</ChoiceGroup>
										<ChoiceGroup legend="ATC">
											<Choice
												id="1702-ex-atc-ic011"
												label="IC011 - Exempt Corporation"
												checked={form.atc === "IC011"}
												onChange={() => setField("atc", "IC011")}
											/>
											<Choice
												id="1702-ex-atc-ic021"
												label="IC021 - General Professional Partnership"
												checked={form.atc === "IC021"}
												onChange={() => setField("atc", "IC021")}
											/>
										</ChoiceGroup>
										<TextControl
											id="1702-ex-year-month"
											label="Year Ended Month"
											value={form.yearEndedMonth}
											onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
											error={errors.yearEndedMonth}
										/>
										<TextControl
											id="1702-ex-year-year"
											label="Year Ended Year"
											value={form.yearEndedYear}
											onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
											error={errors.yearEndedYear}
										/>
										<ChoiceGroup legend="Amended Return">
											<Choice
												id="1702-ex-amended-yes"
												label="Yes"
												checked={form.amendedReturn === "yes"}
												onChange={() => setField("amendedReturn", "yes")}
											/>
											<Choice
												id="1702-ex-amended-no"
												label="No"
												checked={form.amendedReturn === "no"}
												onChange={() => setField("amendedReturn", "no")}
											/>
										</ChoiceGroup>
										<ChoiceGroup legend="Short Period Return">
											<Choice
												id="1702-ex-short-yes"
												label="Yes"
												checked={form.shortPeriodReturn === "yes"}
												onChange={() => setField("shortPeriodReturn", "yes")}
											/>
											<Choice
												id="1702-ex-short-no"
												label="No"
												checked={form.shortPeriodReturn === "no"}
												onChange={() => setField("shortPeriodReturn", "no")}
											/>
										</ChoiceGroup>
									</Fields>
								</Section>

								<Section title="Part I - Background Information">
									<Fields>
										<TextControl
											id="1702-ex-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<TextControl
											id="1702-ex-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<TextControl
											id="1702-ex-name"
											label="Registered Name"
											value={form.registeredName}
											onChange={value => setField("registeredName", value)}
											error={errors.registeredName}
										/>
										<TextControl
											id="1702-ex-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
										/>
										<TextControl
											id="1702-ex-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
										/>
										<TextControl
											id="1702-ex-incorporation"
											label="Date of Incorporation / Organization"
											type="date"
											value={form.dateOfIncorporation}
											onChange={value => setField("dateOfIncorporation", value)}
										/>
										<TextControl
											id="1702-ex-contact"
											label="Contact Number"
											value={form.contactNumber}
											onChange={value => setField("contactNumber", value)}
										/>
										<TextControl
											id="1702-ex-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
										/>
										<ChoiceGroup legend="Method of Deduction">
											<Choice
												id="1702-ex-itemized"
												label="Itemized Deduction"
												checked={form.deductionMethod === "itemized"}
												onChange={() => setField("deductionMethod", "itemized")}
											/>
											<Choice
												id="1702-ex-osd"
												label="Optional Standard Deduction"
												checked={form.deductionMethod === "osd"}
												onChange={() => setField("deductionMethod", "osd")}
											/>
										</ChoiceGroup>
										<TextControl
											id="1702-ex-legal-basis"
											label="Legal Basis of Tax Exemption"
											value={form.legalBasisOfExemption}
											onChange={value => setField("legalBasisOfExemption", value)}
											error={errors.legalBasis}
										/>
										<TextControl
											id="1702-ex-agency"
											label="Investment Promotion Agency / Government Agency"
											value={form.investmentPromotionAgency}
											onChange={value => setField("investmentPromotionAgency", value)}
										/>
										<TextControl
											id="1702-ex-activity"
											label="Registered Activity / Registration Number"
											value={form.registeredActivity}
											onChange={value => setField("registeredActivity", value)}
										/>
										<TextControl
											id="1702-ex-relief-from"
											label="Tax Relief Effectivity From"
											type="date"
											value={form.reliefEffectivityFrom}
											onChange={value => setField("reliefEffectivityFrom", value)}
										/>
										<TextControl
											id="1702-ex-relief-to"
											label="Tax Relief Effectivity To"
											type="date"
											value={form.reliefEffectivityTo}
											onChange={value => setField("reliefEffectivityTo", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part II - Total Tax Payable">
									<Fields>
										{result("1702-ex-tax-due", "18 Tax Due", computed.taxDue)}
										{result(
											"1702-ex-credits",
											"19 Total Tax Credits / Payments",
											computed.totalTaxCredits
										)}
										{result(
											"1702-ex-overpayment",
											"20 Tax Payable / (Overpayment)",
											computed.overpayment
										)}
										{amount(
											"1702-ex-compromise",
											"21 Compromise Penalty",
											form.compromisePenalty,
											value => setField("compromisePenalty", value)
										)}
										{result(
											"1702-ex-total-payable",
											"22 Total Amount Payable / (Overpayment)",
											computed.totalAmountPayable
										)}
										<ChoiceGroup legend="Overpayment Disposition">
											{(
												[
													["refund", "Refund"],
													["tcc", "Tax Credit Certificate"],
													["carryover", "Carry Over as Tax Credit"],
												] as const
											).map(([value, label]) => (
												<Choice
													key={value}
													id={`1702-ex-disposition-${value}`}
													label={label}
													checked={form.overpaymentDisposition === value}
													onChange={() => setField("overpaymentDisposition", value)}
												/>
											))}
										</ChoiceGroup>
									</Fields>
								</Section>

								<Section title="Declaration and Signatories">
									<Fields>
										<TextControl
											id="1702-ex-attachments"
											label="Number of Attachments"
											value={form.numberOfAttachments}
											onChange={value => setField("numberOfAttachments", digitsOnly(value, 5))}
										/>
										{(["president", "treasurer"] as const).flatMap(party => [
											<TextControl
												key={`${party}-name`}
												id={`1702-ex-${party}-name`}
												label={`${party === "president" ? "President / Principal Officer" : "Treasurer / Assistant Treasurer"} Name`}
												value={form[party].name}
												onChange={value => setSignatory(party, "name", value)}
												error={errors[`${party}Name`]}
											/>,
											<TextControl
												key={`${party}-title`}
												id={`1702-ex-${party}-title`}
												label={`${party === "president" ? "President" : "Treasurer"} Title`}
												value={form[party].title}
												onChange={value => setSignatory(party, "title", value)}
											/>,
											<TextControl
												key={`${party}-tin`}
												id={`1702-ex-${party}-tin`}
												label={`${party === "president" ? "President" : "Treasurer"} TIN`}
												value={form[party].tin}
												onChange={value => setSignatory(party, "tin", digitsOnly(value, 14))}
											/>,
										])}
									</Fields>
								</Section>

								<Section title="Part III - Details of Payment">
									{form.paymentRows.map((row, index) => (
										<Group key={index} title={`Payment Row ${index + 1}`}>
											<Fields>
												<TextControl
													id={`1702-ex-payment-${index}-particulars`}
													label="Particulars"
													value={row.particulars}
													onChange={value => setPayment(index, "particulars", value)}
													error={errors[`paymentRows[${index}].particulars`]}
												/>
												<TextControl
													id={`1702-ex-payment-${index}-bank`}
													label="Drawee Bank / Agency"
													value={row.draweeBank}
													onChange={value => setPayment(index, "draweeBank", value)}
													error={errors[`paymentRows[${index}].draweeBank`]}
												/>
												<TextControl
													id={`1702-ex-payment-${index}-number`}
													label="Number"
													value={row.number}
													onChange={value => setPayment(index, "number", value)}
													error={errors[`paymentRows[${index}].number`]}
												/>
												<TextControl
													id={`1702-ex-payment-${index}-date`}
													label="Date"
													type="date"
													value={row.date}
													onChange={value => setPayment(index, "date", value)}
													error={errors[`paymentRows[${index}].date`]}
												/>
												{amount(`1702-ex-payment-${index}-amount`, "Amount", row.amount, value =>
													setPayment(index, "amount", value)
												)}
											</Fields>
										</Group>
									))}
									<Fields>
										<TextControl
											id="1702-ex-machine-validation"
											label="Machine Validation / Revenue Official Receipt"
											value={form.machineValidationDetails}
											onChange={value => setField("machineValidationDetails", value)}
										/>
										<TextControl
											id="1702-ex-receiving-office"
											label="Receiving Office / Date of Receipt"
											value={form.receivingOfficeDetails}
											onChange={value => setField("receivingOfficeDetails", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part IV - Computation of Tax">
									<Fields>
										{amount(
											"1702-ex-sales",
											"28 Sales / Receipts / Revenues / Fees",
											form.sales,
											value => setField("sales", value)
										)}
										{amount(
											"1702-ex-returns",
											"29 Sales Returns, Allowances and Discounts",
											form.salesReturns,
											value => setField("salesReturns", value)
										)}
										{result(
											"1702-ex-net-sales",
											"30 Net Sales / Receipts / Revenues / Fees",
											computed.netSales
										)}
										{amount(
											"1702-ex-cost",
											"31 Cost of Sales / Services",
											form.costOfSales,
											value => setField("costOfSales", value)
										)}
										{result(
											"1702-ex-gross-operation",
											"32 Gross Income from Operation",
											computed.grossIncomeFromOperation
										)}
										{amount(
											"1702-ex-other-income",
											"33 Other Taxable Income",
											form.otherIncome,
											value => setField("otherIncome", value)
										)}
										{result(
											"1702-ex-total-gross",
											"34 Total Gross Income",
											computed.totalGrossIncome
										)}
										{result(
											"1702-ex-ordinary-total",
											"35 Ordinary Allowable Itemized Deductions",
											computed.totalOrdinaryDeductions
										)}
										{result(
											"1702-ex-special-total",
											"36 Special Allowable Itemized Deductions",
											computed.totalSpecialDeductions
										)}
										{result(
											"1702-ex-itemized-total",
											"37 Total Itemized Deductions",
											computed.totalItemizedDeductions
										)}
										{result(
											"1702-ex-osd-total",
											"38 Optional Standard Deduction",
											computed.optionalStandardDeduction
										)}
										{result(
											"1702-ex-selected-deductions",
											"39 Selected Deductions",
											computed.selectedDeductions
										)}
										{result(
											"1702-ex-taxable-income",
											"40 Net Taxable Income",
											computed.netTaxableIncome
										)}
										{result("1702-ex-exempt-tax-rate", "40 Applicable Exempt Tax Rate (%)", 0)}
										<TextControl
											id="1702-ex-tax-rate"
											label="Regular Tax Rate for Tax Relief Computation (%)"
											value={form.regularIncomeTaxRate}
											onChange={value =>
												setField("regularIncomeTaxRate", normalizeWholeAmount(value))
											}
										/>
										{result("1702-ex-income-tax-due", "41 Income Tax Due (0%)", computed.taxDue)}
									</Fields>
									<Group title="Tax Credits / Payments">
										<Fields>
											{(
												[
													["priorYearExcessCredits", "42 Prior Year's Excess Credits"],
													["previousQuarterPayments", "43 Previous Quarter Income Tax Payments"],
													[
														"previousQuarterWithheld",
														"44 Previous Quarter Creditable Tax Withheld",
													],
													["fourthQuarterWithheld", "45 Fourth Quarter Creditable Tax Withheld"],
													["foreignTaxCredits", "46 Foreign Tax Credits"],
													["previouslyFiledPayment", "47 Payment in Previously Filed Return"],
												] as const
											).map(([key, label]) =>
												amount(`1702-ex-${key}`, label, form[key], value => setField(key, value))
											)}
											<TextControl
												id="1702-ex-credit-a-description"
												label="48 Other Tax Credit A Description"
												value={form.otherTaxCreditADescription}
												onChange={value => setField("otherTaxCreditADescription", value)}
											/>
											{amount(
												"1702-ex-credit-a",
												"48 Other Tax Credit A Amount",
												form.otherTaxCreditAAmount,
												value => setField("otherTaxCreditAAmount", value)
											)}
											<TextControl
												id="1702-ex-credit-b-description"
												label="49 Other Tax Credit B Description"
												value={form.otherTaxCreditBDescription}
												onChange={value => setField("otherTaxCreditBDescription", value)}
											/>
											{amount(
												"1702-ex-credit-b",
												"49 Other Tax Credit B Amount",
												form.otherTaxCreditBAmount,
												value => setField("otherTaxCreditBAmount", value)
											)}
											{result(
												"1702-ex-total-tax-credits",
												"50 Total Tax Credits / Payments",
												computed.totalTaxCredits
											)}
											{result(
												"1702-ex-page-two-overpayment",
												"51 Tax Payable / (Overpayment)",
												computed.overpayment
											)}
										</Fields>
									</Group>
								</Section>

								<Section title="Part V - Tax Relief Availment">
									<Fields>
										{result(
											"1702-ex-regular-tax",
											"52 Income Tax Otherwise Due at Regular Rate",
											computed.regularIncomeTaxOtherwiseDue
										)}
										{result(
											"1702-ex-special-relief",
											"53 Tax Relief from Special Allowable Deductions",
											computed.specialDeductionTaxRelief
										)}
										{result(
											"1702-ex-total-relief",
											"54 Total Tax Relief Availment",
											computed.totalTaxRelief
										)}
									</Fields>
								</Section>

								<Section title="Part VI - Schedule 1 - Ordinary Allowable Itemized Deductions">
									<Fields>
										{ORDINARY_DEDUCTION_FIELDS.map(([key, label], index) =>
											amount(
												`1702-ex-ordinary-${key}`,
												`${index + 1} ${label}`,
												form.ordinaryDeductions[key],
												value =>
													setField("ordinaryDeductions", {
														...form.ordinaryDeductions,
														[key]: value,
													})
											)
										)}
										{result(
											"1702-ex-ordinary-grand-total",
											"18 Total Ordinary Allowable Itemized Deductions",
											computed.totalOrdinaryDeductions
										)}
									</Fields>
								</Section>

								<Section title="Part VI - Schedule 2 - Special Allowable Itemized Deductions">
									{form.specialDeductions.map((row, index) => (
										<Group key={index} title={`Special Deduction ${index + 1}`}>
											<Fields>
												<TextControl
													id={`1702-ex-special-${index}-description`}
													label="Description"
													value={row.description}
													onChange={value => setSpecialDeduction(index, "description", value)}
												/>
												<TextControl
													id={`1702-ex-special-${index}-legal`}
													label="Legal Basis"
													value={row.legalBasis}
													onChange={value => setSpecialDeduction(index, "legalBasis", value)}
												/>
												{amount(`1702-ex-special-${index}-amount`, "Amount", row.amount, value =>
													setSpecialDeduction(index, "amount", value)
												)}
											</Fields>
										</Group>
									))}
									<Fields>
										{result(
											"1702-ex-special-grand-total",
											"Total Special Allowable Itemized Deductions",
											computed.totalSpecialDeductions
										)}
									</Fields>
								</Section>

								<Section title="Part VI - Schedule 3 - Reconciliation of Net Income">
									<Fields>
										{amount(
											"1702-ex-reconciliation-net",
											"1 Net Income / (Loss) per Books",
											form.reconciliationNetIncome,
											value => setField("reconciliationNetIncome", value)
										)}
										{result(
											"1702-ex-reconciliation-addition-total",
											"4 Total Income after Additions",
											computed.reconciliationIncomeBeforeDeductions
										)}
										{result(
											"1702-ex-reconciliation-deduction-total",
											"9 Total Deductions",
											computed.reconciliationTotalDeductions
										)}
										{result(
											"1702-ex-reconciliation-taxable",
											"10 Net Taxable Income",
											computed.reconciliationTaxableIncome
										)}
									</Fields>
									{(
										[
											["reconciliationAdditions", "Additions to Net Income"],
											["reconciliationNonTaxable", "Non-taxable Income"],
											["reconciliationSpecialDeductions", "Special Deductions"],
										] as const
									).map(([field, title]) => (
										<Group key={field} title={title}>
											{form[field].map((row, index) => (
												<Fields key={index}>
													<TextControl
														id={`1702-ex-${field}-${index}-description`}
														label={`Row ${index + 1} Description`}
														value={row.description}
														onChange={value =>
															setReconciliation(field, index, "description", value)
														}
													/>
													{amount(
														`1702-ex-${field}-${index}-amount`,
														`Row ${index + 1} Amount`,
														row.amount,
														value => setReconciliation(field, index, "amount", value)
													)}
												</Fields>
											))}
										</Group>
									))}
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card
						data-testid="bir-1702-ex-preview-panel"
						className="h-fit min-w-0 xl:sticky xl:top-0"
					>
						<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Fixed PDF Preview</CardTitle>
								<CardDescription>
									The three-page flattened template updates live with every entered value.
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
									title="BIR Form 1702-EX PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_1702_EX_TEMPLATE_URL} download>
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
