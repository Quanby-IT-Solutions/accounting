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
	calculatePartyTax,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	validateBir1701AForm,
	type AtcCode,
	type Bir1701AFormData,
	type CreditsInput,
	type EightPercentIncomeInput,
	type GraduatedIncomeInput,
	type Party,
	type PayableInput,
	type PaymentRow,
} from "./1701a-model"
import { BIR_1701A_TEMPLATE_URL } from "./1701a-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1701AFormData
	onFormChange: (form: Bir1701AFormData) => void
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
		<div data-bir-1701a-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1701a-section={title}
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

export function Bir1701AFormModal({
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
	const errors = validateBir1701AForm(form)
	const taxpayer = calculatePartyTax(form, "taxpayer")
	const spouse = calculatePartyTax(form, "spouse")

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

	function setField<Key extends keyof Bir1701AFormData>(key: Key, value: Bir1701AFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setGraduated(party: Party, key: keyof GraduatedIncomeInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerGraduated" : "spouseGraduated"
		setField(field, { ...form[field], [key]: value })
	}

	function setEightPercent(party: Party, key: keyof EightPercentIncomeInput, value: string) {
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

	function partyIncomeFields(party: Party, rate: "graduated" | "eight-percent") {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const key = name.toLowerCase()
		if (rate === "graduated") {
			const input = party === "taxpayer" ? form.taxpayerGraduated : form.spouseGraduated
			const result = party === "taxpayer" ? taxpayer.graduated : spouse.graduated
			return (
				<Group title={name}>
					<Fields>
						{amount(
							`${key}-grad-sales`,
							`${name} - Sales / Revenues / Receipts / Fees at Graduated Rates`,
							input.sales,
							value => setGraduated(party, "sales", value)
						)}
						{amount(
							`${key}-grad-returns`,
							`${name} - Sales Returns, Allowances and Discounts at Graduated Rates`,
							input.returns,
							value => setGraduated(party, "returns", value)
						)}
						{computed(
							`${key}-grad-net-sales`,
							`${name} - Net Sales at Graduated Rates`,
							result.netSales
						)}
						{computed(`${key}-grad-osd`, `${name} - Optional Standard Deduction`, result.osd)}
						{computed(`${key}-grad-net-income`, `${name} - Net Income after OSD`, result.netIncome)}
						<TextControl
							id={`${key}-grad-other-1-description`}
							label={`${name} - Other Non-Operating Income 1 Description`}
							value={input.other1Description}
							onChange={value => setGraduated(party, "other1Description", value)}
						/>
						{amount(
							`${key}-grad-other-1-amount`,
							`${name} - Other Non-Operating Income 1 Amount`,
							input.other1Amount,
							value => setGraduated(party, "other1Amount", value)
						)}
						<TextControl
							id={`${key}-grad-other-2-description`}
							label={`${name} - Other Non-Operating Income 2 Description`}
							value={input.other2Description}
							onChange={value => setGraduated(party, "other2Description", value)}
						/>
						{amount(
							`${key}-grad-other-2-amount`,
							`${name} - Other Non-Operating Income 2 Amount`,
							input.other2Amount,
							value => setGraduated(party, "other2Amount", value)
						)}
						{amount(`${key}-grad-gpp`, `${name} - GPP Share`, input.gppShare, value =>
							setGraduated(party, "gppShare", value)
						)}
						{computed(
							`${key}-grad-total-other`,
							`${name} - Total Other Income at Graduated Rates`,
							result.totalOtherIncome
						)}
						{computed(
							`${key}-grad-taxable`,
							`${name} - Total Taxable Income at Graduated Rates`,
							result.totalTaxableIncome
						)}
						{computed(`${key}-grad-tax-due`, `${name} - Tax Due at Graduated Rates`, result.taxDue)}
					</Fields>
				</Group>
			)
		}

		const input = party === "taxpayer" ? form.taxpayerEightPercent : form.spouseEightPercent
		const result = party === "taxpayer" ? taxpayer.eightPercent : spouse.eightPercent
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${key}-eight-sales`,
						`${name} - Sales / Revenues / Receipts / Fees at 8% Rate`,
						input.sales,
						value => setEightPercent(party, "sales", value)
					)}
					{amount(
						`${key}-eight-returns`,
						`${name} - Sales Returns, Allowances and Discounts at 8% Rate`,
						input.returns,
						value => setEightPercent(party, "returns", value)
					)}
					{computed(`${key}-eight-net-sales`, `${name} - Net Sales at 8% Rate`, result.netSales)}
					<TextControl
						id={`${key}-eight-other-1-description`}
						label={`${name} - Other Non-Operating Income 1 Description at 8% Rate`}
						value={input.other1Description}
						onChange={value => setEightPercent(party, "other1Description", value)}
					/>
					{amount(
						`${key}-eight-other-1-amount`,
						`${name} - Other Non-Operating Income 1 Amount at 8% Rate`,
						input.other1Amount,
						value => setEightPercent(party, "other1Amount", value)
					)}
					<TextControl
						id={`${key}-eight-other-2-description`}
						label={`${name} - Other Non-Operating Income 2 Description at 8% Rate`}
						value={input.other2Description}
						onChange={value => setEightPercent(party, "other2Description", value)}
					/>
					{amount(
						`${key}-eight-other-2-amount`,
						`${name} - Other Non-Operating Income 2 Amount at 8% Rate`,
						input.other2Amount,
						value => setEightPercent(party, "other2Amount", value)
					)}
					{computed(
						`${key}-eight-total-other`,
						`${name} - Total Other Income at 8% Rate`,
						result.totalOtherIncome
					)}
					{computed(
						`${key}-eight-total-taxable`,
						`${name} - Total Taxable Income before Reduction at 8% Rate`,
						result.totalTaxableIncome
					)}
					{computed(
						`${key}-eight-reduction`,
						`${name} - Allowable 250,000 Reduction`,
						result.reduction
					)}
					{computed(
						`${key}-eight-taxable`,
						`${name} - Taxable Income at 8% Rate`,
						result.taxableIncome
					)}
					{computed(`${key}-eight-tax-due`, `${name} - Tax Due at 8% Rate`, result.taxDue)}
				</Fields>
			</Group>
		)
	}

	function creditFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const key = name.toLowerCase()
		const input = party === "taxpayer" ? form.taxpayerCredits : form.spouseCredits
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${key}-credits-prior`,
						`${name} - Prior Year's Excess Credits`,
						input.priorYearExcess,
						value => setCredits(party, "priorYearExcess", value)
					)}
					{amount(
						`${key}-credits-quarter-payments`,
						`${name} - First Three Quarters Tax Payments`,
						input.firstThreeQuarterPayments,
						value => setCredits(party, "firstThreeQuarterPayments", value)
					)}
					{amount(
						`${key}-credits-quarter-withheld`,
						`${name} - First Three Quarters Creditable Tax Withheld`,
						input.firstThreeQuarterWithheld,
						value => setCredits(party, "firstThreeQuarterWithheld", value)
					)}
					{amount(
						`${key}-credits-fourth-withheld`,
						`${name} - Fourth Quarter Creditable Tax Withheld`,
						input.fourthQuarterWithheld,
						value => setCredits(party, "fourthQuarterWithheld", value)
					)}
					{amount(
						`${key}-credits-previous`,
						`${name} - Tax Paid in Previously Filed Return`,
						input.previouslyFiled,
						value => setCredits(party, "previouslyFiled", value)
					)}
					{amount(
						`${key}-credits-foreign`,
						`${name} - Foreign Tax Credits`,
						input.foreignTaxCredits,
						value => setCredits(party, "foreignTaxCredits", value)
					)}
					<TextControl
						id={`${key}-credits-other-description`}
						label={`${name} - Other Tax Credits / Payments Description`}
						value={input.otherDescription}
						onChange={value => setCredits(party, "otherDescription", value)}
					/>
					{amount(
						`${key}-credits-other`,
						`${name} - Other Tax Credits / Payments`,
						input.otherAmount,
						value => setCredits(party, "otherAmount", value)
					)}
					{computed(
						`${key}-credits-total`,
						`${name} - Total Tax Credits / Payments`,
						result.totalCredits
					)}
					{computed(
						`${key}-credits-net`,
						`${name} - Net Tax Payable / Overpayment`,
						result.netTaxPayable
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
						id="bir-1701a-month"
						label="For the Year Month"
						value={form.filingMonth}
						onChange={value => setField("filingMonth", digitsOnly(value, 2))}
					/>
					<TextControl
						id="bir-1701a-year"
						label="For the Year"
						value={form.year}
						error={errors.year}
						onChange={value => setField("year", digitsOnly(value, 4))}
					/>
					<ChoiceGroup legend="Amended Return">
						<Choice
							id="bir-1701a-amended-yes"
							label="Amended Return - Yes"
							checked={form.amendedReturn === "yes"}
							onChange={() => setField("amendedReturn", "yes")}
						/>
						<Choice
							id="bir-1701a-amended-no"
							label="Amended Return - No"
							checked={form.amendedReturn === "no"}
							onChange={() => setField("amendedReturn", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Short Period Return">
						<Choice
							id="bir-1701a-short-yes"
							label="Short Period Return - Yes"
							checked={form.shortPeriodReturn === "yes"}
							onChange={() => setField("shortPeriodReturn", "yes")}
						/>
						<Choice
							id="bir-1701a-short-no"
							label="Short Period Return - No"
							checked={form.shortPeriodReturn === "no"}
							onChange={() => setField("shortPeriodReturn", "no")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part I - Background Information on Taxpayer / Filer">
				<Fields>
					<TextControl
						id="bir-1701a-tin"
						label="Taxpayer Identification Number"
						value={form.taxpayerTin}
						error={errors.taxpayerTin}
						onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="bir-1701a-rdo"
						label="Taxpayer RDO Code"
						value={form.taxpayerRdoCode}
						error={errors.taxpayerRdoCode}
						onChange={value => setField("taxpayerRdoCode", digitsOnly(value, 3))}
					/>
					<ChoiceGroup legend="Taxpayer Type">
						<Choice
							id="bir-1701a-type-business"
							label="Taxpayer Type - Single Proprietor"
							checked={form.taxpayerType === "single-proprietor"}
							onChange={() => setField("taxpayerType", "single-proprietor")}
						/>
						<Choice
							id="bir-1701a-type-professional"
							label="Taxpayer Type - Professional"
							checked={form.taxpayerType === "professional"}
							onChange={() => setField("taxpayerType", "professional")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Taxpayer ATC">
						{(["II012", "II014", "II015", "II017"] as AtcCode[]).map(code => (
							<Choice
								key={code}
								id={`bir-1701a-atc-${code}`}
								label={`Taxpayer ATC - ${code}`}
								checked={form.taxpayerAtc === code}
								onChange={() => setField("taxpayerAtc", code)}
							/>
						))}
					</ChoiceGroup>
					<TextControl
						id="bir-1701a-name"
						label="Taxpayer's Name"
						value={form.taxpayerName}
						onChange={value => setField("taxpayerName", value)}
					/>
					<TextControl
						id="bir-1701a-last-name"
						label="Taxpayer Last Name for Page 2"
						value={form.taxpayerLastName}
						onChange={value => setField("taxpayerLastName", value)}
					/>
					<TextControl
						id="bir-1701a-address"
						label="Registered Address"
						value={form.registeredAddress}
						onChange={value => setField("registeredAddress", value)}
					/>
					<TextControl
						id="bir-1701a-zip"
						label="ZIP Code"
						value={form.zipCode}
						error={errors.zipCode}
						onChange={value => setField("zipCode", digitsOnly(value, 4))}
					/>
					<TextControl
						id="bir-1701a-birth"
						label="Date of Birth"
						type="date"
						value={form.dateOfBirth}
						onChange={value => setField("dateOfBirth", value)}
					/>
					<TextControl
						id="bir-1701a-email"
						label="Taxpayer Email Address"
						type="email"
						value={form.emailAddress}
						onChange={value => setField("emailAddress", value)}
					/>
					<TextControl
						id="bir-1701a-citizenship"
						label="Taxpayer Citizenship"
						value={form.taxpayerCitizenship}
						onChange={value => setField("taxpayerCitizenship", value)}
					/>
					<ChoiceGroup legend="Claiming Foreign Tax Credits">
						<Choice
							id="bir-1701a-ftc-yes"
							label="Taxpayer Foreign Tax Credits - Yes"
							checked={form.taxpayerClaimsForeignTaxCredits === "yes"}
							onChange={() => setField("taxpayerClaimsForeignTaxCredits", "yes")}
						/>
						<Choice
							id="bir-1701a-ftc-no"
							label="Taxpayer Foreign Tax Credits - No"
							checked={form.taxpayerClaimsForeignTaxCredits === "no"}
							onChange={() => setField("taxpayerClaimsForeignTaxCredits", "no")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1701a-ftn"
						label="Taxpayer Foreign Tax Number"
						value={form.taxpayerForeignTaxNumber}
						onChange={value => setField("taxpayerForeignTaxNumber", value)}
					/>
					<TextControl
						id="bir-1701a-contact"
						label="Taxpayer Contact Number"
						value={form.taxpayerContactNumber}
						onChange={value => setField("taxpayerContactNumber", value)}
					/>
					<ChoiceGroup legend="Civil Status">
						{(["single", "married", "legally-separated", "widowed"] as const).map(status => (
							<Choice
								key={status}
								id={`bir-1701a-civil-${status}`}
								label={`Civil Status - ${
									status === "legally-separated"
										? "Legally Separated"
										: status[0]!.toUpperCase() + status.slice(1)
								}`}
								checked={form.civilStatus === status}
								onChange={() => setField("civilStatus", status)}
							/>
						))}
					</ChoiceGroup>
					<ChoiceGroup legend="Spouse Has Income">
						<Choice
							id="bir-1701a-spouse-income-yes"
							label="Spouse Has Income - Yes"
							checked={form.spouseHasIncome === "yes"}
							onChange={() => setField("spouseHasIncome", "yes")}
						/>
						<Choice
							id="bir-1701a-spouse-income-no"
							label="Spouse Has Income - No"
							checked={form.spouseHasIncome === "no"}
							onChange={() => setField("spouseHasIncome", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Filing Status">
						<Choice
							id="bir-1701a-filing-joint"
							label="Filing Status - Joint"
							checked={form.filingStatus === "joint"}
							onChange={() => setField("filingStatus", "joint")}
						/>
						<Choice
							id="bir-1701a-filing-separate"
							label="Filing Status - Separate"
							checked={form.filingStatus === "separate"}
							onChange={() => setField("filingStatus", "separate")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Taxpayer Tax Rate">
						<Choice
							id="bir-1701a-tax-rate-grad"
							label="Taxpayer Tax Rate - Graduated"
							checked={form.taxpayerTaxRate === "graduated"}
							onChange={() => setField("taxpayerTaxRate", "graduated")}
						/>
						<Choice
							id="bir-1701a-tax-rate-eight"
							label="Taxpayer Tax Rate - 8%"
							checked={form.taxpayerTaxRate === "eight-percent"}
							onChange={() => setField("taxpayerTaxRate", "eight-percent")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part II - Total Tax Payable">
				{(["taxpayer", "spouse"] as Party[]).map(party => {
					const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
					const key = name.toLowerCase()
					const result = party === "taxpayer" ? taxpayer : spouse
					const payable = party === "taxpayer" ? form.taxpayerPayable : form.spousePayable
					return (
						<Group title={name} key={party}>
							<Fields>
								{computed(`${key}-part2-tax-due`, `${name} - Tax Due`, result.selectedTaxDue)}
								{computed(
									`${key}-part2-credits`,
									`${name} - Total Tax Credits / Payments for Part II`,
									result.totalCredits
								)}
								{computed(
									`${key}-part2-net`,
									`${name} - Net Tax Payable / Overpayment for Part II`,
									result.netTaxPayable
								)}
								{amount(
									`${key}-payable-second`,
									`${name} - Second Installment`,
									payable.secondInstallment,
									value => setPayable(party, "secondInstallment", value)
								)}
								{computed(
									`${key}-part2-amount`,
									`${name} - Amount Tax Payable / Overpayment`,
									result.amountTaxPayable
								)}
								{amount(
									`${key}-payable-surcharge`,
									`${name} - Surcharge`,
									payable.surcharge,
									value => setPayable(party, "surcharge", value)
								)}
								{amount(`${key}-payable-interest`, `${name} - Interest`, payable.interest, value =>
									setPayable(party, "interest", value)
								)}
								{amount(
									`${key}-payable-compromise`,
									`${name} - Compromise`,
									payable.compromise,
									value => setPayable(party, "compromise", value)
								)}
								{computed(
									`${key}-part2-penalties`,
									`${name} - Total Penalties`,
									result.totalPenalties
								)}
								{computed(
									`${key}-part2-total`,
									`${name} - Total Amount Payable / Overpayment`,
									result.totalAmountPayable
								)}
							</Fields>
						</Group>
					)
				})}
				<TextControl
					id="bir-1701a-aggregate"
					label="Aggregate Amount Payable / Overpayment"
					value={formatWhole(calculateAggregatePayable(form))}
					readOnly
				/>
			</Section>

			<Section title="Overpayment and Signatory">
				<Fields>
					<ChoiceGroup legend="Overpayment Disposition">
						<Choice
							id="bir-1701a-refund"
							label="Overpayment - Refund"
							checked={form.overpaymentChoice === "refund"}
							onChange={() => setField("overpaymentChoice", "refund")}
						/>
						<Choice
							id="bir-1701a-tcc"
							label="Overpayment - Tax Credit Certificate"
							checked={form.overpaymentChoice === "tcc"}
							onChange={() => setField("overpaymentChoice", "tcc")}
						/>
						<Choice
							id="bir-1701a-carryover"
							label="Overpayment - Carry Over"
							checked={form.overpaymentChoice === "carryover"}
							onChange={() => setField("overpaymentChoice", "carryover")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1701a-signatory"
						label="Printed Name of Taxpayer / Authorized Representative"
						value={form.signatoryName}
						onChange={value => setField("signatoryName", value)}
					/>
					<TextControl
						id="bir-1701a-attachments"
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
									id={`bir-1701a-payment-${index}-bank`}
									label={`${paymentName} - Drawee Bank / Agency`}
									value={row.draweeBank}
									onChange={value => setPayment(index, "draweeBank", value)}
								/>
								<TextControl
									id={`bir-1701a-payment-${index}-number`}
									label={`${paymentName} - Number`}
									value={row.number}
									onChange={value => setPayment(index, "number", value)}
								/>
								<TextControl
									id={`bir-1701a-payment-${index}-date`}
									label={`${paymentName} - Date`}
									type="date"
									value={row.date}
									onChange={value => setPayment(index, "date", value)}
								/>
								{amount(
									`bir-1701a-payment-${index}-amount`,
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
							id="bir-1701a-other-particulars"
							label="Others - Particulars"
							value={form.otherPaymentParticulars}
							onChange={value => setField("otherPaymentParticulars", value)}
						/>
						<TextControl
							id="bir-1701a-other-bank"
							label="Others - Drawee Bank / Agency"
							value={form.otherPaymentDraweeBank}
							onChange={value => setField("otherPaymentDraweeBank", value)}
						/>
						<TextControl
							id="bir-1701a-other-number"
							label="Others - Number"
							value={form.otherPaymentNumber}
							onChange={value => setField("otherPaymentNumber", value)}
						/>
						<TextControl
							id="bir-1701a-other-date"
							label="Others - Date"
							type="date"
							value={form.otherPaymentDate}
							onChange={value => setField("otherPaymentDate", value)}
						/>
						{amount("bir-1701a-other-amount", "Others - Amount", form.otherPaymentAmount, value =>
							setField("otherPaymentAmount", value)
						)}
						<TextControl
							id="bir-1701a-machine"
							label="Machine Validation / Revenue Official Receipt Details"
							value={form.machineValidationDetails}
							onChange={value => setField("machineValidationDetails", value)}
						/>
						<TextControl
							id="bir-1701a-receiving"
							label="Receiving Office / AAB Receipt Details"
							value={form.receivingOfficeDetails}
							onChange={value => setField("receivingOfficeDetails", value)}
						/>
					</Fields>
				</Group>
			</Section>

			<Section title="Part IV.A - Graduated Income Tax Rates">
				{partyIncomeFields("taxpayer", "graduated")}
				{partyIncomeFields("spouse", "graduated")}
			</Section>

			<Section title="Part IV.B - 8% Income Tax Rate">
				{partyIncomeFields("taxpayer", "eight-percent")}
				{partyIncomeFields("spouse", "eight-percent")}
			</Section>

			<Section title="Part IV.C - Tax Credits / Payments">
				{creditFields("taxpayer")}
				{creditFields("spouse")}
			</Section>

			<Section title="Part V - Background Information on Spouse">
				<Fields>
					<TextControl
						id="bir-1701a-spouse-tin"
						label="Spouse TIN"
						value={form.spouseTin}
						onChange={value => setField("spouseTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="bir-1701a-spouse-rdo"
						label="Spouse RDO Code"
						value={form.spouseRdoCode}
						onChange={value => setField("spouseRdoCode", digitsOnly(value, 3))}
					/>
					<ChoiceGroup legend="Spouse Type">
						<Choice
							id="bir-1701a-spouse-type-business"
							label="Spouse Type - Single Proprietor"
							checked={form.spouseType === "single-proprietor"}
							onChange={() => setField("spouseType", "single-proprietor")}
						/>
						<Choice
							id="bir-1701a-spouse-type-professional"
							label="Spouse Type - Professional"
							checked={form.spouseType === "professional"}
							onChange={() => setField("spouseType", "professional")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Spouse ATC">
						{(["II012", "II014", "II015", "II017"] as AtcCode[]).map(code => (
							<Choice
								key={code}
								id={`bir-1701a-spouse-atc-${code}`}
								label={`Spouse ATC - ${code}`}
								checked={form.spouseAtc === code}
								onChange={() => setField("spouseAtc", code)}
							/>
						))}
					</ChoiceGroup>
					<TextControl
						id="bir-1701a-spouse-name"
						label="Spouse's Name"
						value={form.spouseName}
						onChange={value => setField("spouseName", value)}
					/>
					<TextControl
						id="bir-1701a-spouse-contact"
						label="Spouse Contact Number"
						value={form.spouseContactNumber}
						onChange={value => setField("spouseContactNumber", value)}
					/>
					<TextControl
						id="bir-1701a-spouse-citizenship"
						label="Spouse Citizenship"
						value={form.spouseCitizenship}
						onChange={value => setField("spouseCitizenship", value)}
					/>
					<ChoiceGroup legend="Spouse Foreign Tax Credits">
						<Choice
							id="bir-1701a-spouse-ftc-yes"
							label="Spouse Foreign Tax Credits - Yes"
							checked={form.spouseClaimsForeignTaxCredits === "yes"}
							onChange={() => setField("spouseClaimsForeignTaxCredits", "yes")}
						/>
						<Choice
							id="bir-1701a-spouse-ftc-no"
							label="Spouse Foreign Tax Credits - No"
							checked={form.spouseClaimsForeignTaxCredits === "no"}
							onChange={() => setField("spouseClaimsForeignTaxCredits", "no")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1701a-spouse-ftn"
						label="Spouse Foreign Tax Number"
						value={form.spouseForeignTaxNumber}
						onChange={value => setField("spouseForeignTaxNumber", value)}
					/>
					<ChoiceGroup legend="Spouse Tax Rate">
						<Choice
							id="bir-1701a-spouse-rate-grad"
							label="Spouse Tax Rate - Graduated"
							checked={form.spouseTaxRate === "graduated"}
							onChange={() => setField("spouseTaxRate", "graduated")}
						/>
						<Choice
							id="bir-1701a-spouse-rate-eight"
							label="Spouse Tax Rate - 8%"
							checked={form.spouseTaxRate === "eight-percent"}
							onChange={() => setField("spouseTaxRate", "eight-percent")}
						/>
					</ChoiceGroup>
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
							{editing ? "Edit" : "Create"} BIR Form No. 1701A - Annual Income Tax Return
						</DialogTitle>
						<DialogDescription>
							Every field follows the supplied two-page BIR form and is overlaid live on the fixed
							PDF.
						</DialogDescription>
					</DialogHeader>
					<div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 xl:grid-cols-[2fr_3fr]">
						<Card data-testid="bir-1701a-form-panel" className="min-h-0 overflow-hidden py-0">
							<CardHeader className="border-b py-4">
								<CardTitle>BIR Form No. 1701A - Annual Income Tax Return</CardTitle>
								<CardDescription>
									Enter the return details and schedules to update the PDF preview.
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
							data-testid="bir-1701a-preview-panel"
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
										title="BIR Form 1701A PDF preview"
										src={previewSource}
										className="h-full w-full rounded-lg border"
									/>
								)}
							</CardContent>
						</Card>
					</div>
					<DialogFooter className="bg-background border-t px-4 py-3">
						<a href={BIR_1701A_TEMPLATE_URL} download>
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
						<DialogTitle>BIR Form 1701A Fullscreen Preview</DialogTitle>
						<DialogDescription>Fullscreen PDF preview</DialogDescription>
					</DialogHeader>
					<iframe
						title="BIR Form 1701A fullscreen PDF preview"
						src={previewSource}
						className="h-full w-full rounded-lg border"
					/>
				</DialogContent>
			</Dialog>
		</>
	)
}
