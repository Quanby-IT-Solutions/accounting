"use client"

import { useState, type ReactNode } from "react"

import {
	VAT_PURCHASE_FIELDS,
	vatReturnIssues,
	type VatPurchaseReview,
} from "@repo/contracts/bir-2550q"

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
	calculateBir2550Q,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir2550QForm,
	type AdvanceVatRow,
	type Bir2550QFormData,
	type CapitalGoodRow,
	type PaymentRow,
	type Signatory,
	type WithholdingRow,
} from "./2550q-model"
import { BIR_2550Q_TEMPLATE_URL } from "./2550q-pdf"

type Props = {
	open: boolean
	editing: boolean
	sourceGenerated: boolean
	readOnly?: boolean
	isSaving?: boolean
	downloadDisabled?: boolean
	form: Bir2550QFormData
	onFormChange: (form: Bir2550QFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	previewSource: string
	previewError: string | null
}

const SYSTEM_CALCULATED_AMOUNT_FIELDS = new Set<string>([
	...VAT_PURCHASE_FIELDS,
	"vatableSales",
	"vatableOutputTax",
	"zeroRatedSales",
	"exemptSales",
	"domesticPurchases",
	"domesticPurchasesInputTax",
	"domesticPurchasesNoInputTax",
	"vatExemptImportations",
	"exemptSalesForAllocation",
	"totalSalesForAllocation",
])

function Control({
	id,
	label,
	value,
	onChange,
	type = "text",
	maxLength,
	readOnly,
	error,
}: {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	type?: "date" | "email" | "text"
	maxLength?: number
	readOnly?: boolean
	error?: string
}) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				value={value}
				maxLength={maxLength}
				readOnly={readOnly}
				onChange={event => onChange?.(event.target.value)}
				aria-invalid={Boolean(error)}
				className={readOnly ? "bg-muted/50 font-medium tabular-nums" : undefined}
			/>
			{error ? <p className="text-destructive text-xs">{error}</p> : null}
		</div>
	)
}

function Choice({
	id,
	label,
	checked,
	disabled = false,
	onChange,
}: {
	id: string
	label: string
	checked: boolean
	disabled?: boolean
	onChange: () => void
}) {
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm">
			<Checkbox
				id={id}
				aria-label={label}
				disabled={disabled}
				checked={checked}
				onCheckedChange={onChange}
				className="mt-0.5"
			/>
			<span>{label}</span>
		</label>
	)
}

function Fields({ children }: { children: ReactNode }) {
	return (
		<div data-bir-2550q-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-2550q-section={title}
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
			<h3 className="text-xs font-semibold uppercase tracking-wide">{title}</h3>
			{children}
		</div>
	)
}

function fieldLabel(value: string) {
	const spaced = value.replaceAll(/([A-Z])/g, " $1")
	return `${spaced[0]!.toUpperCase()}${spaced.slice(1)}`
}

export function Bir2550QFormModal({
	open,
	editing,
	sourceGenerated,
	readOnly = false,
	isSaving = false,
	downloadDisabled = false,
	form,
	onFormChange,
	onOpenChange,
	onSave,
	onDownload,
	isGenerating,
	previewSource,
	previewError,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const computed = calculateBir2550Q(form)
	const errors = validateBir2550QForm(form)
	const reviewIssues = vatReturnIssues(form, true)

	function setField<Key extends keyof Bir2550QFormData>(key: Key, value: Bir2550QFormData[Key]) {
		if (!readOnly) onFormChange({ ...form, adjustmentsReviewed: false, [key]: value })
	}

	function setSignatory(
		party: "individualSignatory" | "nonIndividualSignatory",
		key: keyof Signatory,
		value: string
	) {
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

	function setCapitalGood(index: number, key: keyof CapitalGoodRow, value: string) {
		setField(
			"capitalGoodRows",
			form.capitalGoodRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function setWithholding(index: number, key: keyof WithholdingRow, value: string) {
		setField(
			"withholdingRows",
			form.withholdingRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function setAdvanceVat(index: number, key: keyof AdvanceVatRow, value: string) {
		setField(
			"advanceVatRows",
			form.advanceVatRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function amountControl(
		id: string,
		label: string,
		key:
			| "vatPaidPreviously"
			| "otherCreditsAmount"
			| "surcharge"
			| "interest"
			| "compromise"
			| "vatableSales"
			| "vatableOutputTax"
			| "zeroRatedSales"
			| "exemptSales"
			| "outputVatUncollected"
			| "outputVatRecovered"
			| "inputTaxCarriedOver"
			| "inputTaxDeferredPrevious"
			| "transitionalInputTax"
			| "presumptiveInputTax"
			| "otherPreviousInputTax"
			| "domesticPurchases"
			| "domesticPurchasesInputTax"
			| "nonResidentServices"
			| "nonResidentServicesInputTax"
			| "importations"
			| "importationsInputTax"
			| "otherCurrentPurchases"
			| "otherCurrentInputTax"
			| "domesticPurchasesNoInputTax"
			| "vatExemptImportations"
			| "capitalGoodsDeferredCurrent"
			| "vatRefundClaimed"
			| "inputVatUnpaidPayables"
			| "otherInputDeduction"
			| "settledUnpaidInputVat"
			| "exemptDirectInputTax"
			| "exemptSalesForAllocation"
			| "totalSalesForAllocation"
			| "commonInputTax"
	) {
		return (
			<Control
				id={id}
				label={label}
				value={form[key]}
				onChange={value => setField(key, normalizeAmount(value))}
				readOnly={
					(sourceGenerated && SYSTEM_CALCULATED_AMOUNT_FIELDS.has(key)) ||
					key === "inputTaxDeferredPrevious" ||
					key === "capitalGoodsDeferredCurrent"
				}
			/>
		)
	}

	function result(id: string, label: string, value: number) {
		return <Control id={id} label={label} value={formatMoney(value)} readOnly />
	}

	return (
		<Dialog
			open={open}
			onOpenChange={nextOpen => {
				if (!isSaving) onOpenChange(nextOpen)
			}}
		>
			<DialogContent
				className={
					fullscreen
						? "flex h-screen max-h-screen w-screen max-w-none flex-col rounded-none p-0 sm:max-w-none"
						: "flex h-[92vh] max-h-[92vh] w-[96vw] max-w-[96vw] flex-col p-0 sm:max-w-[96vw]"
				}
			>
				<DialogHeader className="border-b px-6 py-4">
					<DialogTitle>
						{sourceGenerated ? "Review system-generated" : editing ? "Edit" : "Create"} BIR Form No.
						2550Q - Quarterly Value-Added Tax Return
					</DialogTitle>
					<DialogDescription>
						{readOnly
							? "This saved return is read-only. Its values preserve the snapshot used for review and filing."
							: sourceGenerated
								? "Sales and purchase VAT fields are locked to the posted-book snapshot. Filing details and permitted adjustments remain reviewable."
								: "Every page 1 field, VAT computation item, and page 2 schedule updates on the fixed April 2024 template."}
					</DialogDescription>
				</DialogHeader>

				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]">
					<Card data-testid="bir-2550q-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 2550Q</CardTitle>
							<CardDescription>
								Review the quarterly VAT details in the printed form order.
							</CardDescription>
							{sourceGenerated ? (
								<div className="mt-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-100">
									Book totals are filled from the saved Sales and Purchases Book snapshot. Review
									purchase classifications, carryovers, credits, adjustments, and filing details
									against your supporting records.
								</div>
							) : null}
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							{form.periodType === "calendar" && form.yearEndedMonth !== "12" && (
								<div
									role="alert"
									className="mb-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
								>
									This saved calendar-year return has a year-end month other than December. Review
									it through your filing process before use; the saved snapshot has not been
									changed.
								</div>
							)}
							<fieldset disabled={readOnly || isSaving} className="min-w-0 space-y-6">
								<Section title="Return Details">
									<Fields>
										<Group title="For the">
											<div className="flex gap-4">
												{(["calendar", "fiscal"] as const).map(value => (
													<Choice
														key={value}
														id={`vat-period-${value}`}
														label={fieldLabel(value)}
														disabled={sourceGenerated}
														checked={form.periodType === value}
														onChange={() => setField("periodType", value)}
													/>
												))}
											</div>
										</Group>
										<Group title="Quarter">
											<div className="flex flex-wrap gap-4">
												{(["first", "second", "third", "fourth"] as const).map((value, index) => (
													<Choice
														key={value}
														id={`vat-quarter-${value}`}
														label={`${index + 1}${index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"}`}
														disabled={sourceGenerated}
														checked={form.quarter === value}
														onChange={() => setField("quarter", value)}
													/>
												))}
											</div>
										</Group>
										<Control
											id="vat-year-month"
											readOnly={sourceGenerated}
											label="Year Ended Month"
											value={form.yearEndedMonth}
											onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
											error={errors.yearEndedMonth}
										/>
										<Control
											id="vat-year"
											readOnly={sourceGenerated}
											label="Year Ended Year"
											value={form.yearEndedYear}
											onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
											error={errors.yearEndedYear}
										/>
										<Control
											id="vat-period-from"
											readOnly={sourceGenerated}
											label="Return Period From"
											type="date"
											value={form.periodFrom}
											onChange={value => setField("periodFrom", value)}
											error={errors.returnPeriod}
										/>
										<Control
											id="vat-period-to"
											readOnly={sourceGenerated}
											label="Return Period To"
											type="date"
											value={form.periodTo}
											onChange={value => setField("periodTo", value)}
										/>
										{(
											[
												["amendedReturn", "Amended Return"],
												["shortPeriodReturn", "Short Period Return"],
											] as const
										).map(([key, title]) => (
											<Group key={key} title={title}>
												<div className="flex gap-4">
													{(["yes", "no"] as const).map(value => (
														<Choice
															key={value}
															id={`vat-${key}-${value}`}
															label={fieldLabel(value)}
															checked={form[key] === value}
															onChange={() => setField(key, value)}
														/>
													))}
												</div>
											</Group>
										))}
									</Fields>
								</Section>

								<Section title="Part I - Background Information">
									<Fields>
										<Control
											id="vat-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<Control
											id="vat-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<Control
											id="vat-name"
											label="Taxpayer's Name"
											value={form.taxpayerName}
											onChange={value => setField("taxpayerName", value)}
											error={errors.taxpayerName}
											maxLength={40}
										/>
										<Control
											id="vat-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
											maxLength={71}
										/>
										<Control
											id="vat-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
											error={errors.zipCode}
										/>
										<Control
											id="vat-contact"
											label="Contact Number"
											value={form.contactNumber}
											onChange={value => setField("contactNumber", value)}
											error={errors.contactNumber}
										/>
										<Control
											id="vat-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
											error={errors.emailAddress}
											maxLength={27}
										/>
										<Group title="Taxpayer Classification">
											<div className="flex flex-wrap gap-4">
												{(["micro", "small", "medium", "large"] as const).map(value => (
													<Choice
														key={value}
														id={`vat-class-${value}`}
														label={fieldLabel(value)}
														checked={form.classification === value}
														onChange={() => setField("classification", value)}
													/>
												))}
											</div>
										</Group>
										<Group title="Tax Relief Under Special Law / Treaty">
											<div className="flex gap-4">
												{(["yes", "no"] as const).map(value => (
													<Choice
														key={value}
														id={`vat-relief-${value}`}
														label={fieldLabel(value)}
														checked={form.taxRelief === value}
														onChange={() => setField("taxRelief", value)}
													/>
												))}
											</div>
										</Group>
										<Control
											id="vat-relief-details"
											label="Tax Relief Details"
											value={form.taxReliefDetails}
											onChange={value => setField("taxReliefDetails", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part II - Total Tax Payable">
									<Fields>
										{result(
											"vat-net-payable",
											"15 Net VAT Payable / Excess Input Tax",
											computed.netVatPayable
										)}
										{result(
											"vat-withheld-total",
											"16 Creditable VAT Withheld",
											computed.creditableVatWithheld
										)}
										{result(
											"vat-advance-total",
											"17 Advance VAT Payments",
											computed.advanceVatPayments
										)}
										{amountControl(
											"vat-paid-previously",
											"18 VAT Paid in Return Previously Filed",
											"vatPaidPreviously"
										)}
										<Control
											id="vat-other-credit-description"
											label="19 Other Credits / Payment Description"
											value={form.otherCreditsDescription}
											onChange={value => setField("otherCreditsDescription", value)}
										/>
										{amountControl(
											"vat-other-credit-amount",
											"19 Other Credits / Payment Amount",
											"otherCreditsAmount"
										)}
										{result(
											"vat-credit-total",
											"20 Total Tax Credits / Payment",
											computed.totalTaxCredits
										)}
										{result(
											"vat-still-payable",
											"21 Tax Still Payable / Excess Credits",
											computed.taxStillPayable
										)}
										{amountControl("vat-surcharge", "22 Surcharge", "surcharge")}
										{amountControl("vat-interest", "23 Interest", "interest")}
										{amountControl("vat-compromise", "24 Compromise", "compromise")}
										{result("vat-penalty-total", "25 Total Penalties", computed.totalPenalties)}
										{result(
											"vat-total-payable",
											"26 Total Amount Payable / Excess Credits",
											computed.totalAmountPayable
										)}
									</Fields>
								</Section>

								<Section title="Declaration and Signatories">
									{(
										[
											["individualSignatory", "Individual / Authorized Representative"],
											["nonIndividualSignatory", "President / Authorized Officer"],
										] as const
									).map(([party, title]) => (
										<Group key={party} title={title}>
											<Fields>
												{(["name", "title", "tin"] as const).map(key => (
													<Control
														key={key}
														id={`vat-${party}-${key}`}
														label={key === "tin" ? "TIN" : fieldLabel(key)}
														value={form[party][key]}
														onChange={value =>
															setSignatory(
																party,
																key,
																key === "tin" ? digitsOnly(value, 14) : value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										<Control
											id="vat-agent-accreditation"
											label="Tax Agent Accreditation / Attorney's Roll No."
											value={form.taxAgentAccreditationNo}
											onChange={value => setField("taxAgentAccreditationNo", value)}
										/>
										<Control
											id="vat-agent-issued"
											label="Date of Issue"
											type="date"
											value={form.accreditationDateIssued}
											onChange={value => setField("accreditationDateIssued", value)}
										/>
										<Control
											id="vat-agent-expiry"
											label="Expiry Date"
											type="date"
											value={form.accreditationDateExpiry}
											onChange={value => setField("accreditationDateExpiry", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part III - Details of Payment">
									{form.paymentRows.map((row, index) => (
										<Group key={index} title={`Payment ${index + 1}`}>
											<Fields>
												{(["particulars", "draweeBank", "number", "date", "amount"] as const).map(
													key => (
														<Control
															key={key}
															id={`vat-payment-${index}-${key}`}
															label={fieldLabel(key)}
															type={key === "date" ? "date" : "text"}
															value={row[key]}
															onChange={value =>
																setPayment(
																	index,
																	key,
																	key === "amount" ? normalizeAmount(value) : value
																)
															}
														/>
													)
												)}
											</Fields>
										</Group>
									))}
									<Fields>
										<Control
											id="vat-machine-validation"
											label="Machine Validation / Revenue Receipt Details"
											value={form.machineValidationDetails}
											onChange={value => setField("machineValidationDetails", value)}
										/>
										<Control
											id="vat-receiving-office"
											label="Receiving Office / AAB Details"
											value={form.receivingOfficeDetails}
											onChange={value => setField("receivingOfficeDetails", value)}
										/>
									</Fields>
								</Section>

								<Section title="Part IV - Sales and Output Tax">
									<Fields>
										{amountControl("vat-vatable-sales", "31A VATable Sales", "vatableSales")}
										{amountControl("vat-output-tax", "31B Output Tax", "vatableOutputTax")}
										{amountControl("vat-zero-sales", "32 Zero-Rated Sales", "zeroRatedSales")}
										{amountControl("vat-exempt-sales", "33 Exempt Sales", "exemptSales")}
										{result("vat-total-sales", "34A Total Sales", computed.totalSales)}
										{result("vat-total-output", "34B Total Output Tax", computed.totalOutputTax)}
										{amountControl(
											"vat-uncollected",
											"35 Output VAT on Uncollected Receivables",
											"outputVatUncollected"
										)}
										{amountControl(
											"vat-recovered",
											"36 Output VAT on Recovered Receivables",
											"outputVatRecovered"
										)}
										{result(
											"vat-adjusted-output",
											"37 Total Adjusted Output Tax Due",
											computed.adjustedOutputTax
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Allowable Input Tax">
									<Fields>
										{amountControl(
											"vat-input-carried",
											"38 Input Tax Carried Over",
											"inputTaxCarriedOver"
										)}
										{amountControl(
											"vat-input-deferred-previous",
											"39 Deferred Input Tax from Previous Quarter",
											"inputTaxDeferredPrevious"
										)}
										{amountControl(
											"vat-transitional-input",
											"40 Transitional Input Tax",
											"transitionalInputTax"
										)}
										{amountControl(
											"vat-presumptive-input",
											"41 Presumptive Input Tax",
											"presumptiveInputTax"
										)}
										<Control
											id="vat-other-previous-desc"
											label="42 Other Input Tax Description"
											value={form.otherPreviousInputDescription}
											onChange={value => setField("otherPreviousInputDescription", value)}
										/>
										{amountControl(
											"vat-other-previous-tax",
											"42 Other Input Tax",
											"otherPreviousInputTax"
										)}
										{result(
											"vat-previous-input-total",
											"43 Total Previous Input Tax",
											computed.previousInputTax
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Current Transactions">
									<Fields>
										{amountControl(
											"vat-domestic-purchases",
											"44A Domestic Purchases",
											"domesticPurchases"
										)}
										{amountControl(
											"vat-domestic-input",
											"44B Domestic Purchases Input Tax",
											"domesticPurchasesInputTax"
										)}
										{amountControl(
											"vat-nonresident-services",
											"45A Services Rendered by Non-Residents",
											"nonResidentServices"
										)}
										{amountControl(
											"vat-nonresident-input",
											"45B Non-Resident Services Input Tax",
											"nonResidentServicesInputTax"
										)}
										{amountControl("vat-importations", "46A Importations", "importations")}
										{amountControl(
											"vat-importations-input",
											"46B Importations Input Tax",
											"importationsInputTax"
										)}
										<Control
											id="vat-other-current-desc"
											label="47 Other Current Purchases Description"
											value={form.otherCurrentDescription}
											onChange={value => setField("otherCurrentDescription", value)}
										/>
										{amountControl(
											"vat-other-current-purchases",
											"47A Other Current Purchases",
											"otherCurrentPurchases"
										)}
										{amountControl(
											"vat-other-current-input",
											"47B Other Current Input Tax",
											"otherCurrentInputTax"
										)}
										{amountControl(
											"vat-domestic-no-input",
											"48 Domestic Purchases with No Input Tax",
											"domesticPurchasesNoInputTax"
										)}
										{amountControl(
											"vat-exempt-importations",
											"49 VAT-Exempt Importations",
											"vatExemptImportations"
										)}
										{result(
											"vat-current-purchases-total",
											"50A Total Current Purchases",
											computed.currentPurchases
										)}
										{result(
											"vat-current-input-total",
											"50B Total Current Input Tax",
											computed.currentInputTax
										)}
										{result(
											"vat-available-input",
											"51 Total Available Input Tax",
											computed.availableInputTax
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Input Tax Adjustments">
									<Fields>
										{amountControl(
											"vat-capital-deferred-current",
											"52 Deferred Input Tax for Succeeding Period",
											"capitalGoodsDeferredCurrent"
										)}
										{result(
											"vat-exempt-input",
											"53 Input Tax Attributable to VAT Exempt Sales",
											computed.exemptInputTax
										)}
										{amountControl("vat-refund", "54 VAT Refund / TCC Claimed", "vatRefundClaimed")}
										{amountControl(
											"vat-unpaid-payables",
											"55 Input VAT on Unpaid Payables",
											"inputVatUnpaidPayables"
										)}
										<Control
											id="vat-other-deduction-desc"
											label="56 Other Input Tax Deduction Description"
											value={form.otherInputDeductionDescription}
											onChange={value => setField("otherInputDeductionDescription", value)}
										/>
										{amountControl(
											"vat-other-deduction",
											"56 Other Input Tax Deduction",
											"otherInputDeduction"
										)}
										{result(
											"vat-input-deductions",
											"57 Total Deductions from Input Tax",
											computed.inputTaxDeductions
										)}
										{amountControl(
											"vat-settled-unpaid",
											"58 Settled Unpaid Payables Previously Deducted",
											"settledUnpaidInputVat"
										)}
										{result(
											"vat-adjusted-deductions",
											"59 Adjusted Deductions from Input Tax",
											computed.adjustedInputTaxDeductions
										)}
										{result(
											"vat-allowable-input",
											"60 Total Allowable Input Tax",
											computed.allowableInputTax
										)}
										{result(
											"vat-net-final",
											"61 Net VAT Payable / Excess Input Tax",
											computed.netVatPayable
										)}
									</Fields>
								</Section>

								<Section title="Source purchase review">
									<p className="text-muted-foreground text-sm">
										Classify each posted purchase using its invoice and tax evidence. Unreviewed
										purchases do not claim input VAT. Amounts remain linked to the original books.
									</p>
									{(form.purchaseReviewRows ?? []).map((row, index) => (
										<Group key={row.sourceId} title={row.reference}>
											<p className="text-sm">
												Taxable base: {row.taxableBase} | No-input base: {row.noInputBase} |
												Recorded VAT: {row.recordedVat}
											</p>
											<Fields>
												<label className="text-sm">
													Purchase category
													<select
														aria-label={`Purchase category ${row.reference}`}
														className="bg-background mt-1 w-full rounded border p-2"
														value={row.category}
														onChange={event =>
															setField(
																"purchaseReviewRows",
																form.purchaseReviewRows!.map((item, candidate) =>
																	candidate === index
																		? {
																				...item,
																				category: event.target
																					.value as VatPurchaseReview["category"],
																			}
																		: item
																)
															)
														}
													>
														<option value="pending">Select category</option>
														<option value="domestic">Domestic</option>
														<option value="import">Importation</option>
														<option value="nonresident">Nonresident services</option>
														<option value="other">Other</option>
													</select>
												</label>
												<label className="text-sm">
													Input VAT use
													<select
														aria-label={`Input VAT use ${row.reference}`}
														className="bg-background mt-1 w-full rounded border p-2"
														value={row.inputUse}
														onChange={event =>
															setField(
																"purchaseReviewRows",
																form.purchaseReviewRows!.map((item, candidate) =>
																	candidate === index
																		? {
																				...item,
																				inputUse: event.target
																					.value as VatPurchaseReview["inputUse"],
																			}
																		: item
																)
															)
														}
													>
														<option value="pending">Select use</option>
														<option value="taxable">
															Creditable: taxable / zero-rated activity
														</option>
														<option value="exempt">Directly attributable to exempt activity</option>
														<option value="common">Common to taxable and exempt activities</option>
														<option value="noncreditable">No creditable input VAT</option>
													</select>
												</label>
												<Control
													id={`vat-purchase-evidence-${row.sourceId}`}
													label="Supporting invoice / tax evidence"
													value={row.evidence}
													onChange={value =>
														setField(
															"purchaseReviewRows",
															form.purchaseReviewRows!.map((item, candidate) =>
																candidate === index ? { ...item, evidence: value } : item
															)
														)
													}
												/>
											</Fields>
										</Group>
									))}
								</Section>
								<Section title="Return review">
									<label className="flex items-start gap-2 text-sm">
										<input
											type="checkbox"
											checked={form.adjustmentsReviewed === true}
											onChange={event => setField("adjustmentsReviewed", event.target.checked)}
										/>
										I reviewed prior balances, credits, adjustments and supporting records,
										including amounts left at zero.
									</label>
									{form.nilReturn && (
										<label className="flex items-start gap-2 text-sm">
											<input
												type="checkbox"
												checked={form.nilReturnConfirmed === true}
												onChange={event => setField("nilReturnConfirmed", event.target.checked)}
											/>
											I confirmed that this period has no unposted or missing transactions.
										</label>
									)}
									{Object.keys(reviewIssues).length > 0 && (
										<div className="text-sm text-amber-800" role="status">
											<p>Complete before review or download:</p>
											<ul className="list-disc pl-5">
												{[...new Set(Object.values(reviewIssues))].map(issue => (
													<li key={issue}>{issue}</li>
												))}
											</ul>
										</div>
									)}
								</Section>
								<Section title="Part V - Schedule 1 Capital Goods">
									{form.capitalGoodRows.map((row, index) => (
										<Group key={index} title={`Capital Good ${index + 1}`}>
											<Fields>
												{(
													[
														"date",
														"sourceCode",
														"description",
														"purchaseAmount",
														"previousInputTaxBalance",
														"estimatedLife",
														"remainingLife",
														"monthsInUse",
														"allowableInputTax",
														"nextPeriodBalance",
													] as const
												).map(key => (
													<Control
														key={key}
														id={`vat-capital-${index}-${key}`}
														readOnly={key === "nextPeriodBalance" || key === "allowableInputTax"}
														label={fieldLabel(key)}
														type={key === "date" ? "date" : "text"}
														value={row[key] ?? ""}
														onChange={value =>
															setCapitalGood(
																index,
																key,
																[
																	"purchaseAmount",
																	"previousInputTaxBalance",
																	"allowableInputTax",
																	"nextPeriodBalance",
																].includes(key)
																	? normalizeAmount(value)
																	: value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										{result(
											"vat-capital-previous-total",
											"Total Previous Input Tax Balance",
											computed.scheduleOnePreviousBalance
										)}
										{result(
											"vat-capital-next-total",
											"Total Next Period Balance",
											computed.scheduleOneNextBalance
										)}
									</Fields>
								</Section>

								<Section title="Part V - Schedule 2 VAT Exempt Sales">
									<Fields>
										{amountControl(
											"vat-exempt-direct",
											"Input Tax Directly Attributable to VAT Exempt Sales",
											"exemptDirectInputTax"
										)}
										{amountControl(
											"vat-exempt-sales-allocation",
											"VAT Exempt Sales",
											"exemptSalesForAllocation"
										)}
										{amountControl(
											"vat-total-sales-allocation",
											"Total Sales",
											"totalSalesForAllocation"
										)}
										{amountControl(
											"vat-common-input",
											"Input Tax Not Directly Attributable",
											"commonInputTax"
										)}
										{result(
											"vat-ratable-exempt",
											"Ratable Portion of Input Tax",
											computed.ratableExemptInputTax
										)}
										{result(
											"vat-exempt-total",
											"Total Input Tax Attributable",
											computed.exemptInputTax
										)}
									</Fields>
								</Section>

								<Section title="Part V - Schedule 3 Creditable VAT Withheld">
									{form.withholdingRows.map((row, index) => (
										<Group key={index} title={`Withholding Agent ${index + 1}`}>
											<Fields>
												{(
													["periodCovered", "agentName", "incomePayment", "taxWithheld"] as const
												).map(key => (
													<Control
														key={key}
														id={`vat-withholding-${index}-${key}`}
														label={fieldLabel(key)}
														value={row[key]}
														onChange={value =>
															setWithholding(
																index,
																key,
																key === "incomePayment" || key === "taxWithheld"
																	? normalizeAmount(value)
																	: value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										{result(
											"vat-withholding-schedule-total",
											"Total Creditable VAT Withheld",
											computed.creditableVatWithheld
										)}
									</Fields>
								</Section>

								<Section title="Part V - Schedule 4 Advance VAT Payments">
									{form.advanceVatRows.map((row, index) => (
										<Group key={index} title={`Advance VAT Payment ${index + 1}`}>
											<Fields>
												{(
													[
														"periodCovered",
														"millerName",
														"taxpayerName",
														"officialReceiptNumber",
														"amountPaid",
													] as const
												).map(key => (
													<Control
														key={key}
														id={`vat-advance-${index}-${key}`}
														label={fieldLabel(key)}
														value={row[key]}
														onChange={value =>
															setAdvanceVat(
																index,
																key,
																key === "amountPaid" ? normalizeAmount(value) : value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										{result(
											"vat-advance-schedule-total",
											"Total Advance VAT Payment",
											computed.advanceVatPayments
										)}
									</Fields>
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card data-testid="bir-2550q-preview-panel" className="h-fit min-w-0 xl:sticky xl:top-0">
						<CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Filled PDF Preview</CardTitle>
								<CardDescription>
									The two-page return reflects the values shown alongside it.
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
							) : !previewSource ? (
								<div
									role="status"
									className="bg-muted h-[680px] animate-pulse rounded-md border p-6"
								>
									Preparing filled PDF…
								</div>
							) : (
								<iframe
									title="BIR Form 2550Q PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_2550Q_TEMPLATE_URL} download>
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
					{!readOnly && (
						<Button type="button" variant="secondary" onClick={onSave} disabled={isSaving}>
							{isSaving ? "Saving…" : "Save Draft"}
						</Button>
					)}
					<Button
						type="button"
						onClick={onDownload}
						disabled={isGenerating || isSaving || downloadDisabled}
					>
						{isGenerating ? "Generating…" : "Fill & Download PDF"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
