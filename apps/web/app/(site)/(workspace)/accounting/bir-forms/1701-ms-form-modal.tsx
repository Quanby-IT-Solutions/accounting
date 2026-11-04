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
	calculateAggregatePayable,
	calculateParty,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	validateBir1701MsForm,
	type Bir1701MsFormData,
	type BusinessInput,
	type CompensationInput,
	type CreditsInput,
	type EightPercentInput,
	type Party,
	type PartyInformation,
	type PayableInput,
	type PaymentRow,
} from "./1701-ms-model"
import { BIR_1701_MS_TEMPLATE_URL } from "./1701-ms-pdf"

const PAYMENT_LABELS = ["Cash / Bank Debit Advice", "Check", "Tax Debit Memo", "Others"] as const

type Props = {
	open: boolean
	editing: boolean
	form: Bir1701MsFormData
	onFormChange: (form: Bir1701MsFormData) => void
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
		<div data-bir-1701-ms-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1701-ms-section={title}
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

export function Bir1701MsFormModal({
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
	const errors = validateBir1701MsForm(form)
	const taxpayer = calculateParty(form, "taxpayer")
	const spouse = calculateParty(form, "spouse")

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

	function setField<Key extends keyof Bir1701MsFormData>(key: Key, value: Bir1701MsFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setPartyInfo(party: Party, key: keyof PartyInformation, value: string) {
		setField(party, { ...form[party], [key]: value })
	}

	function setCompensation(party: Party, key: keyof CompensationInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerCompensation" : "spouseCompensation"
		setField(field, { ...form[field], [key]: value })
	}

	function setBusiness(party: Party, key: keyof BusinessInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerBusiness" : "spouseBusiness"
		setField(field, { ...form[field], [key]: value })
	}

	function setEightPercent(party: Party, key: keyof EightPercentInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerEightPercent" : "spouseEightPercent"
		setField(field, { ...form[field], [key]: value })
	}

	function setCredits(party: Party, key: keyof CreditsInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerCredits" : "spouseCredits"
		setField(field, { ...form[field], [key]: value })
	}

	function setPayable(party: Party, key: keyof PayableInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerPayable" : "spousePayable"
		setField(field, { ...form[field], [key]: value })
	}

	function setPayment(index: number, key: keyof PaymentRow, value: string) {
		setField(
			"paymentRows",
			form.paymentRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function amount(id: string, label: string, value: string, onChange: (value: string) => void) {
		return (
			<TextControl
				id={id}
				label={label}
				value={value}
				onChange={next => onChange(normalizeWholeAmount(next))}
			/>
		)
	}

	function computed(id: string, label: string, value: number) {
		return <TextControl id={id} label={label} value={formatWhole(value)} readOnly />
	}

	function partyInformationFields(party: Party) {
		const info = form[party]
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const key = party
		return (
			<Group title={name}>
				<Fields>
					<TextControl
						id={`${key}-tin`}
						label={
							party === "taxpayer"
								? "Taxpayer Identification Number"
								: "Spouse Taxpayer Identification Number"
						}
						value={info.tin}
						onChange={value => setPartyInfo(party, "tin", digitsOnly(value, 14))}
						error={party === "taxpayer" ? errors.taxpayerTin : undefined}
					/>
					<TextControl
						id={`${key}-rdo`}
						label={`${name} RDO Code`}
						value={info.rdoCode}
						onChange={value => setPartyInfo(party, "rdoCode", digitsOnly(value, 3))}
					/>
					<TextControl
						id={`${key}-name`}
						label={`${name}'s Name`}
						value={info.name}
						onChange={value => setPartyInfo(party, "name", value)}
						error={party === "taxpayer" ? errors.taxpayerName : undefined}
					/>
					<TextControl
						id={`${key}-email`}
						label={`${name} Email Address`}
						type="email"
						value={info.emailAddress}
						onChange={value => setPartyInfo(party, "emailAddress", value)}
					/>
					<TextControl
						id={`${key}-contact`}
						label={`${name} Contact Number`}
						value={info.contactNumber}
						onChange={value => setPartyInfo(party, "contactNumber", value)}
					/>
					<ChoiceGroup legend={`${name} Source of Income`}>
						{(
							[
								["business", "Business"],
								["profession", "Profession"],
								["mixed", "Mixed Income"],
								["compensation", "Compensation"],
							] as const
						).map(([value, label]) => (
							<Choice
								key={value}
								id={`${key}-source-${value}`}
								label={`${name} Source - ${label}`}
								checked={info.sourceOfIncome === value}
								onChange={() => setPartyInfo(party, "sourceOfIncome", value)}
							/>
						))}
					</ChoiceGroup>
					<ChoiceGroup legend={`${name} Income Tax Rate`}>
						{(
							[
								["graduated", "Graduated"],
								["eight-percent", "8%"],
								["exempt", "Exempt"],
								["special", "Special / Preferential"],
							] as const
						).map(([value, label]) => (
							<Choice
								key={value}
								id={`${key}-rate-${value}`}
								label={`${name} Rate - ${label}`}
								checked={info.taxRate === value}
								onChange={() => setPartyInfo(party, "taxRate", value)}
							/>
						))}
					</ChoiceGroup>
					<TextControl
						id={`${key}-legal-basis`}
						label={`${name} - Legal Basis of Tax Relief / Exemption`}
						value={info.legalBasis}
						onChange={value => setPartyInfo(party, "legalBasis", value)}
					/>
					<TextControl
						id={`${key}-agency`}
						label={`${name} - Investment Promotion / Government Agency`}
						value={info.agency}
						onChange={value => setPartyInfo(party, "agency", value)}
					/>
					<TextControl
						id={`${key}-activity`}
						label={`${name} - Registered Activity / Program`}
						value={info.registeredActivity}
						onChange={value => setPartyInfo(party, "registeredActivity", value)}
					/>
					<TextControl
						id={`${key}-effectivity-from`}
						label={`${name} - Effectivity Date From`}
						type="date"
						value={info.effectivityFrom}
						onChange={value => setPartyInfo(party, "effectivityFrom", value)}
					/>
					<TextControl
						id={`${key}-effectivity-to`}
						label={`${name} - Effectivity Date To`}
						type="date"
						value={info.effectivityTo}
						onChange={value => setPartyInfo(party, "effectivityTo", value)}
					/>
					<ChoiceGroup legend={`${name} Method of Deduction`}>
						<Choice
							id={`${key}-deduction-itemized`}
							label={`${name} Deduction - Itemized`}
							checked={info.deductionMethod === "itemized"}
							onChange={() => setPartyInfo(party, "deductionMethod", "itemized")}
						/>
						<Choice
							id={`${key}-deduction-osd`}
							label={`${name} Deduction - OSD`}
							checked={info.deductionMethod === "osd"}
							onChange={() => setPartyInfo(party, "deductionMethod", "osd")}
						/>
					</ChoiceGroup>
					<TextControl
						id={`${key}-atc`}
						label={`${name} ATC`}
						value={info.atc}
						onChange={value => setPartyInfo(party, "atc", value)}
					/>
					<TextControl
						id={`${key}-atc-description`}
						label={`${name} ATC Description`}
						value={info.atcDescription}
						onChange={value => setPartyInfo(party, "atcDescription", value)}
					/>
				</Fields>
			</Group>
		)
	}

	function compensationFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerCompensation : form.spouseCompensation
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${party}-comp-gross`,
						`${name} - Gross Compensation Income`,
						input.grossIncome,
						value => setCompensation(party, "grossIncome", value)
					)}
					{amount(
						`${party}-comp-nontaxable`,
						`${name} - Non-Taxable / Exempt Compensation`,
						input.nonTaxableIncome,
						value => setCompensation(party, "nonTaxableIncome", value)
					)}
					{computed(
						`${party}-comp-taxable`,
						`${name} - Taxable Compensation Income`,
						result.taxableCompensation
					)}
					{computed(
						`${party}-comp-tax-due`,
						`${name} - Tax Due on Compensation Income`,
						result.compensationTaxDue
					)}
				</Fields>
			</Group>
		)
	}

	function businessFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerBusiness : form.spouseBusiness
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${party}-business-sales`,
						`${name} - Sales / Revenues / Fees`,
						input.sales,
						value => setBusiness(party, "sales", value)
					)}
					{amount(
						`${party}-business-returns`,
						`${name} - Sales Returns, Allowances and Discounts`,
						input.returns,
						value => setBusiness(party, "returns", value)
					)}
					{computed(
						`${party}-business-net-sales`,
						`${name} - Net Sales / Revenues / Fees`,
						result.netSales
					)}
					{amount(
						`${party}-business-cost`,
						`${name} - Cost of Sales / Services`,
						input.costOfSales,
						value => setBusiness(party, "costOfSales", value)
					)}
					{computed(
						`${party}-business-gross`,
						`${name} - Gross Income / Loss from Operation`,
						result.grossIncome
					)}
					{amount(
						`${party}-business-ordinary`,
						`${name} - Ordinary Allowable Itemized Deductions`,
						input.ordinaryDeductions,
						value => setBusiness(party, "ordinaryDeductions", value)
					)}
					{amount(
						`${party}-business-special`,
						`${name} - Special Allowable Itemized Deductions`,
						input.specialDeductions,
						value => setBusiness(party, "specialDeductions", value)
					)}
					{amount(
						`${party}-business-nolco`,
						`${name} - Net Operating Loss Carry Over`,
						input.nolco,
						value => setBusiness(party, "nolco", value)
					)}
					{computed(
						`${party}-business-total-itemized`,
						`${name} - Total Allowable Itemized Deductions`,
						result.totalItemizedDeductions
					)}
					{computed(`${party}-business-osd`, `${name} - Optional Standard Deduction`, result.osd)}
					{computed(
						`${party}-business-net-income`,
						`${name} - Net Income / Loss`,
						result.netIncome
					)}
					{amount(
						`${party}-business-other`,
						`${name} - Other Non-Operating Income`,
						input.otherIncome,
						value => setBusiness(party, "otherIncome", value)
					)}
					{computed(
						`${party}-business-taxable`,
						`${name} - Taxable Business Income`,
						result.taxableBusinessIncome
					)}
					{computed(
						`${party}-business-total-taxable`,
						`${name} - Total Taxable Income - Compensation & Business`,
						result.totalTaxableIncome
					)}
					{amount(
						`${party}-business-special-rate`,
						`${name} - Special / Preferential Tax Rate (%)`,
						input.specialRate,
						value => setBusiness(party, "specialRate", value)
					)}
					{computed(
						`${party}-business-special-due`,
						`${name} - Business Income Tax Due at Special / Preferential Rate`,
						result.specialTaxDue
					)}
					{computed(
						`${party}-business-regular-due`,
						`${name} - Income Tax Due at Graduated Rates`,
						result.regularTaxDue
					)}
				</Fields>
			</Group>
		)
	}

	function eightPercentFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerEightPercent : form.spouseEightPercent
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${party}-eight-sales`,
						`${name} - Sales / Revenues / Fees at 8% Rate`,
						input.sales,
						value => setEightPercent(party, "sales", value)
					)}
					{amount(
						`${party}-eight-other`,
						`${name} - Other Non-Operating Income at 8% Rate`,
						input.otherIncome,
						value => setEightPercent(party, "otherIncome", value)
					)}
					{computed(
						`${party}-eight-total`,
						`${name} - Total Income at 8% Rate`,
						result.eightPercentTotalIncome
					)}
					{computed(
						`${party}-eight-reduction`,
						`${name} - Allowable Reduction at 8% Rate`,
						result.eightPercentReduction
					)}
					{computed(
						`${party}-eight-taxable`,
						`${name} - Taxable Income at 8% Rate`,
						result.eightPercentTaxableIncome
					)}
					{computed(
						`${party}-eight-due`,
						`${name} - Tax Due on Business Income at 8% Rate`,
						result.eightPercentTaxDue
					)}
					{computed(
						`${party}-eight-total-due`,
						`${name} - Total Tax Due - Compensation & Business at 8% Rate`,
						result.compensationTaxDue + result.eightPercentTaxDue
					)}
				</Fields>
			</Group>
		)
	}

	function creditFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerCredits : form.spouseCredits
		const result = party === "taxpayer" ? taxpayer : spouse
		const configs: [keyof CreditsInput, string][] = [
			["priorYearExcess", "Prior Year's Excess Credits"],
			["firstThreeQuarterPayments", "Tax Payments for First Three Quarters"],
			["firstThreeQuarterWithheld", "Creditable Tax Withheld for First Three Quarters"],
			["fourthQuarterWithheld", "Fourth Quarter Creditable Tax Withheld"],
			["form2316Withheld", "Creditable Tax Withheld per BIR Form No. 2316"],
			["previouslyFiled", "Tax Paid in Previously Filed Return"],
			["foreignTaxCredits", "Foreign Tax Credits"],
			["specialTaxCredits", "Special Tax Credits"],
			["otherAmount", "Other Tax Credits / Payments"],
		]
		return (
			<Group title={name}>
				<Fields>
					{configs.map(([key, label]) => (
						<div key={key} className="contents">
							{amount(`${party}-credits-${key}`, `${name} - ${label}`, input[key], value =>
								setCredits(party, key, value)
							)}
						</div>
					))}
					<TextControl
						id={`${party}-foreign-tax-number`}
						label={`${name} - Foreign Tax Number`}
						value={input.foreignTaxNumber}
						onChange={value => setCredits(party, "foreignTaxNumber", value)}
					/>
					<TextControl
						id={`${party}-other-credit-description`}
						label={`${name} - Other Tax Credits / Payments Description`}
						value={input.otherDescription}
						onChange={value => setCredits(party, "otherDescription", value)}
					/>
					{computed(
						`${party}-credits-total`,
						`${name} - Total Tax Credits / Payments`,
						result.totalCredits
					)}
				</Fields>
			</Group>
		)
	}

	function payableFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerPayable : form.spousePayable
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{computed(
						`${party}-special-due`,
						`${name} - Special / Preferential Income Tax Due`,
						result.specialAndCompensationTaxDue
					)}
					{amount(
						`${party}-agency-share`,
						`${name} - Share of Other Government Agency`,
						input.otherAgencyShare,
						value => setPayable(party, "otherAgencyShare", value)
					)}
					{computed(
						`${party}-regular-due`,
						`${name} - Regular Income Tax Due`,
						result.selectedRegularTaxDue
					)}
					{computed(`${party}-total-tax-due`, `${name} - Total Income Tax Due`, result.totalTaxDue)}
					{computed(
						`${party}-total-credits`,
						`${name} - Tax Credits / Payments Applied in Part II`,
						result.totalCredits
					)}
					{computed(
						`${party}-tax-payable`,
						`${name} - Tax Payable / Overpayment`,
						result.taxPayable
					)}
					{amount(
						`${party}-second-installment`,
						`${name} - Second Installment`,
						input.secondInstallment,
						value => setPayable(party, "secondInstallment", value)
					)}
					{computed(
						`${party}-after-installment`,
						`${name} - Amount of Tax Payable / Overpayment`,
						result.amountAfterInstallment
					)}
					{amount(`${party}-surcharge`, `${name} - Surcharge`, input.surcharge, value =>
						setPayable(party, "surcharge", value)
					)}
					{amount(`${party}-interest`, `${name} - Interest`, input.interest, value =>
						setPayable(party, "interest", value)
					)}
					{amount(`${party}-compromise`, `${name} - Compromise`, input.compromise, value =>
						setPayable(party, "compromise", value)
					)}
					{computed(`${party}-penalties`, `${name} - Total Penalties`, result.totalPenalties)}
					{computed(
						`${party}-total-payable`,
						`${name} - Total Amount Payable / Overpayment`,
						result.totalAmountPayable
					)}
				</Fields>
			</Group>
		)
	}

	const fieldContent = (
		<div className="space-y-6">
			<Section title="Return Details">
				<Fields>
					<TextControl
						id="bir-1701-ms-month"
						label="For the Year - Month"
						value={form.filingMonth}
						onChange={value => setField("filingMonth", digitsOnly(value, 2))}
						error={errors.filingMonth}
					/>
					<TextControl
						id="bir-1701-ms-year"
						label="For the Year - Year"
						value={form.year}
						onChange={value => setField("year", digitsOnly(value, 4))}
						error={errors.year}
					/>
					<ChoiceGroup legend="Amended Return">
						<Choice
							id="ms-amended-yes"
							label="Amended Return - Yes"
							checked={form.amendedReturn === "yes"}
							onChange={() => setField("amendedReturn", "yes")}
						/>
						<Choice
							id="ms-amended-no"
							label="Amended Return - No"
							checked={form.amendedReturn === "no"}
							onChange={() => setField("amendedReturn", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Short Period Return">
						<Choice
							id="ms-short-yes"
							label="Short Period Return - Yes"
							checked={form.shortPeriodReturn === "yes"}
							onChange={() => setField("shortPeriodReturn", "yes")}
						/>
						<Choice
							id="ms-short-no"
							label="Short Period Return - No"
							checked={form.shortPeriodReturn === "no"}
							onChange={() => setField("shortPeriodReturn", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Civil Status">
						{[
							["single", "Single"],
							["married", "Married"],
							["legally-separated", "Legally Separated"],
							["widowed", "Widowed"],
						].map(([value, label]) => (
							<Choice
								key={value}
								id={`ms-civil-${value}`}
								label={`Civil Status - ${label}`}
								checked={form.civilStatus === value}
								onChange={() => setField("civilStatus", value as Bir1701MsFormData["civilStatus"])}
							/>
						))}
					</ChoiceGroup>
					<ChoiceGroup legend="Filing Status">
						<Choice
							id="ms-filing-joint"
							label="Filing Status - Jointly"
							checked={form.filingStatus === "joint"}
							onChange={() => setField("filingStatus", "joint")}
						/>
						<Choice
							id="ms-filing-separate"
							label="Filing Status - Separately"
							checked={form.filingStatus === "separate"}
							onChange={() => setField("filingStatus", "separate")}
						/>
						<Choice
							id="ms-filing-na"
							label="Filing Status - Not Applicable"
							checked={form.filingStatus === "not-applicable"}
							onChange={() => setField("filingStatus", "not-applicable")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part I - Taxpayer / Filer and Spouse Information">
				{partyInformationFields("taxpayer")}
				{partyInformationFields("spouse")}
			</Section>

			<Section title="Part II - Total Income Tax Payable">
				{payableFields("taxpayer")}
				{payableFields("spouse")}
				<Fields>
					{computed(
						"ms-aggregate-payable",
						"Aggregate Amount Payable / Overpayment",
						calculateAggregatePayable(form)
					)}
				</Fields>
			</Section>

			<Section title="Overpayment, Declaration and Signatory">
				<Fields>
					<ChoiceGroup legend="Overpayment Disposition">
						<Choice
							id="ms-overpayment-refund"
							label="Overpayment - Refund"
							checked={form.overpaymentChoice === "refund"}
							onChange={() => setField("overpaymentChoice", "refund")}
						/>
						<Choice
							id="ms-overpayment-tcc"
							label="Overpayment - Tax Credit Certificate"
							checked={form.overpaymentChoice === "tcc"}
							onChange={() => setField("overpaymentChoice", "tcc")}
						/>
						<Choice
							id="ms-overpayment-carryover"
							label="Overpayment - Carry Over"
							checked={form.overpaymentChoice === "carryover"}
							onChange={() => setField("overpaymentChoice", "carryover")}
						/>
					</ChoiceGroup>
					{amount("ms-refund-amount", "Amount to be Refunded", form.refundAmount, value =>
						setField("refundAmount", value)
					)}
					{amount("ms-tcc-amount", "Amount for Tax Credit Certificate", form.tccAmount, value =>
						setField("tccAmount", value)
					)}
					{amount("ms-carryover-amount", "Amount to Carry Over", form.carryoverAmount, value =>
						setField("carryoverAmount", value)
					)}
					<Choice
						id="ms-agree"
						label="Declaration - Agree"
						checked={form.agreed}
						onChange={() => setField("agreed", !form.agreed)}
					/>
					<TextControl
						id="ms-signatory"
						label="Printed Name and Signature of Taxpayer / Authorized Representative"
						value={form.signatoryName}
						onChange={value => setField("signatoryName", value)}
						error={errors.signatoryName}
					/>
					<TextControl
						id="ms-authorized-tin"
						label="TIN of Authorized Representative"
						value={form.authorizedRepresentativeTin}
						onChange={value => setField("authorizedRepresentativeTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="ms-attachments"
						label="Number of Attachments"
						value={form.numberOfAttachments}
						onChange={value => setField("numberOfAttachments", digitsOnly(value, 2))}
					/>
				</Fields>
			</Section>

			<Section title="Part III - Details of Payment">
				{form.paymentRows.map((row, index) => (
					<Group key={index} title={PAYMENT_LABELS[index] ?? "Others"}>
						<Fields>
							<TextControl
								id={`ms-payment-${index}-particulars`}
								label={`${PAYMENT_LABELS[index] ?? "Others"} - Particulars`}
								value={row.particulars}
								onChange={value => setPayment(index, "particulars", value)}
							/>
							<TextControl
								id={`ms-payment-${index}-bank`}
								label={`${PAYMENT_LABELS[index] ?? "Others"} - Drawee Bank / Agency`}
								value={row.draweeBank}
								onChange={value => setPayment(index, "draweeBank", value)}
							/>
							<TextControl
								id={`ms-payment-${index}-number`}
								label={`${PAYMENT_LABELS[index] ?? "Others"} - Number`}
								value={row.number}
								onChange={value => setPayment(index, "number", value)}
							/>
							<TextControl
								id={`ms-payment-${index}-date`}
								label={`${PAYMENT_LABELS[index] ?? "Others"} - Date`}
								type="date"
								value={row.date}
								onChange={value => setPayment(index, "date", value)}
							/>
							{amount(
								`ms-payment-${index}-amount`,
								`${PAYMENT_LABELS[index] ?? "Others"} - Amount`,
								row.amount,
								value => setPayment(index, "amount", value)
							)}
						</Fields>
					</Group>
				))}
				<Fields>
					<TextControl
						id="ms-machine"
						label="Machine Validation / Revenue Official Receipt Details"
						value={form.machineValidationDetails}
						onChange={value => setField("machineValidationDetails", value)}
					/>
					<TextControl
						id="ms-receiving"
						label="Receiving Office / AAB Receipt Details"
						value={form.receivingOfficeDetails}
						onChange={value => setField("receivingOfficeDetails", value)}
					/>
				</Fields>
			</Section>

			<Section title="Part IV.A - Taxable Compensation Income">
				{compensationFields("taxpayer")}
				{compensationFields("spouse")}
			</Section>

			<Section title="Part IV.B1 - Graduated / Special / Preferential / Exempt Business Income">
				{businessFields("taxpayer")}
				{businessFields("spouse")}
			</Section>

			<Section title="Part IV.B2 - 8% Income Tax Rate">
				{eightPercentFields("taxpayer")}
				{eightPercentFields("spouse")}
			</Section>

			<Section title="Part V - Tax Credits / Payments">
				{creditFields("taxpayer")}
				{creditFields("spouse")}
			</Section>

			<Section title="Part VI - Tax Relief Availment">
				<Fields>
					{amount(
						"ms-taxpayer-relief",
						"Taxpayer - Tax Relief Availment",
						form.taxpayerTaxRelief,
						value => setField("taxpayerTaxRelief", value)
					)}
					{amount(
						"ms-spouse-relief",
						"Spouse - Tax Relief Availment",
						form.spouseTaxRelief,
						value => setField("spouseTaxRelief", value)
					)}
				</Fields>
			</Section>
		</div>
	)

	return (
		<>
			<Dialog open={open} onOpenChange={value => !isSaving && onOpenChange(value)}>
				<DialogContent
					showCloseButton={!isSaving}
					className="flex h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]"
				>
					<DialogHeader className="border-b px-6 py-4">
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1701-MS - Annual Income Tax Return
						</DialogTitle>
						<DialogDescription>
							All two-page August 2024 fields can be entered and overlaid live on the official BIR
							template.
						</DialogDescription>
					</DialogHeader>
					<div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 xl:grid-cols-[2fr_3fr]">
						<Card data-testid="bir-1701-ms-form-panel" className="min-h-0 overflow-hidden py-0">
							<CardHeader className="border-b py-4">
								<CardTitle>BIR Form No. 1701-MS</CardTitle>
								<CardDescription>
									Annual Income Tax Return for MICRO or SMALL taxpayers.
								</CardDescription>
							</CardHeader>
							<CardContent
								ref={setScrollAreaRef}
								className="h-full overflow-y-auto px-4 pt-5 pb-32"
							>
								<BirValidationSummary data={form} errors={errors} />
								<fieldset disabled={isSaving || readOnly}>{fieldContent}</fieldset>
							</CardContent>
						</Card>
						<Card
							data-testid="bir-1701-ms-preview-panel"
							className="hidden min-h-0 overflow-hidden py-0 xl:flex xl:flex-col"
						>
							<CardHeader className="flex-row items-start justify-between border-b py-4">
								<div>
									<CardTitle>Fixed PDF Preview</CardTitle>
									<CardDescription>Values appear as a live, two-page PDF overlay.</CardDescription>
								</div>
								<Button type="button" variant="outline" onClick={() => setFullscreen(true)}>
									Fullscreen
								</Button>
							</CardHeader>
							<CardContent className="min-h-0 flex-1 p-4">
								{previewError ? (
									<div className="text-destructive flex h-full items-center justify-center text-sm">
										{previewError}
									</div>
								) : (
									<iframe
										title="BIR Form 1701-MS PDF preview"
										src={previewSource}
										className="h-full w-full rounded-lg border"
									/>
								)}
							</CardContent>
						</Card>
					</div>
					<DialogFooter className="bg-background border-t px-4 py-3">
						<a href={BIR_1701_MS_TEMPLATE_URL} download>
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
			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="h-[96vh] w-[96vw] max-w-none p-3 sm:max-w-none">
					<DialogHeader className="sr-only">
						<DialogTitle>BIR Form 1701-MS Fullscreen Preview</DialogTitle>
						<DialogDescription>Fullscreen PDF preview</DialogDescription>
					</DialogHeader>
					<iframe
						title="BIR Form 1701-MS fullscreen PDF preview"
						src={previewSource}
						className="h-full w-full rounded-lg border"
					/>
				</DialogContent>
			</Dialog>
		</>
	)
}
