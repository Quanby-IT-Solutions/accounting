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
	calculateBir1702Rt,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	ORDINARY_DEDUCTION_FIELDS,
	validateBir1702RtForm,
	type Bir1702RtFormData,
	type McitRow,
	type NolcoRow,
} from "./1702-rt-model"
import { BIR_1702_RT_TEMPLATE_URL } from "./1702-rt-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1702RtFormData
	onFormChange: (form: Bir1702RtFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
}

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
		<div data-bir-1702-rt-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1702-rt-section={title}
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

export function Bir1702RtFormModal(props: Props) {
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
	const computed = calculateBir1702Rt(form)
	const errors = validateBir1702RtForm(form)

	function setField<Key extends keyof Bir1702RtFormData>(key: Key, value: Bir1702RtFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function editable(id: string, label: string, key: keyof Bir1702RtFormData) {
		const value = form[key]
		if (typeof value !== "string") return null
		return (
			<Control
				key={id}
				id={id}
				label={label}
				value={value}
				onChange={next => setField(key, next)}
			/>
		)
	}

	function money(id: string, label: string, key: keyof Bir1702RtFormData) {
		const value = form[key]
		if (typeof value !== "string") return null
		return (
			<Control
				key={id}
				id={id}
				label={label}
				value={value}
				onChange={next =>
					setField(
						key,
						key === "applicableIncomeTaxRate" ? normalizeBirRate(next) : normalizeWholeAmount(next)
					)
				}
			/>
		)
	}

	function result(id: string, label: string, value: number) {
		return <Control key={id} id={id} label={label} value={formatWhole(value)} readOnly />
	}

	function updateArray<
		Key extends
			| "paymentRows"
			| "specialDeductions"
			| "nolcoRows"
			| "mcitRows"
			| "reconciliationAdditions"
			| "reconciliationNonTaxable"
			| "reconciliationSpecialDeductions",
	>(key: Key, index: number, field: string, value: string) {
		setField(
			key,
			form[key].map((row, candidate) =>
				candidate === index ? { ...row, [field]: value } : row
			) as Bir1702RtFormData[Key]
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
						{editing ? "Edit" : "Create"} BIR Form No. 1702-RT - Annual Income Tax Return
					</DialogTitle>
					<DialogDescription>
						All four pages follow the January 2018 ENCS form and update the PDF overlay live.
					</DialogDescription>
				</DialogHeader>
				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]">
					<Card data-testid="bir-1702-rt-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 1702-RT</CardTitle>
							<CardDescription>
								Enter the return details and schedules to update the PDF preview.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							<fieldset disabled={isSaving || readOnly} className="space-y-6">
								<Section title="Return Details">
									<Fields>
										<Group title="Period Type">
											<div className="flex gap-4">
												<Choice
													id="rt-calendar"
													label="Calendar"
													checked={form.periodType === "calendar"}
													onChange={() => setField("periodType", "calendar")}
												/>
												<Choice
													id="rt-fiscal"
													label="Fiscal"
													checked={form.periodType === "fiscal"}
													onChange={() => setField("periodType", "fiscal")}
												/>
											</div>
										</Group>
										<Group title="ATC">
											<Choice
												id="rt-atc"
												label="IC055 - Minimum Corporate Income Tax"
												checked
												onChange={() => undefined}
											/>
										</Group>
										<Control
											id="rt-month"
											label="Year Ended Month"
											value={form.yearEndedMonth}
											onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
											error={errors.yearEndedMonth}
										/>
										<Control
											id="rt-year"
											label="Year Ended Year"
											value={form.yearEndedYear}
											onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
											error={errors.yearEndedYear}
										/>
										<Group title="Amended Return">
											<div className="flex gap-4">
												<Choice
													id="rt-amended-yes"
													label="Yes"
													checked={form.amendedReturn === "yes"}
													onChange={() => setField("amendedReturn", "yes")}
												/>
												<Choice
													id="rt-amended-no"
													label="No"
													checked={form.amendedReturn === "no"}
													onChange={() => setField("amendedReturn", "no")}
												/>
											</div>
										</Group>
										<Group title="Short Period Return">
											<div className="flex gap-4">
												<Choice
													id="rt-short-yes"
													label="Yes"
													checked={form.shortPeriodReturn === "yes"}
													onChange={() => setField("shortPeriodReturn", "yes")}
												/>
												<Choice
													id="rt-short-no"
													label="No"
													checked={form.shortPeriodReturn === "no"}
													onChange={() => setField("shortPeriodReturn", "no")}
												/>
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Part I - Background Information">
									<Fields>
										<Control
											id="rt-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<Control
											id="rt-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<Control
											id="rt-name"
											label="Registered Name"
											value={form.registeredName}
											onChange={value => setField("registeredName", value)}
											error={errors.registeredName}
										/>
										<Control
											id="rt-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
										/>
										<Control
											id="rt-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
										/>
										<Control
											id="rt-incorporation"
											label="Date of Incorporation / Organization"
											type="date"
											value={form.dateOfIncorporation}
											onChange={value => setField("dateOfIncorporation", value)}
										/>
										{editable("rt-contact", "Contact Number", "contactNumber")}
										<Control
											id="rt-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
										/>
										<Group title="Method of Deduction">
											<div className="flex flex-wrap gap-4">
												<Choice
													id="rt-itemized"
													label="Itemized Deductions"
													checked={form.deductionMethod === "itemized"}
													onChange={() => setField("deductionMethod", "itemized")}
												/>
												<Choice
													id="rt-osd"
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
										{result("rt-tax-due", "14 Tax Due", computed.taxDue)}
										{result(
											"rt-credits",
											"15 Total Tax Credits / Payments",
											computed.totalTaxCredits
										)}
										{result(
											"rt-net-tax",
											"16 Net Tax Payable / (Overpayment)",
											computed.netTaxPayable
										)}
										{money("rt-surcharge", "17 Surcharge", "surcharge")}
										{money("rt-interest", "18 Interest", "interest")}
										{money("rt-compromise", "19 Compromise", "compromise")}
										{result("rt-penalties", "20 Total Penalties", computed.totalPenalties)}
										{result(
											"rt-total",
											"21 Total Amount Payable / (Overpayment)",
											computed.totalAmountPayable
										)}
										<Group title="Overpayment Disposition">
											<div className="flex flex-wrap gap-4">
												{(["refund", "tcc", "carryover"] as const).map(value => (
													<Choice
														key={value}
														id={`rt-${value}`}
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
											id="rt-attachments"
											label="Number of Attachments"
											value={form.numberOfAttachments}
											onChange={value => setField("numberOfAttachments", digitsOnly(value, 5))}
										/>
										{(["president", "treasurer"] as const).flatMap(party =>
											(["name", "title", "tin"] as const).map(field => (
												<Control
													key={`${party}-${field}`}
													id={`rt-${party}-${field}`}
													label={`${party === "president" ? "President / Principal Officer" : "Treasurer / Assistant Treasurer"} ${field.toUpperCase()}`}
													value={form[party][field]}
													onChange={value =>
														setField(party, {
															...form[party],
															[field]: field === "tin" ? digitsOnly(value, 14) : value,
														})
													}
													error={field === "name" ? errors[`${party}Name`] : undefined}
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
															id={`rt-payment-${index}-${field}`}
															label={
																field === "draweeBank"
																	? "Drawee Bank / Agency"
																	: field[0]!.toUpperCase() + field.slice(1)
															}
															type={field === "date" ? "date" : "text"}
															value={row[field]}
															onChange={value =>
																updateArray(
																	"paymentRows",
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
											"rt-machine",
											"Machine Validation / Revenue Official Receipt",
											"machineValidationDetails"
										)}
										{editable(
											"rt-office",
											"Receiving Office / Date of Receipt",
											"receivingOfficeDetails"
										)}
									</Fields>
								</Section>

								<Section title="Part IV - Computation of Tax">
									<BirCorporateTaxBasis
										id="1702-rt"
										mcitApplicable={form.mcitApplicable}
										onMcitChange={value => setField("mcitApplicable", value)}
									/>
									<Fields>
										{money("rt-sales", "27 Sales / Receipts / Revenues / Fees", "sales")}
										{money(
											"rt-returns",
											"28 Sales Returns / Allowances / Discounts",
											"salesReturns"
										)}
										{result(
											"rt-net-sales",
											"29 Net Sales / Receipts / Revenues / Fees",
											computed.netSales
										)}
										{money("rt-cost", "30 Cost of Sales / Services", "costOfSales")}
										{result(
											"rt-gross",
											"31 Gross Income from Operation",
											computed.grossIncomeFromOperation
										)}
										{money("rt-other-income", "32 Other Taxable Income", "otherTaxableIncome")}
										{result(
											"rt-total-income",
											"33 Total Taxable Income",
											computed.totalTaxableIncome
										)}
										{result(
											"rt-ordinary",
											"34 Ordinary Allowable Itemized Deductions",
											computed.totalOrdinaryDeductions
										)}
										{result(
											"rt-special",
											"35 Special Allowable Itemized Deductions",
											computed.totalSpecialDeductions
										)}
										{result("rt-nolco", "36 NOLCO", computed.totalNolcoApplied)}
										{result(
											"rt-deductions",
											"37 Total Deductions",
											computed.totalItemizedDeductions
										)}
										{result(
											"rt-osd-computed",
											"38 Optional Standard Deduction",
											computed.optionalStandardDeduction
										)}
										{result(
											"rt-taxable",
											"39 Net Taxable Income / (Loss)",
											computed.netTaxableIncome
										)}
										{money(
											"rt-rate",
											"40 Applicable Income Tax Rate (%)",
											"applicableIncomeTaxRate"
										)}
										{result(
											"rt-normal-tax",
											"41 Income Tax Due Other than MCIT",
											computed.normalIncomeTax
										)}
										{result("rt-mcit-due", "42 MCIT Due", computed.mcitDue)}
										{result("rt-computed-tax", "43 Tax Due", computed.taxDue)}
									</Fields>
									<Group title="Tax Credits / Payments">
										<Fields>
											{(
												[
													[
														"priorYearExcessCredits",
														"44 Prior Year's Excess Credits other than MCIT",
													],
													["previousQuarterMcitPayments", "45 Previous Quarter MCIT Payments"],
													[
														"previousQuarterRegularPayments",
														"46 Previous Quarter Regular Tax Payments",
													],
													[
														"previousQuarterWithheld",
														"48 Previous Quarter Creditable Tax Withheld",
													],
													["fourthQuarterWithheld", "49 Fourth Quarter Creditable Tax Withheld"],
													["foreignTaxCredits", "50 Foreign Tax Credits"],
													["previouslyFiledPayment", "51 Previously Filed Return Payment"],
													["specialTaxCredits", "52 Special Tax Credits"],
												] as const
											).map(([key, label]) => money(`rt-${key}`, label, key))}
											{result(
												"rt-excess-mcit",
												"47 Excess MCIT Applied This Year",
												computed.excessMcitAppliedCurrentYear
											)}
											{editable(
												"rt-credit-a-desc",
												"53 Other Tax Credit A Description",
												"otherTaxCreditADescription"
											)}
											{money(
												"rt-credit-a",
												"53 Other Tax Credit A Amount",
												"otherTaxCreditAAmount"
											)}
											{editable(
												"rt-credit-b-desc",
												"54 Other Tax Credit B Description",
												"otherTaxCreditBDescription"
											)}
											{money(
												"rt-credit-b",
												"54 Other Tax Credit B Amount",
												"otherTaxCreditBAmount"
											)}
											{result(
												"rt-total-credits",
												"55 Total Tax Credits / Payments",
												computed.totalTaxCredits
											)}
											{result(
												"rt-net-payable",
												"56 Net Tax Payable / (Overpayment)",
												computed.netTaxPayable
											)}
										</Fields>
									</Group>
								</Section>

								<Section title="Part V - Tax Relief Availment">
									<Fields>
										{result(
											"rt-special-relief",
											"57 Special Allowable Deduction Tax Relief",
											computed.specialDeductionTaxRelief
										)}
										{money("rt-special-credit", "58 Special Tax Credits", "specialTaxCredits")}
										{result(
											"rt-total-relief",
											"59 Total Tax Relief Availment",
											computed.totalTaxRelief
										)}
									</Fields>
								</Section>

								<Section title="Part VI - Schedule I - Ordinary Allowable Itemized Deductions">
									<Fields>
										{ORDINARY_DEDUCTION_FIELDS.map(([key, label], index) => (
											<Control
												key={key}
												id={`rt-ordinary-${key}`}
												label={`${index + 1} ${label}`}
												value={form.ordinaryDeductions[key]}
												onChange={value =>
													setField("ordinaryDeductions", {
														...form.ordinaryDeductions,
														[key]: normalizeWholeAmount(value),
													})
												}
											/>
										))}
										{result(
											"rt-ordinary-total",
											"18 Total Ordinary Allowable Itemized Deductions",
											computed.totalOrdinaryDeductions
										)}
									</Fields>
								</Section>

								<Section title="Part VI - Schedule II - Special Allowable Itemized Deductions">
									{form.specialDeductions.map((row, index) => (
										<Group key={index} title={`Special Deduction ${index + 1}`}>
											<Fields>
												{(["description", "legalBasis", "amount"] as const).map(field => (
													<Control
														key={field}
														id={`rt-special-${index}-${field}`}
														label={
															field === "legalBasis"
																? "Legal Basis"
																: field[0]!.toUpperCase() + field.slice(1)
														}
														value={row[field]}
														onChange={value =>
															updateArray(
																"specialDeductions",
																index,
																field,
																field === "amount" ? normalizeWholeAmount(value) : value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
								</Section>

								<Section title="Part VI - Schedule III - Net Operating Loss Carry Over">
									<Fields>
										{result("rt-nolco-gross", "1 Gross Income", computed.totalTaxableIncome)}
										{result(
											"rt-nolco-ordinary",
											"2 Ordinary Allowable Deductions",
											computed.totalOrdinaryDeductions
										)}
										{result(
											"rt-current-loss",
											"3 Net Operating Loss",
											computed.currentNetOperatingLoss
										)}
									</Fields>
									{form.nolcoRows.map((row, index) => (
										<Group key={index} title={`NOLCO Year ${index + 1}`}>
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
														id={`rt-nolco-${index}-${field}`}
														label={field.replaceAll(/([A-Z])/g, " $1")}
														value={row[field]}
														onChange={value =>
															updateArray(
																"nolcoRows",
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

								<Section title="Part VI - Schedule IV - Minimum Corporate Income Tax">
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
														id={`rt-mcit-${index}-${field}`}
														label={field.replaceAll(/([A-Z])/g, " $1")}
														value={row[field]}
														onChange={value =>
															updateArray(
																"mcitRows",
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

								<Section title="Part VI - Schedule V - Reconciliation of Net Income">
									<Fields>
										{money(
											"rt-recon-net",
											"1 Net Income / (Loss) per Books",
											"reconciliationNetIncome"
										)}
										{result(
											"rt-recon-additions",
											"4 Total after Additions",
											computed.reconciliationTotalAdditions
										)}
										{result(
											"rt-recon-deductions",
											"9 Total Deductions",
											computed.reconciliationTotalDeductions
										)}
										{result(
											"rt-recon-taxable",
											"10 Net Taxable Income / (Loss)",
											computed.reconciliationTaxableIncome
										)}
									</Fields>
									{(
										[
											["reconciliationAdditions", "Additions"],
											["reconciliationNonTaxable", "Non-taxable Income"],
											["reconciliationSpecialDeductions", "Special Deductions"],
										] as const
									).map(([key, title]) => (
										<Group key={key} title={title}>
											{form[key].map((row, index) => (
												<Fields key={index}>
													<Control
														id={`rt-${key}-${index}-description`}
														label={`Row ${index + 1} Description`}
														value={row.description}
														onChange={value => updateArray(key, index, "description", value)}
													/>
													<Control
														id={`rt-${key}-${index}-amount`}
														label={`Row ${index + 1} Amount`}
														value={row.amount}
														onChange={value =>
															updateArray(key, index, "amount", normalizeWholeAmount(value))
														}
													/>
												</Fields>
											))}
										</Group>
									))}
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card
						data-testid="bir-1702-rt-preview-panel"
						className="h-fit min-w-0 xl:sticky xl:top-0"
					>
						<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Fixed PDF Preview</CardTitle>
								<CardDescription>The four-page flattened template updates live.</CardDescription>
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
									title="BIR Form 1702-RT PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>
				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_1702_RT_TEMPLATE_URL} download>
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
