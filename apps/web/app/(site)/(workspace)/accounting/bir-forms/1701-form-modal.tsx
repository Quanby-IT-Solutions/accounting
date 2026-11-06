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
	calculateCompensation,
	calculateCredits,
	calculateEightPercentBusiness,
	calculateGraduatedBusiness,
	calculateNolco,
	calculatePayable,
	calculateReconciliation,
	calculateSummary,
	calculateTaxRelief,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	ORDINARY_DEDUCTION_LABELS,
	validateBir1701Form,
	type AtcCode,
	type Bir1701FormData,
	type CreditsInput,
	type EightPercentBusinessInput,
	type EmployerRow,
	type GraduatedBusinessInput,
	type NolcoRow,
	type OrdinaryDeductions,
	type Party,
	type PayableInput,
	type PaymentRow,
	type ReconciliationInput,
	type SpecialDeductionRow,
	type TaxpayerType,
	type TaxReliefInput,
} from "./1701-model"
import { BIR_1701_TEMPLATE_URL } from "./1701-pdf"
import { Bir1701SourceChecks } from "./1701-source-checks"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1701FormData
	onFormChange: (form: Bir1701FormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	sourceLoading?: boolean
	sourceError?: string | null
	sourcePeriodChanged?: boolean
	onReloadSources?: () => void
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
		<div data-bir-1701-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1701-section={title}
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

const PARTY_NAMES: Record<Party, string> = { taxpayer: "Taxpayer", spouse: "Spouse" }

export function Bir1701FormModal({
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
	sourceLoading = false,
	sourceError = null,
	sourcePeriodChanged = false,
	onReloadSources,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const [completionAttempted, setCompletionAttempted] = useState(false)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1701Form(form, completionAttempted)
	const sourceReview = form.systemPrefill

	useEffect(() => {
		if (!open) return
		setCompletionAttempted(false)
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

	function setField<Key extends keyof Bir1701FormData>(key: Key, value: Bir1701FormData[Key]) {
		onFormChange({ ...form, [key]: value })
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

	function computed(id: string, label: string, value: number) {
		return <TextControl key={id} id={id} label={label} value={formatWhole(value)} readOnly />
	}

	function setEmployer(index: number, key: keyof EmployerRow, value: string | Party) {
		const rows = form.employers.map((row, candidate) =>
			candidate === index ? { ...row, [key]: value } : row
		) as Bir1701FormData["employers"]
		setField("employers", rows)
	}

	function setGraduated(party: Party, key: keyof GraduatedBusinessInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerGraduated" : "spouseGraduated"
		setField(field, { ...form[field], [key]: value })
	}

	function setEightPercent(party: Party, key: keyof EightPercentBusinessInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerEightPercent" : "spouseEightPercent"
		setField(field, { ...form[field], [key]: value })
	}

	function setOrdinary(party: Party, key: keyof OrdinaryDeductions, value: string) {
		const field = party === "taxpayer" ? "taxpayerOrdinaryDeductions" : "spouseOrdinaryDeductions"
		setField(field, { ...form[field], [key]: value })
	}

	function setSpecial(party: Party, index: number, key: keyof SpecialDeductionRow, value: string) {
		const field = party === "taxpayer" ? "taxpayerSpecialDeductions" : "spouseSpecialDeductions"
		const rows = form[field].map((row, candidate) =>
			candidate === index ? { ...row, [key]: value } : row
		) as Bir1701FormData[typeof field]
		setField(field, rows)
	}

	function setNolco(party: Party, index: number, key: keyof NolcoRow, value: string) {
		const field = party === "taxpayer" ? "taxpayerNolco" : "spouseNolco"
		const rows = form[field].map((row, candidate) =>
			candidate === index ? { ...row, [key]: value } : row
		) as Bir1701FormData[typeof field]
		setField(field, rows)
	}

	function setCredits(party: Party, key: keyof CreditsInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerCredits" : "spouseCredits"
		setField(field, { ...form[field], [key]: value })
	}

	function setTaxRelief(party: Party, key: keyof TaxReliefInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerTaxRelief" : "spouseTaxRelief"
		setField(field, { ...form[field], [key]: value })
	}

	function setReconciliation(
		party: Party,
		group: "nonDeductible" | "nonTaxable" | "specialDeductions",
		index: number,
		key: "description" | "amount",
		value: string
	) {
		const field = party === "taxpayer" ? "taxpayerReconciliation" : "spouseReconciliation"
		const input = form[field]
		const rows = input[group].map((row, candidate) =>
			candidate === index ? { ...row, [key]: value } : row
		) as ReconciliationInput[typeof group]
		setField(field, { ...input, [group]: rows })
	}

	function setPayable(party: Party, key: keyof PayableInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerPayable" : "spousePayable"
		setField(field, { ...form[field], [key]: value })
	}

	function setPayment(index: number, key: keyof PaymentRow, value: string) {
		const rows = form.paymentRows.map((row, candidate) =>
			candidate === index ? { ...row, [key]: value } : row
		) as Bir1701FormData["paymentRows"]
		setField("paymentRows", rows)
	}

	function yesNoChoices(
		legend: string,
		prefix: string,
		value: "" | "yes" | "no",
		onChange: (value: "yes" | "no") => void
	) {
		return (
			<ChoiceGroup legend={legend}>
				<Choice
					id={`${prefix}-yes`}
					label={`${legend} - Yes`}
					checked={value === "yes"}
					onChange={() => onChange("yes")}
				/>
				<Choice
					id={`${prefix}-no`}
					label={`${legend} - No`}
					checked={value === "no"}
					onChange={() => onChange("no")}
				/>
			</ChoiceGroup>
		)
	}

	function typeChoices(party: Party) {
		const name = PARTY_NAMES[party]
		const field = party === "taxpayer" ? "taxpayerType" : "spouseType"
		const options: [TaxpayerType, string][] = [
			["single-proprietor", "Single Proprietor"],
			["professional", "Professional"],
			["estate", "Estate"],
			["trust", "Trust"],
			["compensation-earner", "Compensation Earner"],
		]
		return (
			<ChoiceGroup legend={`${name} Type`}>
				{options
					.filter(([value]) => party === "taxpayer" || (value !== "estate" && value !== "trust"))
					.map(([value, label]) => (
						<Choice
							key={value}
							id={`bir-1701-${party}-type-${value}`}
							label={`${name} Type - ${label}`}
							checked={form[field] === value}
							onChange={() => setField(field, value)}
						/>
					))}
			</ChoiceGroup>
		)
	}

	function atcChoices(party: Party) {
		const name = PARTY_NAMES[party]
		const field = party === "taxpayer" ? "taxpayerAtc" : "spouseAtc"
		const codes: AtcCode[] = ["II011", "II012", "II013", "II014", "II015", "II016", "II017"]
		return (
			<ChoiceGroup legend={`${name} ATC`}>
				{codes.map(code => (
					<Choice
						key={code}
						id={`bir-1701-${party}-atc-${code}`}
						label={`${name} ATC - ${code}`}
						checked={form[field] === code}
						onChange={() => setField(field, code)}
					/>
				))}
			</ChoiceGroup>
		)
	}

	function rateAndDeductionChoices(party: Party) {
		const name = PARTY_NAMES[party]
		const rateField = party === "taxpayer" ? "taxpayerTaxRate" : "spouseTaxRate"
		const deductionField =
			party === "taxpayer" ? "taxpayerDeductionMethod" : "spouseDeductionMethod"
		return (
			<Fields>
				<ChoiceGroup legend={`${name} Tax Rate`}>
					<Choice
						id={`bir-1701-${party}-rate-graduated`}
						label={`${name} Tax Rate - Graduated`}
						checked={form[rateField] === "graduated"}
						onChange={() => setField(rateField, "graduated")}
					/>
					<Choice
						id={`bir-1701-${party}-rate-eight`}
						label={`${name} Tax Rate - 8%`}
						checked={form[rateField] === "eight-percent"}
						onChange={() => setField(rateField, "eight-percent")}
					/>
				</ChoiceGroup>
				<ChoiceGroup legend={`${name} Deduction`}>
					<Choice
						id={`bir-1701-${party}-deduction-itemized`}
						label={`${name} Deduction - Itemized`}
						checked={form[deductionField] === "itemized"}
						onChange={() => setField(deductionField, "itemized")}
					/>
					<Choice
						id={`bir-1701-${party}-deduction-osd`}
						label={`${name} Deduction - OSD`}
						checked={form[deductionField] === "osd"}
						onChange={() => setField(deductionField, "osd")}
					/>
				</ChoiceGroup>
			</Fields>
		)
	}

	function payableFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input = party === "taxpayer" ? form.taxpayerPayable : form.spousePayable
		const result = calculatePayable(form, party)
		return (
			<Group title={name}>
				<Fields>
					{computed(
						`bir-1701-${party}-tax-due-part-ii`,
						`${name} - Total Income Tax Due for Part II`,
						result.taxDue
					)}
					{computed(
						`bir-1701-${party}-credits-part-ii`,
						`${name} - Total Tax Credits / Payments for Part II`,
						result.credits
					)}
					{computed(
						`bir-1701-${party}-tax-payable`,
						`${name} - Tax Payable / Overpayment`,
						result.taxPayable
					)}
					{amount(
						`bir-1701-${party}-second-installment`,
						`${name} - Second Installment`,
						input.secondInstallment,
						value => setPayable(party, "secondInstallment", value)
					)}
					{computed(
						`bir-1701-${party}-amount-tax-payable`,
						`${name} - Amount of Tax Payable`,
						result.amountTaxPayable
					)}
					{amount(`bir-1701-${party}-interest`, `${name} - Interest`, input.interest, value =>
						setPayable(party, "interest", value)
					)}
					{amount(`bir-1701-${party}-surcharge`, `${name} - Surcharge`, input.surcharge, value =>
						setPayable(party, "surcharge", value)
					)}
					{amount(`bir-1701-${party}-compromise`, `${name} - Compromise`, input.compromise, value =>
						setPayable(party, "compromise", value)
					)}
					{computed(
						`bir-1701-${party}-total-penalties`,
						`${name} - Total Penalties`,
						result.penalties
					)}
					{computed(
						`bir-1701-${party}-total-payable`,
						`${name} - Total Amount Payable / Overpayment`,
						result.totalAmountPayable
					)}
				</Fields>
			</Group>
		)
	}

	function graduatedFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input = party === "taxpayer" ? form.taxpayerGraduated : form.spouseGraduated
		const result = calculateGraduatedBusiness(form, party)
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`bir-1701-${party}-graduated-sales`,
						`${name} - Sales / Revenues / Receipts / Fees at Graduated Rates`,
						input.sales,
						value => setGraduated(party, "sales", value)
					)}
					{amount(
						`bir-1701-${party}-graduated-returns`,
						`${name} - Sales Returns, Allowances and Discounts at Graduated Rates`,
						input.returns,
						value => setGraduated(party, "returns", value)
					)}
					{computed(
						`bir-1701-${party}-graduated-net-sales`,
						`${name} - Net Sales / Revenues / Receipts / Fees`,
						result.netSales
					)}
					{amount(
						`bir-1701-${party}-graduated-cost`,
						`${name} - Cost of Sales / Services`,
						input.costOfSales,
						value => setGraduated(party, "costOfSales", value)
					)}
					{computed(
						`bir-1701-${party}-graduated-gross-income`,
						`${name} - Gross Income from Operation`,
						result.grossIncome
					)}
					{computed(
						`bir-1701-${party}-graduated-itemized`,
						`${name} - Total Itemized Deductions`,
						result.totalItemizedDeductions
					)}
					{computed(
						`bir-1701-${party}-graduated-osd`,
						`${name} - Optional Standard Deduction`,
						result.osd
					)}
					{computed(
						`bir-1701-${party}-graduated-net-income`,
						`${name} - Net Income / Loss from Business`,
						result.netIncome
					)}
					<TextControl
						id={`bir-1701-${party}-graduated-other-1-description`}
						label={`${name} - Other Non-Operating Income 1 Description`}
						value={input.other1Description}
						onChange={value => setGraduated(party, "other1Description", value)}
					/>
					{amount(
						`bir-1701-${party}-graduated-other-1-amount`,
						`${name} - Other Non-Operating Income 1 Amount`,
						input.other1Amount,
						value => setGraduated(party, "other1Amount", value)
					)}
					<TextControl
						id={`bir-1701-${party}-graduated-other-2-description`}
						label={`${name} - Other Non-Operating Income 2 Description`}
						value={input.other2Description}
						onChange={value => setGraduated(party, "other2Description", value)}
					/>
					{amount(
						`bir-1701-${party}-graduated-other-2-amount`,
						`${name} - Other Non-Operating Income 2 Amount`,
						input.other2Amount,
						value => setGraduated(party, "other2Amount", value)
					)}
					{amount(
						`bir-1701-${party}-graduated-gpp`,
						`${name} - Share from General Professional Partnership`,
						input.gppShare,
						value => setGraduated(party, "gppShare", value)
					)}
					{computed(
						`bir-1701-${party}-graduated-total-other`,
						`${name} - Total Other Taxable Income`,
						result.totalOtherIncome
					)}
					{computed(
						`bir-1701-${party}-graduated-taxable-business`,
						`${name} - Taxable Income from Business / Profession`,
						result.taxableBusinessIncome
					)}
					{computed(
						`bir-1701-${party}-graduated-total-taxable`,
						`${name} - Total Taxable Income - Compensation & Business`,
						result.totalTaxableIncome
					)}
					{computed(
						`bir-1701-${party}-graduated-tax-due`,
						`${name} - Total Tax Due at Graduated Rates`,
						result.taxDue
					)}
				</Fields>
			</Group>
		)
	}

	function eightPercentFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input = party === "taxpayer" ? form.taxpayerEightPercent : form.spouseEightPercent
		const result = calculateEightPercentBusiness(form, party)
		const compensation = calculateCompensation(form, party)
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`bir-1701-${party}-eight-sales`,
						`${name} - Sales / Revenues / Receipts / Fees at 8% Rate`,
						input.sales,
						value => setEightPercent(party, "sales", value)
					)}
					<TextControl
						id={`bir-1701-${party}-eight-other-description`}
						label={`${name} - Other Non-Operating Income Description at 8% Rate`}
						value={input.otherDescription}
						onChange={value => setEightPercent(party, "otherDescription", value)}
					/>
					{amount(
						`bir-1701-${party}-eight-other-amount`,
						`${name} - Other Non-Operating Income Amount at 8% Rate`,
						input.otherAmount,
						value => setEightPercent(party, "otherAmount", value)
					)}
					{computed(
						`bir-1701-${party}-eight-total-income`,
						`${name} - Total Income Subject to 8%`,
						result.totalIncome
					)}
					{computed(
						`bir-1701-${party}-eight-reduction`,
						`${name} - Allowable Reduction at 8% Rate`,
						result.reduction
					)}
					{computed(
						`bir-1701-${party}-eight-taxable`,
						`${name} - Taxable Income at 8% Rate`,
						result.taxableIncome
					)}
					{computed(
						`bir-1701-${party}-eight-business-tax`,
						`${name} - Tax Due on Business Income at 8% Rate`,
						result.businessTaxDue
					)}
					{computed(
						`bir-1701-${party}-eight-comp-tax`,
						`${name} - Compensation Tax Due in 8% Schedule`,
						compensation.taxDue
					)}
					{computed(
						`bir-1701-${party}-eight-total-tax`,
						`${name} - Total Tax Due - Compensation & Business at 8% Rate`,
						result.totalTaxDue
					)}
				</Fields>
			</Group>
		)
	}

	function ordinaryFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input =
			party === "taxpayer" ? form.taxpayerOrdinaryDeductions : form.spouseOrdinaryDeductions
		return (
			<Group title={name}>
				<Fields>
					{ORDINARY_DEDUCTION_LABELS.map(([key, label]) =>
						amount(`bir-1701-${party}-ordinary-${key}`, `${name} - ${label}`, input[key], value =>
							setOrdinary(party, key, value)
						)
					)}
					<TextControl
						id={`bir-1701-${party}-ordinary-other-description`}
						label={`${name} - Other Deduction Description`}
						value={input.otherDescription}
						onChange={value => setOrdinary(party, "otherDescription", value)}
					/>
				</Fields>
			</Group>
		)
	}

	function specialFields(party: Party) {
		const name = PARTY_NAMES[party]
		const rows =
			party === "taxpayer" ? form.taxpayerSpecialDeductions : form.spouseSpecialDeductions
		return (
			<Group title={name}>
				{rows.map((row, index) => (
					<Fields key={`${party}-special-${index}`}>
						<TextControl
							id={`bir-1701-${party}-special-${index}-description`}
							label={`${name} Special Deduction ${index + 1} - Description`}
							value={row.description}
							onChange={value => setSpecial(party, index, "description", value)}
						/>
						<TextControl
							id={`bir-1701-${party}-special-${index}-basis`}
							label={`${name} Special Deduction ${index + 1} - Legal Basis`}
							value={row.legalBasis}
							onChange={value => setSpecial(party, index, "legalBasis", value)}
						/>
						{amount(
							`bir-1701-${party}-special-${index}-amount`,
							`${name} Special Deduction ${index + 1} - Amount`,
							row.amount,
							value => setSpecial(party, index, "amount", value)
						)}
					</Fields>
				))}
			</Group>
		)
	}

	function nolcoFields(party: Party) {
		const name = PARTY_NAMES[party]
		const rows = party === "taxpayer" ? form.taxpayerNolco : form.spouseNolco
		const results = calculateNolco(form, party)
		return (
			<Group title={name}>
				{rows.map((row, index) => (
					<Fields key={`${party}-nolco-${index}`}>
						<TextControl
							id={`bir-1701-${party}-nolco-${index}-year`}
							label={`${name} NOLCO Row ${index + 1} - Year Incurred`}
							value={row.yearIncurred}
							onChange={value => setNolco(party, index, "yearIncurred", digitsOnly(value, 4))}
						/>
						{amount(
							`bir-1701-${party}-nolco-${index}-amount`,
							`${name} NOLCO Row ${index + 1} - Amount`,
							row.amount,
							value => setNolco(party, index, "amount", value)
						)}
						{amount(
							`bir-1701-${party}-nolco-${index}-previous`,
							`${name} NOLCO Row ${index + 1} - Applied Previous Years`,
							row.appliedPrevious,
							value => setNolco(party, index, "appliedPrevious", value)
						)}
						{amount(
							`bir-1701-${party}-nolco-${index}-expired`,
							`${name} NOLCO Row ${index + 1} - Expired`,
							row.expired,
							value => setNolco(party, index, "expired", value)
						)}
						{amount(
							`bir-1701-${party}-nolco-${index}-current`,
							`${name} NOLCO Row ${index + 1} - Applied Current Year`,
							row.appliedCurrent,
							value => setNolco(party, index, "appliedCurrent", value)
						)}
						{computed(
							`bir-1701-${party}-nolco-${index}-remaining`,
							`${name} NOLCO Row ${index + 1} - Remaining Balance`,
							results[index]!.remaining
						)}
					</Fields>
				))}
			</Group>
		)
	}

	function summaryFields(party: Party) {
		const name = PARTY_NAMES[party]
		const result = calculateSummary(form, party)
		const specialField =
			party === "taxpayer" ? "taxpayerSpecialRateTaxDue" : "spouseSpecialRateTaxDue"
		const agencyField =
			party === "taxpayer" ? "taxpayerGovernmentAgencyShare" : "spouseGovernmentAgencyShare"
		return (
			<Group title={name}>
				<Fields>
					{computed(
						`bir-1701-${party}-summary-regular`,
						`${name} - Regular Income Tax Due`,
						result.regularTaxDue
					)}
					{amount(
						`bir-1701-${party}-summary-special`,
						`${name} - Special Rate Income Tax Due`,
						form[specialField],
						value => setField(specialField, value)
					)}
					{amount(
						`bir-1701-${party}-summary-agency`,
						`${name} - Government Agency Share`,
						form[agencyField],
						value => setField(agencyField, value)
					)}
					{computed(
						`bir-1701-${party}-summary-net-special`,
						`${name} - Net Special Rate Income Tax Due`,
						result.netSpecialRateTaxDue
					)}
					{computed(
						`bir-1701-${party}-summary-total`,
						`${name} - Total Income Tax Due`,
						result.totalIncomeTaxDue
					)}
				</Fields>
			</Group>
		)
	}

	function creditFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input = party === "taxpayer" ? form.taxpayerCredits : form.spouseCredits
		const compensation = calculateCompensation(form, party)
		const labels: [keyof CreditsInput, string][] = [
			["priorYearExcess", "Prior Year's Excess Credits"],
			["firstThreeQuarterPayments", "First Three Quarters Tax Payments"],
			["firstThreeQuarterWithheld", "First Three Quarters Creditable Tax Withheld"],
			["fourthQuarterWithheld", "Fourth Quarter Creditable Tax Withheld"],
			["previouslyFiled", "Tax Paid in Previously Filed Return"],
			["foreignTaxCredits", "Foreign Tax Credits"],
			["specialTaxCredit", "Special Tax Credit"],
			["otherAmount", "Other Tax Credits / Payments"],
		]
		return (
			<Group title={name}>
				<Fields>
					{labels.map(([key, label]) =>
						amount(`bir-1701-${party}-credits-${key}`, `${name} - ${label}`, input[key], value =>
							setCredits(party, key, value)
						)
					)}
					{computed(
						`bir-1701-${party}-credits-comp`,
						`${name} - Compensation Tax Withheld`,
						compensation.withheld
					)}
					<TextControl
						id={`bir-1701-${party}-credits-other-description`}
						label={`${name} - Other Tax Credits / Payments Description`}
						value={input.otherDescription}
						onChange={value => setCredits(party, "otherDescription", value)}
					/>
					{computed(
						`bir-1701-${party}-credits-total`,
						`${name} - Total Tax Credits / Payments`,
						calculateCredits(form, party)
					)}
				</Fields>
			</Group>
		)
	}

	function reliefFields(party: Party) {
		const name = PARTY_NAMES[party]
		const input = party === "taxpayer" ? form.taxpayerTaxRelief : form.spouseTaxRelief
		const result = calculateTaxRelief(form, party)
		const labels: [keyof TaxReliefInput, string][] = [
			["specialRegularTaxOtherwiseDue", "Regular Tax Otherwise Due on Special Rate Income"],
			["specialDeductionTaxRelief", "Deduction / Tax Relief on Special Rate Income"],
			["specialIncomeTaxDue", "Income Tax Due on Special Rate Income"],
			["exemptRegularTaxOtherwiseDue", "Regular Tax Otherwise Due on Exempt Income"],
			["exemptDeductionTaxRelief", "Deduction / Tax Relief on Exempt Income"],
		]
		return (
			<Group title={name}>
				<Fields>
					{labels.map(([key, label]) =>
						amount(`bir-1701-${party}-relief-${key}`, `${name} - ${label}`, input[key], value =>
							setTaxRelief(party, key, value)
						)
					)}
					{computed(
						`bir-1701-${party}-relief-special-subtotal`,
						`${name} - Special Rate Tax Relief Subtotal`,
						result.specialSubtotal
					)}
					{computed(
						`bir-1701-${party}-relief-special-before-credit`,
						`${name} - Special Rate Relief Before Tax Credit`,
						result.specialBeforeCredit
					)}
					{computed(
						`bir-1701-${party}-relief-special-credit`,
						`${name} - Special Tax Credit Applied`,
						result.specialCredit
					)}
					{computed(
						`bir-1701-${party}-relief-special-total`,
						`${name} - Total Special Rate Tax Relief`,
						result.specialTotal
					)}
					{computed(
						`bir-1701-${party}-relief-exempt-total`,
						`${name} - Total Exempt Income Tax Relief`,
						result.exemptTotal
					)}
				</Fields>
			</Group>
		)
	}

	function reconciliationFields(party: Party) {
		const name = PARTY_NAMES[party]
		const field = party === "taxpayer" ? "taxpayerReconciliation" : "spouseReconciliation"
		const input = form[field]
		const result = calculateReconciliation(form, party)
		const rowGroup = (group: "nonDeductible" | "nonTaxable" | "specialDeductions", title: string) =>
			input[group].map((row, index) => (
				<Fields key={`${party}-${group}-${index}`}>
					<TextControl
						id={`bir-1701-${party}-${group}-${index}-description`}
						label={`${name} - ${title} ${index + 1} Description`}
						value={row.description}
						onChange={value => setReconciliation(party, group, index, "description", value)}
					/>
					{amount(
						`bir-1701-${party}-${group}-${index}-amount`,
						`${name} - ${title} ${index + 1} Amount`,
						row.amount,
						value => setReconciliation(party, group, index, "amount", value)
					)}
				</Fields>
			))
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`bir-1701-${party}-reconciliation-books`,
						`${name} - Net Income / Loss per Books`,
						input.netIncomePerBooks,
						value => setField(field, { ...input, netIncomePerBooks: value })
					)}
					{computed(
						`bir-1701-${party}-reconciliation-additions`,
						`${name} - Total Non-Deductible Expenses`,
						result.additions
					)}
				</Fields>
				{rowGroup("nonDeductible", "Non-Deductible Expense")}
				{rowGroup("nonTaxable", "Non-Taxable Income")}
				{rowGroup("specialDeductions", "Special Deduction")}
				<Fields>
					{computed(
						`bir-1701-${party}-reconciliation-before-deductions`,
						`${name} - Income Before Reconciliation Deductions`,
						result.totalBeforeDeductions
					)}
					{computed(
						`bir-1701-${party}-reconciliation-deductions`,
						`${name} - Total Reconciliation Deductions`,
						result.deductions
					)}
					{computed(
						`bir-1701-${party}-reconciliation-net`,
						`${name} - Net Taxable Income after Reconciliation`,
						result.netTaxableIncome
					)}
				</Fields>
			</Group>
		)
	}

	const fieldContent = (
		<div className="space-y-7">
			<section
				aria-label="Company sources"
				className="bg-muted/20 space-y-3 rounded-lg border p-4 text-sm"
			>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h3 className="font-semibold">
						{editing ? "Saved company source snapshot" : "Company sources for this return"}
					</h3>
					{!editing && !readOnly && onReloadSources ? (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={onReloadSources}
							disabled={sourceLoading || isSaving}
						>
							{sourceLoading ? "Loading sources…" : "Reload company sources"}
						</Button>
					) : null}
				</div>
				{sourceLoading ? (
					<p role="status">
						Loading registered identity and recorded annual books for {form.year}…
					</p>
				) : null}
				{sourceError ? (
					<p role="alert" className="text-destructive">
						{sourceError}{" "}
						{sourceReview
							? "The previous source snapshot and manually entered values remain visible; they have not been reverified."
							: "Source figures are unavailable; this does not establish zero income."}
					</p>
				) : null}
				{sourcePeriodChanged ? (
					<p role="alert">
						The filing year changed. Manually entered figures are retained and must be reviewed for
						the selected year.
					</p>
				) : null}
				{form.shortPeriodReturn === "yes" ? (
					<p role="alert">
						Short-period returns require the actual period dates and a separate source review.
						Full-year book figures are not used for this short period; no dates are assumed.
					</p>
				) : null}
				{sourceReview ? (
					<>
						<p>
							{sourceReview.periodStart} to {sourceReview.periodEnd} · {sourceReview.entryCount}{" "}
							posted entries · {sourceReview.lineCount} journal lines
						</p>
						{sourceReview.filingYear !== Number(form.year) ? (
							<p role="alert" className="text-destructive">
								This saved source snapshot is for a different filing year. Its figures have not been
								refreshed.
							</p>
						) : null}
						{sourceReview.status === "available" ? (
							<dl className="grid gap-2 sm:grid-cols-2">
								{[
									["Recorded book revenue", sourceReview.bookRevenue],
									["Recorded contra revenue", sourceReview.bookContraRevenue],
									["Recorded book expenses", sourceReview.bookExpenses],
									["Net income / loss per books", sourceReview.bookNetIncome],
								].map(([label, value]) => (
									<div key={label}>
										<dt className="text-muted-foreground text-xs">{label}</dt>
										<dd>PHP {value}</dd>
									</div>
								))}
							</dl>
						) : (
							<p role="alert">
								{sourceReview.status === "empty"
									? "No posted book activity was found for this year. No income amount is assumed from an empty source."
									: "Book figures could not be validated. No new book income amount has been copied; manually edited values remain for review."}
							</p>
						)}
						{sourceReview.warnings.length ? (
							<ul className="list-disc space-y-1 pl-5">
								{sourceReview.warnings.map((warning, index) => (
									<li key={index}>{warning}</li>
								))}
							</ul>
						) : null}
						<Bir1701SourceChecks review={sourceReview} />
						<details>
							<summary className="cursor-pointer font-medium">
								Source accounts and facts still needed
							</summary>
							<ul className="mt-2 list-disc space-y-1 pl-5">
								{sourceReview.unresolvedFields.map(item => (
									<li key={item.field}>{item.reason}</li>
								))}
							</ul>
							{sourceReview.accountTotals.length ? (
								<div className="mt-3 overflow-x-auto">
									<table className="w-full text-left text-xs">
										<thead>
											<tr>
												<th scope="col">Account</th>
												<th scope="col">Debits</th>
												<th scope="col">Credits</th>
											</tr>
										</thead>
										<tbody>
											{sourceReview.accountTotals.map(account => (
												<tr key={account.accountCode}>
													<td className="py-1">
														{account.accountCode} · {account.accountName}
													</td>
													<td>{account.debit}</td>
													<td>{account.credit}</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							) : null}
							<p className="text-muted-foreground mt-2 text-xs break-all">
								Snapshot {sourceReview.generatedAt} · {sourceReview.sourceHash}
							</p>
						</details>
					</>
				) : null}
				<p className="font-medium">
					Only registered identity and validated net income per books can be supplied here. Schedule
					3 sales, returns, costs, deductions, credits and tax elections still require confirmation.
					Blank schedules do not mean zero taxable income; the PDF preview is an unconfirmed draft.
				</p>
			</section>
			<Section title="Return Details">
				<Fields>
					<TextControl
						id="bir-1701-year"
						label="For the Year"
						value={form.year}
						onChange={value => setField("year", digitsOnly(value, 4))}
						error={errors.year}
					/>
					{yesNoChoices("Amended Return", "bir-1701-amended", form.amendedReturn, value =>
						setField("amendedReturn", value)
					)}
					{yesNoChoices(
						"Short Period Return",
						"bir-1701-short-period",
						form.shortPeriodReturn,
						value => setField("shortPeriodReturn", value)
					)}
				</Fields>
			</Section>

			<Section title="Part I - Background Information of Taxpayer / Filer">
				<Fields>
					<TextControl
						id="bir-1701-taxpayer-tin"
						label="Taxpayer Identification Number"
						value={form.taxpayerTin}
						onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
						error={errors.taxpayerTin}
					/>
					<TextControl
						id="bir-1701-taxpayer-rdo"
						label="Taxpayer RDO Code"
						value={form.taxpayerRdoCode}
						onChange={value => setField("taxpayerRdoCode", digitsOnly(value, 3))}
						error={errors.taxpayerRdoCode}
					/>
					{typeChoices("taxpayer")}
					{atcChoices("taxpayer")}
					<TextControl
						id="bir-1701-taxpayer-name"
						label="Taxpayer's Name"
						value={form.taxpayerName}
						onChange={value => setField("taxpayerName", value)}
					/>
					<p className="text-muted-foreground text-xs">
						Loaded registered name; review the form’s required name order.
					</p>
					<TextControl
						id="bir-1701-taxpayer-last-name"
						label="Taxpayer Last Name"
						value={form.taxpayerLastName}
						onChange={value => setField("taxpayerLastName", value)}
					/>
					<TextControl
						id="bir-1701-address"
						label="Registered Address"
						value={form.registeredAddress}
						onChange={value => setField("registeredAddress", value)}
					/>
					<TextControl
						id="bir-1701-zip"
						label="ZIP Code"
						value={form.zipCode}
						onChange={value => setField("zipCode", digitsOnly(value, 4))}
						error={errors.zipCode}
					/>
					<TextControl
						id="bir-1701-birthdate"
						label="Date of Birth"
						type="date"
						value={form.dateOfBirth}
						onChange={value => setField("dateOfBirth", value)}
					/>
					<TextControl
						id="bir-1701-email"
						label="Taxpayer Email Address"
						type="email"
						value={form.emailAddress}
						onChange={value => setField("emailAddress", value)}
					/>
					<TextControl
						id="bir-1701-citizenship"
						label="Taxpayer Citizenship"
						value={form.taxpayerCitizenship}
						onChange={value => setField("taxpayerCitizenship", value)}
					/>
					{yesNoChoices(
						"Taxpayer Foreign Tax Credits",
						"bir-1701-taxpayer-ftc",
						form.taxpayerClaimsForeignTaxCredits,
						value => setField("taxpayerClaimsForeignTaxCredits", value)
					)}
					<TextControl
						id="bir-1701-taxpayer-ftn"
						label="Taxpayer Foreign Tax Number"
						value={form.taxpayerForeignTaxNumber}
						onChange={value => setField("taxpayerForeignTaxNumber", value)}
					/>
					<TextControl
						id="bir-1701-taxpayer-contact"
						label="Taxpayer Contact Number"
						value={form.taxpayerContactNumber}
						onChange={value => setField("taxpayerContactNumber", value)}
					/>
					<ChoiceGroup legend="Civil Status">
						{[
							["single", "Single"],
							["married", "Married"],
							["legally-separated", "Legally Separated"],
							["widowed", "Widowed"],
						].map(([value, label]) => (
							<Choice
								key={value}
								id={`bir-1701-civil-${value}`}
								label={`Civil Status - ${label}`}
								checked={form.civilStatus === value}
								onChange={() => setField("civilStatus", value as Bir1701FormData["civilStatus"])}
							/>
						))}
					</ChoiceGroup>
					{yesNoChoices(
						"Spouse Has Income",
						"bir-1701-spouse-income",
						form.spouseHasIncome,
						value => setField("spouseHasIncome", value)
					)}
					<ChoiceGroup legend="Filing Status">
						<Choice
							id="bir-1701-filing-joint"
							label="Filing Status - Joint"
							checked={form.filingStatus === "joint"}
							onChange={() => setField("filingStatus", "joint")}
						/>
						<Choice
							id="bir-1701-filing-separate"
							label="Filing Status - Separate"
							checked={form.filingStatus === "separate"}
							onChange={() => setField("filingStatus", "separate")}
						/>
					</ChoiceGroup>
					{yesNoChoices(
						"Taxpayer Exempt Income",
						"bir-1701-taxpayer-exempt",
						form.taxpayerExemptIncome,
						value => setField("taxpayerExemptIncome", value)
					)}
					{yesNoChoices(
						"Taxpayer Special Rate Income",
						"bir-1701-taxpayer-special-rate",
						form.taxpayerSpecialRateIncome,
						value => setField("taxpayerSpecialRateIncome", value)
					)}
				</Fields>
				{rateAndDeductionChoices("taxpayer")}
			</Section>

			<Section title="Part II - Total Tax Payable">
				{payableFields("taxpayer")}
				{payableFields("spouse")}
				<Fields>
					{computed(
						"bir-1701-aggregate-payable",
						"Aggregate Total Amount Payable",
						calculateAggregatePayable(form)
					)}
				</Fields>
			</Section>

			<Section title="Overpayment and Signatory">
				<Fields>
					<ChoiceGroup legend="Overpayment">
						<Choice
							id="bir-1701-overpayment-refund"
							label="Overpayment - Refund"
							checked={form.overpaymentChoice === "refund"}
							onChange={() => setField("overpaymentChoice", "refund")}
						/>
						<Choice
							id="bir-1701-overpayment-tcc"
							label="Overpayment - Tax Credit Certificate"
							checked={form.overpaymentChoice === "tcc"}
							onChange={() => setField("overpaymentChoice", "tcc")}
						/>
						<Choice
							id="bir-1701-overpayment-carryover"
							label="Overpayment - Carry Over"
							checked={form.overpaymentChoice === "carryover"}
							onChange={() => setField("overpaymentChoice", "carryover")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1701-signatory"
						label="Printed Name of Taxpayer / Authorized Representative"
						value={form.signatoryName}
						onChange={value => setField("signatoryName", value)}
					/>
					<TextControl
						id="bir-1701-attachments"
						label="Number of Attachments"
						value={form.numberOfAttachments}
						onChange={value => setField("numberOfAttachments", digitsOnly(value, 2))}
					/>
				</Fields>
			</Section>

			<Section title="Part III - Details of Payment">
				{form.paymentRows.map((row, index) => {
					const paymentName = ["Cash / Bank Debit Memo", "Check", "Tax Debit Memo"][index]!
					return (
						<Group title={paymentName} key={paymentName}>
							<Fields>
								<TextControl
									id={`bir-1701-payment-${index}-bank`}
									label={`${paymentName} - Drawee Bank / Agency`}
									value={row.draweeBank}
									onChange={value => setPayment(index, "draweeBank", value)}
								/>
								<TextControl
									id={`bir-1701-payment-${index}-number`}
									label={`${paymentName} - Number`}
									value={row.number}
									onChange={value => setPayment(index, "number", value)}
								/>
								<TextControl
									id={`bir-1701-payment-${index}-date`}
									label={`${paymentName} - Date`}
									type="date"
									value={row.date}
									onChange={value => setPayment(index, "date", value)}
								/>
								{amount(
									`bir-1701-payment-${index}-amount`,
									`${paymentName} - Amount`,
									row.amount,
									value => setPayment(index, "amount", value)
								)}
							</Fields>
						</Group>
					)
				})}
				<Group title="Others">
					<Fields>
						<TextControl
							id="bir-1701-other-particulars"
							label="Others - Particulars"
							value={form.otherPaymentParticulars}
							onChange={value => setField("otherPaymentParticulars", value)}
						/>
						<TextControl
							id="bir-1701-other-bank"
							label="Others - Drawee Bank / Agency"
							value={form.otherPaymentDraweeBank}
							onChange={value => setField("otherPaymentDraweeBank", value)}
						/>
						<TextControl
							id="bir-1701-other-number"
							label="Others - Number"
							value={form.otherPaymentNumber}
							onChange={value => setField("otherPaymentNumber", value)}
						/>
						<TextControl
							id="bir-1701-other-date"
							label="Others - Date"
							type="date"
							value={form.otherPaymentDate}
							onChange={value => setField("otherPaymentDate", value)}
						/>
						{amount("bir-1701-other-amount", "Others - Amount", form.otherPaymentAmount, value =>
							setField("otherPaymentAmount", value)
						)}
						<TextControl
							id="bir-1701-machine"
							label="Machine Validation / Revenue Official Receipt Details"
							value={form.machineValidationDetails}
							onChange={value => setField("machineValidationDetails", value)}
						/>
						<TextControl
							id="bir-1701-receiving"
							label="Receiving Office / AAB Receipt Details"
							value={form.receivingOfficeDetails}
							onChange={value => setField("receivingOfficeDetails", value)}
						/>
					</Fields>
				</Group>
			</Section>

			<Section title="Part IV - Background Information of Spouse">
				<Fields>
					<TextControl
						id="bir-1701-spouse-tin"
						label="Spouse TIN"
						value={form.spouseTin}
						onChange={value => setField("spouseTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="bir-1701-spouse-rdo"
						label="Spouse RDO Code"
						value={form.spouseRdoCode}
						onChange={value => setField("spouseRdoCode", digitsOnly(value, 3))}
					/>
					{typeChoices("spouse")}
					{atcChoices("spouse")}
					<TextControl
						id="bir-1701-spouse-name"
						label="Spouse's Name"
						value={form.spouseName}
						onChange={value => setField("spouseName", value)}
					/>
					<TextControl
						id="bir-1701-spouse-contact"
						label="Spouse Contact Number"
						value={form.spouseContactNumber}
						onChange={value => setField("spouseContactNumber", value)}
					/>
					<TextControl
						id="bir-1701-spouse-citizenship"
						label="Spouse Citizenship"
						value={form.spouseCitizenship}
						onChange={value => setField("spouseCitizenship", value)}
					/>
					{yesNoChoices(
						"Spouse Foreign Tax Credits",
						"bir-1701-spouse-ftc",
						form.spouseClaimsForeignTaxCredits,
						value => setField("spouseClaimsForeignTaxCredits", value)
					)}
					<TextControl
						id="bir-1701-spouse-ftn"
						label="Spouse Foreign Tax Number"
						value={form.spouseForeignTaxNumber}
						onChange={value => setField("spouseForeignTaxNumber", value)}
					/>
					{yesNoChoices(
						"Spouse Exempt Income",
						"bir-1701-spouse-exempt",
						form.spouseExemptIncome,
						value => setField("spouseExemptIncome", value)
					)}
					{yesNoChoices(
						"Spouse Special Rate Income",
						"bir-1701-spouse-special-rate",
						form.spouseSpecialRateIncome,
						value => setField("spouseSpecialRateIncome", value)
					)}
				</Fields>
				{rateAndDeductionChoices("spouse")}
			</Section>

			<Section title="Part V - Schedule 1 - Gross Compensation Income and Tax Withheld">
				{form.employers.map((row, index) => (
					<Group title={`Employer ${index + 1}`} key={`employer-${index}`}>
						<Fields>
							<ChoiceGroup legend={`Employer ${index + 1} Owner`}>
								<Choice
									id={`bir-1701-employer-${index}-taxpayer`}
									label={`Employer ${index + 1} Owner - Taxpayer`}
									checked={row.owner === "taxpayer"}
									onChange={() => setEmployer(index, "owner", "taxpayer")}
								/>
								<Choice
									id={`bir-1701-employer-${index}-spouse`}
									label={`Employer ${index + 1} Owner - Spouse`}
									checked={row.owner === "spouse"}
									onChange={() => setEmployer(index, "owner", "spouse")}
								/>
							</ChoiceGroup>
							<TextControl
								id={`bir-1701-employer-${index}-name`}
								label={`Employer ${index + 1} - Name`}
								value={row.name}
								onChange={value => setEmployer(index, "name", value)}
							/>
							<TextControl
								id={`bir-1701-employer-${index}-tin`}
								label={`Employer ${index + 1} - TIN`}
								value={row.tin}
								onChange={value => setEmployer(index, "tin", digitsOnly(value, 14))}
							/>
							{amount(
								`bir-1701-employer-${index}-compensation`,
								`Employer ${index + 1} - Compensation Income`,
								row.compensationIncome,
								value => setEmployer(index, "compensationIncome", value)
							)}
							{amount(
								`bir-1701-employer-${index}-withheld`,
								`Employer ${index + 1} - Tax Withheld`,
								row.taxWithheld,
								value => setEmployer(index, "taxWithheld", value)
							)}
						</Fields>
					</Group>
				))}
			</Section>

			<Section title="Part V - Schedule 2 - Taxable Compensation Income">
				{(["taxpayer", "spouse"] as Party[]).map(party => {
					const name = PARTY_NAMES[party]
					const compensation = calculateCompensation(form, party)
					const field =
						party === "taxpayer" ? "taxpayerNonTaxableCompensation" : "spouseNonTaxableCompensation"
					return (
						<Group title={name} key={party}>
							<Fields>
								{computed(
									`bir-1701-${party}-gross-compensation`,
									`${name} - Gross Compensation Income`,
									compensation.gross
								)}
								{amount(
									`bir-1701-${party}-non-taxable-compensation`,
									`${name} - Non-Taxable / Exempt Compensation`,
									form[field],
									value => setField(field, value)
								)}
								{computed(
									`bir-1701-${party}-taxable-compensation`,
									`${name} - Taxable Compensation Income`,
									compensation.taxable
								)}
								{computed(
									`bir-1701-${party}-compensation-tax-due`,
									`${name} - Tax Due on Compensation`,
									compensation.taxDue
								)}
							</Fields>
						</Group>
					)
				})}
			</Section>

			<Section title="Part V - Schedule 3.A - Graduated Income Tax Rates">
				{graduatedFields("taxpayer")}
				{graduatedFields("spouse")}
			</Section>

			<Section title="Part V - Schedule 3.B - 8% Flat Income Tax Rate">
				{eightPercentFields("taxpayer")}
				{eightPercentFields("spouse")}
			</Section>

			<Section title="Part V - Schedule 4 - Ordinary Allowable Itemized Deductions">
				{ordinaryFields("taxpayer")}
				{ordinaryFields("spouse")}
			</Section>

			<Section title="Part V - Schedule 5 - Special Allowable Itemized Deductions">
				{specialFields("taxpayer")}
				{specialFields("spouse")}
			</Section>

			<Section title="Part V - Schedule 6 - Net Operating Loss Carry Over">
				{nolcoFields("taxpayer")}
				{nolcoFields("spouse")}
			</Section>

			<Section title="Part VI - Summary of Income Tax Due">
				{summaryFields("taxpayer")}
				{summaryFields("spouse")}
			</Section>

			<Section title="Part VII - Tax Credits / Payments">
				{creditFields("taxpayer")}
				{creditFields("spouse")}
			</Section>

			<Section title="Part VIII - Tax Relief Availment">
				{reliefFields("taxpayer")}
				{reliefFields("spouse")}
			</Section>

			<Section title="Part IX - Reconciliation of Net Income per Books">
				{reconciliationFields("taxpayer")}
				{reconciliationFields("spouse")}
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
							{editing ? "Edit" : "Create"} BIR Form No. 1701 - Annual Income Tax Return
						</DialogTitle>
						<DialogDescription>
							Every field follows the supplied four-page BIR form and is overlaid live on the fixed
							PDF.
						</DialogDescription>
					</DialogHeader>
					<div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 xl:grid-cols-[2fr_3fr]">
						<Card data-testid="bir-1701-form-panel" className="min-h-0 overflow-hidden py-0">
							<CardHeader className="border-b py-4">
								<CardTitle>BIR Form No. 1701 - Annual Income Tax Return</CardTitle>
								<CardDescription>
									Enter the return details and schedules to update the four-page PDF preview.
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
							data-testid="bir-1701-preview-panel"
							className="hidden min-h-0 overflow-hidden py-0 xl:flex xl:flex-col"
						>
							<CardHeader className="flex-row items-start justify-between border-b py-4">
								<div>
									<CardTitle>Fixed PDF Preview</CardTitle>
									<CardDescription>Values appear as a live, four-page PDF overlay.</CardDescription>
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
										title="BIR Form 1701 PDF preview"
										src={previewSource}
										className="h-full w-full rounded-lg border"
									/>
								)}
							</CardContent>
						</Card>
					</div>
					<DialogFooter className="bg-background border-t px-4 py-3">
						<a href={BIR_1701_TEMPLATE_URL} download>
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
							disabled={isSaving || readOnly || isGenerating || sourceLoading}
						>
							{isSaving ? "Saving..." : "Save Draft"}
						</Button>
						<Button
							type="button"
							onClick={() => {
								setCompletionAttempted(true)
								onDownload()
							}}
							disabled={isGenerating || isSaving || sourceLoading}
						>
							{isGenerating ? "Generating…" : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="h-[96vh] w-[96vw] max-w-none p-3 sm:max-w-none">
					<DialogHeader className="sr-only">
						<DialogTitle>BIR Form 1701 Fullscreen Preview</DialogTitle>
						<DialogDescription>Fullscreen PDF preview</DialogDescription>
					</DialogHeader>
					<iframe
						title="BIR Form 1701 fullscreen PDF preview"
						src={previewSource}
						className="h-full w-full rounded-lg border"
					/>
				</DialogContent>
			</Dialog>
		</>
	)
}
