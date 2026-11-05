"use client"

import { useState, type ReactNode } from "react"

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
	calculateBir1702Mx,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	ORDINARY_DEDUCTION_FIELDS,
	REGIMES,
	validateBir1702MxForm,
	type Bir1702MxFormData,
	type McitRow,
	type NolcoRow,
	type ReconciliationMatrixRow,
	type Regime,
	type RegimeAmounts,
} from "./1702-mx-model"
import { BIR_1702_MX_TEMPLATE_URL } from "./1702-mx-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1702MxFormData
	onFormChange: (form: Bir1702MxFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
}

const REGIME_LABELS: Record<Regime, string> = {
	exempt: "A. Exempt",
	special: "B. Special",
	regular: "C. Regular",
}

const TAX_CREDIT_LABELS = [
	"20 Prior Year's Excess Credits other than MCIT",
	"21 Previous Quarter MCIT Payments",
	"22 Previous Quarter Regular Rate Payments",
	"23 Excess MCIT Applied This Taxable Year",
	"24 Previous Quarter Creditable Tax Withheld",
	"25 Fourth Quarter Creditable Tax Withheld",
	"26 Foreign Tax Credits",
	"27 Tax Paid in Previously Filed Return",
	"28 Previous Quarter Special Rate Payments",
	"29 Special Tax Credits",
	"30 Other Tax Credit A",
	"31 Other Tax Credit B",
] as const

function Control({
	id,
	label,
	value,
	onChange,
	type = "text",
	readOnly,
	error,
}: {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	type?: "text" | "email" | "date"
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
				readOnly={readOnly}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? `${id}-error` : undefined}
				onChange={event => onChange?.(event.target.value)}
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
		<label htmlFor={id} className="flex gap-2 text-sm">
			<Checkbox id={id} checked={checked} onCheckedChange={onChange} />
			{label}
		</label>
	)
}

function Fields({ children }: { children: ReactNode }) {
	return (
		<div data-bir-1702-mx-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1702-mx-section={title}
			className="space-y-4 border-t pt-5 first:border-0 first:pt-0"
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

function RegimeMoneyInputs({
	id,
	label,
	values,
	onChange,
	rate = false,
}: {
	id: string
	label: string
	values: RegimeAmounts
	rate?: boolean
	onChange: (regime: Regime, value: string) => void
}) {
	return (
		<Group title={label}>
			<Fields>
				{REGIMES.map(regime => (
					<Control
						key={regime}
						id={`${id}-${regime}`}
						label={REGIME_LABELS[regime]}
						value={values[regime]}
						onChange={value =>
							onChange(regime, rate ? normalizeBirRate(value) : normalizeWholeAmount(value))
						}
					/>
				))}
			</Fields>
		</Group>
	)
}

function RegimeResults({
	id,
	label,
	values,
}: {
	id: string
	label: string
	values: Record<Regime, number>
}) {
	const total = REGIMES.reduce((sum, regime) => sum + values[regime], 0)
	return (
		<Group title={label}>
			<Fields>
				{REGIMES.map(regime => (
					<Control
						key={regime}
						id={`${id}-${regime}`}
						label={REGIME_LABELS[regime]}
						value={formatWhole(values[regime])}
						readOnly
					/>
				))}
				<Control
					id={`${id}-all`}
					label="D. Total All Columns"
					value={formatWhole(total)}
					readOnly
				/>
			</Fields>
		</Group>
	)
}

export function Bir1702MxFormModal(props: Props) {
	const {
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
	} = props
	const [fullscreen, setFullscreen] = useState(false)
	const computed = calculateBir1702Mx(form)

	function setField<Key extends keyof Bir1702MxFormData>(key: Key, value: Bir1702MxFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setRegimeAmount(
		key:
			| "sales"
			| "salesReturns"
			| "costOfSales"
			| "otherTaxableIncome"
			| "incomeTaxRates"
			| "shareOtherGovernmentAgency"
			| "reconciliationNetIncome",
		regime: Regime,
		value: string
	) {
		setField(key, { ...form[key], [regime]: value })
	}

	function updatePayment(index: number, field: string, value: string) {
		setField(
			"paymentRows",
			form.paymentRows.map((row, candidate) =>
				candidate === index ? { ...row, [field]: value } : row
			)
		)
	}

	function updateNolco(
		key: "nolcoRegularRows" | "nolcoSpecialRows",
		index: number,
		field: keyof NolcoRow,
		value: string
	) {
		setField(
			key,
			form[key].map((row, candidate) => (candidate === index ? { ...row, [field]: value } : row))
		)
	}

	function updateMcit(index: number, field: keyof McitRow, value: string) {
		setField(
			"mcitRows",
			form.mcitRows.map((row, candidate) =>
				candidate === index ? { ...row, [field]: value } : row
			)
		)
	}

	function updateReconciliation(
		key: "reconciliationAdditions" | "reconciliationNonTaxable" | "reconciliationSpecialDeductions",
		index: number,
		row: ReconciliationMatrixRow
	) {
		setField(
			key,
			form[key].map((candidate, candidateIndex) => (candidateIndex === index ? row : candidate))
		)
	}

	function editable(id: string, label: string, key: keyof Bir1702MxFormData) {
		const value = form[key]
		if (typeof value !== "string") return null
		return <Control id={id} label={label} value={value} onChange={next => setField(key, next)} />
	}

	function money(id: string, label: string, key: "surcharge" | "interest" | "compromise") {
		return (
			<Control
				id={id}
				label={label}
				value={form[key]}
				onChange={value => setField(key, normalizeWholeAmount(value))}
			/>
		)
	}

	function result(id: string, label: string, value: number) {
		return <Control id={id} label={label} value={formatWhole(value)} readOnly />
	}

	const errors = validateBir1702MxForm(form)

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
						{editing ? "Edit" : "Create"} BIR Form No. 1702-MX - Annual Income Tax Return
					</DialogTitle>
					<DialogDescription>
						All four January 2018 ENCS pages update as a live, flattened PDF overlay.
					</DialogDescription>
				</DialogHeader>

				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]">
					<Card data-testid="bir-1702-mx-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 1702-MX</CardTitle>
							<CardDescription>
								Enter the applicable exempt, special, and regular income schedules.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							<fieldset disabled={isSaving || readOnly} className="space-y-6">
								<Section title="Return Details">
									<BirCorporateTaxBasis
										id="1702-mx"
										mcitApplicable={form.mcitApplicable}
										onMcitChange={value => setField("mcitApplicable", value)}
										specialTaxBase={form.specialTaxBase}
										onSpecialTaxBaseChange={value => setField("specialTaxBase", value)}
									/>
									<Fields>
										<Group title="Period Type">
											<div className="flex flex-wrap gap-4">
												<Choice
													id="mx-calendar"
													label="Calendar"
													checked={form.periodType === "calendar"}
													onChange={() => setField("periodType", "calendar")}
												/>
												<Choice
													id="mx-fiscal"
													label="Fiscal"
													checked={form.periodType === "fiscal"}
													onChange={() => setField("periodType", "fiscal")}
												/>
											</div>
										</Group>
										<Group title="ATC">
											<Choice
												id="mx-atc"
												label="IC055 - Minimum Corporate Income Tax"
												checked
												onChange={() => undefined}
											/>
										</Group>
										<Control
											id="mx-month"
											label="Year Ended Month"
											value={form.yearEndedMonth}
											onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
											error={errors.yearEndedMonth}
										/>
										<Control
											id="mx-year"
											label="Year Ended Year"
											value={form.yearEndedYear}
											onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
											error={errors.yearEndedYear}
										/>
										{(
											[
												["amendedReturn", "Amended Return"],
												["shortPeriodReturn", "Short Period Return"],
											] as const
										).map(([key, label]) => (
											<Group key={key} title={label}>
												<div className="flex gap-4">
													{(["yes", "no"] as const).map(value => (
														<Choice
															key={value}
															id={`mx-${key}-${value}`}
															label={value === "yes" ? "Yes" : "No"}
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
											id="mx-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<Control
											id="mx-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<Control
											id="mx-name"
											label="Registered Name"
											value={form.registeredName}
											onChange={value => setField("registeredName", value)}
										/>
										<Control
											id="mx-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
										/>
										<Control
											id="mx-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
										/>
										<Control
											id="mx-incorporation"
											label="Date of Incorporation / Organization"
											type="date"
											value={form.dateOfIncorporation}
											onChange={value => setField("dateOfIncorporation", value)}
										/>
										{editable("mx-contact", "Contact Number", "contactNumber")}
										<Control
											id="mx-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
										/>
										<Group title="Method of Deduction">
											<div className="flex flex-wrap gap-4">
												<Choice
													id="mx-itemized"
													label="Itemized Deductions"
													checked={form.deductionMethod === "itemized"}
													onChange={() => setField("deductionMethod", "itemized")}
												/>
												<Choice
													id="mx-osd"
													label="Optional Standard Deduction"
													checked={form.deductionMethod === "osd"}
													onChange={() => setField("deductionMethod", "osd")}
												/>
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Part II - Total Tax Payable">
									<Fields>
										{result("mx-total-tax", "14 Total Tax Due", computed.totalTaxDue)}
										{result(
											"mx-total-credits",
											"15 Total Tax Credits / Payments",
											computed.totalTaxCredits
										)}
										{result("mx-net", "16 Net Tax Payable / (Overpayment)", computed.netTaxPayable)}
										{money("mx-surcharge", "17 Surcharge", "surcharge")}
										{money("mx-interest", "18 Interest", "interest")}
										{money("mx-compromise", "19 Compromise", "compromise")}
										{result("mx-penalties", "20 Total Penalties", computed.totalPenalties)}
										{result("mx-payable", "21 Total Amount Payable", computed.totalAmountPayable)}
										<Group title="Overpayment Disposition">
											<div className="flex flex-wrap gap-4">
												{(["refund", "tcc", "carryover"] as const).map(value => (
													<Choice
														key={value}
														id={`mx-${value}`}
														label={
															value === "refund"
																? "Refund"
																: value === "tcc"
																	? "Tax Credit Certificate"
																	: "Carry Over"
														}
														checked={form.overpaymentDisposition === value}
														onChange={() => setField("overpaymentDisposition", value)}
													/>
												))}
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Declaration and Signatories">
									<Fields>
										<Control
											id="mx-attachments"
											label="Number of Attachments"
											value={form.numberOfAttachments}
											onChange={value => setField("numberOfAttachments", digitsOnly(value, 5))}
										/>
										{(["president", "treasurer"] as const).flatMap(party =>
											(["name", "title", "tin"] as const).map(field => (
												<Control
													key={`${party}-${field}`}
													id={`mx-${party}-${field}`}
													label={`${party === "president" ? "President / Principal Officer" : "Treasurer / Assistant Treasurer"} ${field.toUpperCase()}`}
													value={form[party][field]}
													onChange={value =>
														setField(party, {
															...form[party],
															[field]: field === "tin" ? digitsOnly(value, 14) : value,
														})
													}
												/>
											))
										)}
									</Fields>
								</Section>

								<Section title="Part III - Details of Payment">
									{form.paymentRows.map((row, index) => (
										<Group key={index} title={`Payment Row ${index + 1}`}>
											<Fields>
												{(["particulars", "draweeBank", "number", "date", "amount"] as const).map(
													field => (
														<Control
															key={field}
															id={`mx-payment-${index}-${field}`}
															label={
																field === "draweeBank"
																	? "Drawee Bank / Agency"
																	: field[0]!.toUpperCase() + field.slice(1)
															}
															type={field === "date" ? "date" : "text"}
															value={row[field]}
															onChange={value =>
																updatePayment(
																	index,
																	field,
																	field === "amount" ? normalizeWholeAmount(value) : value
																)
															}
														/>
													)
												)}
											</Fields>
										</Group>
									))}
									<Fields>
										{editable(
											"mx-machine",
											"Machine Validation / Revenue Official Receipt",
											"machineValidationDetails"
										)}
										{editable(
											"mx-office",
											"Receiving Office / Date of Receipt",
											"receivingOfficeDetails"
										)}
									</Fields>
								</Section>

								<Section title="Schedule 1 - Basis of Tax Relief">
									<Group title="Instructions">
										<div className="flex flex-wrap gap-4">
											<Choice
												id="mx-single"
												label="A. One activity / project"
												checked={form.activityInstruction === "single"}
												onChange={() => setField("activityInstruction", "single")}
											/>
											<Choice
												id="mx-multiple"
												label="B. Two or more activities / projects"
												checked={form.activityInstruction === "multiple"}
												onChange={() => setField("activityInstruction", "multiple")}
											/>
										</div>
									</Group>
									{REGIMES.map(regime => {
										const basis = form.taxReliefBasis[regime]
										return (
											<Group key={regime} title={REGIME_LABELS[regime]}>
												<Fields>
													{(
														[
															["agency", "Investment Promotion / Government Agency", "text"],
															["legalBasis", "Legal Basis", "text"],
															["registeredActivity", "Registered Activity / Program", "text"],
															["specialTaxRate", "Special Tax Rate (%)", "text"],
															["effectivityFrom", "Effectivity From", "date"],
															["effectivityTo", "Expiration / Effectivity To", "date"],
														] as const
													).map(([field, label, type]) => (
														<Control
															key={field}
															id={`mx-basis-${regime}-${field}`}
															label={label}
															type={type}
															value={basis[field]}
															onChange={value =>
																setField("taxReliefBasis", {
																	...form.taxReliefBasis,
																	[regime]: {
																		...basis,
																		[field]:
																			field === "specialTaxRate" ? normalizeBirRate(value) : value,
																	},
																})
															}
														/>
													))}
												</Fields>
											</Group>
										)
									})}
								</Section>

								<Section title="Schedule 2 - Computation of Income Tax per Tax Regime">
									{(
										[
											["sales", "1 Sales / Receipts / Revenues / Fees"],
											["salesReturns", "2 Sales Returns / Allowances / Discounts"],
											["costOfSales", "4 Cost of Sales / Services"],
											["otherTaxableIncome", "6 Other Taxable Income"],
										] as const
									).map(([key, label]) => (
										<RegimeMoneyInputs
											key={key}
											id={`mx-${key}`}
											label={label}
											values={form[key]}
											onChange={(regime, value) => setRegimeAmount(key, regime, value)}
										/>
									))}
									{(
										[
											[
												"netSales",
												"3 Net Sales / Receipts / Revenues / Fees",
												(regime: Regime) => computed.computations[regime].netSales,
											],
											[
												"grossIncome",
												"5 Gross Income from Operation",
												(regime: Regime) => computed.computations[regime].grossIncomeFromOperation,
											],
											[
												"taxableIncome",
												"7 Total Taxable Income",
												(regime: Regime) => computed.computations[regime].totalTaxableIncome,
											],
											[
												"ordinary",
												"8 Ordinary Allowable Itemized Deductions",
												(regime: Regime) => computed.computations[regime].totalOrdinaryDeductions,
											],
											[
												"special",
												"9 Special Allowable Itemized Deductions",
												(regime: Regime) => computed.computations[regime].totalSpecialDeductions,
											],
											[
												"nolco",
												"10 NOLCO",
												(regime: Regime) => computed.computations[regime].totalNolcoApplied,
											],
											[
												"itemized",
												"11 Total Itemized Deductions",
												(regime: Regime) => computed.computations[regime].totalItemizedDeductions,
											],
											[
												"osd",
												"12 Optional Standard Deduction",
												(regime: Regime) => computed.computations[regime].optionalStandardDeduction,
											],
											[
												"netTaxable",
												"13 Net Taxable Income / (Loss)",
												(regime: Regime) => computed.computations[regime].netTaxableIncome,
											],
										] as const
									).map(([id, label, getter]) => (
										<RegimeResults
											key={id}
											id={`mx-${id}`}
											label={label}
											values={{
												exempt: getter("exempt"),
												special: getter("special"),
												regular: getter("regular"),
											}}
										/>
									))}
									<RegimeMoneyInputs
										id="mx-rates"
										label="14 Applicable Income Tax Rate (%)"
										rate
										values={form.incomeTaxRates}
										onChange={(regime, value) => setRegimeAmount("incomeTaxRates", regime, value)}
									/>
									<RegimeMoneyInputs
										id="mx-government-share"
										label="16 Share of Other Government Agency"
										values={form.shareOtherGovernmentAgency}
										onChange={(regime, value) =>
											setRegimeAmount("shareOtherGovernmentAgency", regime, value)
										}
									/>
									{(
										[
											[
												"incomeTaxDue",
												"15 Income Tax Due other than MCIT",
												(regime: Regime) => computed.computations[regime].incomeTaxDue,
											],
											[
												"netIncomeTax",
												"17 Net Income Tax Due to National Government",
												(regime: Regime) => computed.computations[regime].netIncomeTaxDue,
											],
											[
												"mcit",
												"18 Minimum Corporate Income Tax",
												(regime: Regime) => computed.computations[regime].mcit,
											],
											[
												"totalIncomeTax",
												"19 Total Income Tax Due",
												(regime: Regime) => computed.computations[regime].totalIncomeTaxDue,
											],
										] as const
									).map(([id, label, getter]) => (
										<RegimeResults
											key={id}
											id={`mx-${id}`}
											label={label}
											values={{
												exempt: getter("exempt"),
												special: getter("special"),
												regular: getter("regular"),
											}}
										/>
									))}
								</Section>

								<Section title="Schedule 3 - Tax Credits and Payments">
									{form.taxCredits.map((row, index) => (
										<RegimeMoneyInputs
											key={TAX_CREDIT_LABELS[index]}
											id={`mx-credit-${index}`}
											label={TAX_CREDIT_LABELS[index]!}
											values={
												index === 3
													? { ...row, regular: String(computed.excessMcitAppliedCurrentYear) }
													: row
											}
											onChange={(regime, value) =>
												setField(
													"taxCredits",
													form.taxCredits.map((candidate, candidateIndex) =>
														candidateIndex === index ? { ...candidate, [regime]: value } : candidate
													)
												)
											}
										/>
									))}
									<Fields>
										{editable(
											"mx-credit-a-description",
											"30 Other Tax Credit A Description",
											"otherTaxCreditADescription"
										)}
										{editable(
											"mx-credit-b-description",
											"31 Other Tax Credit B Description",
											"otherTaxCreditBDescription"
										)}
									</Fields>
									<RegimeResults
										id="mx-credit-total"
										label="32 Total Tax Credits / Payments"
										values={{
											exempt: computed.computations.exempt.totalTaxCredits,
											special: computed.computations.special.totalTaxCredits,
											regular: computed.computations.regular.totalTaxCredits,
										}}
									/>
									<RegimeResults
										id="mx-credit-net"
										label="33 Net Tax Payable / (Overpayment)"
										values={{
											exempt: computed.computations.exempt.netTaxPayable,
											special: computed.computations.special.netTaxPayable,
											regular: computed.computations.regular.netTaxPayable,
										}}
									/>
								</Section>

								<Section title="Schedule 4 - Tax Relief Availment">
									{(
										[
											[
												"otherwise-due",
												"1 Regular Income Tax Otherwise Due",
												(regime: Regime) => computed.taxRelief[regime].regularIncomeTaxOtherwiseDue,
											],
											[
												"special-deduction-relief",
												"2 Tax Relief on Special Allowable Deductions",
												(regime: Regime) => computed.taxRelief[regime].specialDeductionRelief,
											],
											[
												"relief-subtotal",
												"3 Subtotal Tax Relief",
												(regime: Regime) => computed.taxRelief[regime].subtotal,
											],
											[
												"relief-tax-due",
												"4 Less Income Tax Due",
												(regime: Regime) => computed.taxRelief[regime].lessIncomeTaxDue,
											],
											[
												"relief-before-credit",
												"5 Tax Relief before Special Tax Credit",
												(regime: Regime) => computed.taxRelief[regime].beforeSpecialTaxCredit,
											],
											[
												"relief-credit",
												"6 Special Tax Credit",
												(regime: Regime) => computed.taxRelief[regime].specialTaxCredit,
											],
											[
												"relief-total",
												"7 Total Tax Relief Availment",
												(regime: Regime) => computed.taxRelief[regime].total,
											],
										] as const
									).map(([id, label, getter]) => (
										<RegimeResults
											key={id}
											id={`mx-${id}`}
											label={label}
											values={{
												exempt: getter("exempt"),
												special: getter("special"),
												regular: getter("regular"),
											}}
										/>
									))}
								</Section>

								<Section title="Schedule 5 - Ordinary Allowable Itemized Deductions">
									{ORDINARY_DEDUCTION_FIELDS.map(([key, label], index) => (
										<RegimeMoneyInputs
											key={key}
											id={`mx-ordinary-${key}`}
											label={`${index + 1} ${label}`}
											values={form.ordinaryDeductions[key]!}
											onChange={(regime, value) =>
												setField("ordinaryDeductions", {
													...form.ordinaryDeductions,
													[key]: {
														...form.ordinaryDeductions[key]!,
														[regime]: value,
													},
												})
											}
										/>
									))}
									<RegimeResults
										id="mx-ordinary-total"
										label="18 Total Ordinary Allowable Itemized Deductions"
										values={{
											exempt: computed.computations.exempt.totalOrdinaryDeductions,
											special: computed.computations.special.totalOrdinaryDeductions,
											regular: computed.computations.regular.totalOrdinaryDeductions,
										}}
									/>
								</Section>

								<Section title="Schedule 6 - Special Allowable Itemized Deductions">
									{form.specialDeductions.map((row, index) => (
										<Group key={index} title={`Special Deduction ${index + 1}`}>
											<Fields>
												<Control
													id={`mx-special-${index}-description`}
													label="Description"
													value={row.description}
													onChange={value =>
														setField(
															"specialDeductions",
															form.specialDeductions.map((candidate, candidateIndex) =>
																candidateIndex === index
																	? { ...candidate, description: value }
																	: candidate
															)
														)
													}
												/>
												<Control
													id={`mx-special-${index}-basis`}
													label="Legal Basis"
													value={row.legalBasis}
													onChange={value =>
														setField(
															"specialDeductions",
															form.specialDeductions.map((candidate, candidateIndex) =>
																candidateIndex === index
																	? { ...candidate, legalBasis: value }
																	: candidate
															)
														)
													}
												/>
											</Fields>
											<RegimeMoneyInputs
												id={`mx-special-${index}-amount`}
												label="Amounts"
												values={row.amounts}
												onChange={(regime, value) =>
													setField(
														"specialDeductions",
														form.specialDeductions.map((candidate, candidateIndex) =>
															candidateIndex === index
																? {
																		...candidate,
																		amounts: { ...candidate.amounts, [regime]: value },
																	}
																: candidate
														)
													)
												}
											/>
										</Group>
									))}
								</Section>

								{(
									[
										[
											"Schedule 7 - Regular Rate NOLCO",
											"nolcoRegularRows",
											computed.regularCurrentNetOperatingLoss,
											computed.computations.regular,
										],
										[
											"Schedule 8 - Special Rate NOLCO",
											"nolcoSpecialRows",
											computed.specialCurrentNetOperatingLoss,
											computed.computations.special,
										],
									] as const
								).map(([title, key, currentLoss, regimeComputation]) => (
									<Section key={key} title={title}>
										<Fields>
											{result(
												`${key}-gross`,
												"1 Gross Income",
												regimeComputation.totalTaxableIncome
											)}
											{result(
												`${key}-ordinary`,
												"2 Ordinary Allowable Itemized Deductions",
												regimeComputation.totalOrdinaryDeductions
											)}
											{result(`${key}-loss`, "3 Net Operating Loss", currentLoss)}
										</Fields>
										{form[key].map((row, index) => (
											<Group
												key={index}
												title={`${key === "nolcoRegularRows" ? "Regular" : "Special"} NOLCO ${index + 1}`}
											>
												<Fields>
													{(
														[
															"yearIncurred",
															"amount",
															"appliedPreviousYears",
															"expired",
															"appliedCurrentYear",
														] as (keyof NolcoRow)[]
													).map(field => (
														<Control
															key={field}
															id={`mx-${key}-${index}-${field}`}
															label={field.replaceAll(/([A-Z])/g, " $1")}
															value={row[field]}
															onChange={value =>
																updateNolco(
																	key,
																	index,
																	field,
																	field === "yearIncurred"
																		? digitsOnly(value, 4)
																		: normalizeWholeAmount(value)
																)
															}
														/>
													))}
												</Fields>
											</Group>
										))}
									</Section>
								))}

								<Section title="Schedule 9 - Minimum Corporate Income Tax">
									{form.mcitRows.map((row, index) => (
										<Group key={index} title={`MCIT Year ${index + 1}`}>
											<Fields>
												{(
													[
														"year",
														"normalIncomeTax",
														"mcit",
														"appliedPreviousYears",
														"expired",
														"appliedCurrentYear",
													] as (keyof McitRow)[]
												).map(field => (
													<Control
														key={field}
														id={`mx-mcit-${index}-${field}`}
														label={field.replaceAll(/([A-Z])/g, " $1")}
														value={row[field]}
														onChange={value =>
															updateMcit(
																index,
																field,
																field === "year"
																	? digitsOnly(value, 4)
																	: normalizeWholeAmount(value)
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
								</Section>

								<Section title="Schedule 10 - Reconciliation of Net Income">
									<RegimeMoneyInputs
										id="mx-reconciliation-net"
										label="1 Net Income / (Loss) per Books"
										values={form.reconciliationNetIncome}
										onChange={(regime, value) =>
											setRegimeAmount("reconciliationNetIncome", regime, value)
										}
									/>
									{(
										[
											["reconciliationAdditions", "Additions"],
											["reconciliationNonTaxable", "Non-taxable Income"],
											["reconciliationSpecialDeductions", "Special Deductions"],
										] as const
									).map(([key, title]) => (
										<Group key={key} title={title}>
											{form[key].map((row, index) => (
												<div key={index} className="space-y-3">
													<Control
														id={`mx-${key}-${index}-description`}
														label={`Row ${index + 1} Description`}
														value={row.description}
														onChange={value =>
															updateReconciliation(key, index, {
																...row,
																description: value,
															})
														}
													/>
													<RegimeMoneyInputs
														id={`mx-${key}-${index}-amount`}
														label={`Row ${index + 1} Amounts`}
														values={row.amounts}
														onChange={(regime, value) =>
															updateReconciliation(key, index, {
																...row,
																amounts: { ...row.amounts, [regime]: value },
															})
														}
													/>
												</div>
											))}
										</Group>
									))}
									<RegimeResults
										id="mx-reconciliation-total"
										label="10 Net Taxable Income / (Loss)"
										values={{
											exempt: computed.reconciliation.exempt.taxableIncome,
											special: computed.reconciliation.special.taxableIncome,
											regular: computed.reconciliation.regular.taxableIncome,
										}}
									/>
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card
						data-testid="bir-1702-mx-preview-panel"
						className="h-fit min-w-0 xl:sticky xl:top-0"
					>
						<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Fixed PDF Preview</CardTitle>
								<CardDescription>
									The supplied four-page template updates live without adding form widgets.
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
									title="BIR Form 1702-MX PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_1702_MX_TEMPLATE_URL} download>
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
