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
	validateBir1701QForm,
	type AtcCode,
	type Bir1701QFormData,
	type CreditsInput,
	type EightPercentIncomeInput,
	type GraduatedIncomeInput,
	type Party,
	type PaymentRow,
	type PenaltiesInput,
	type SpouseInformation,
	type TaxpayerInformation,
} from "./1701q-model"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1701QFormData
	onFormChange: (form: Bir1701QFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	blankPreviewSource?: string
	onRetryPreview?: () => void
	returnPeriodContent?: ReactNode
	isPreparing?: boolean
	downloadDisabled?: boolean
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
		<div data-bir-1701q-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1701q-section={title}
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

export function Bir1701QFormModal({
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
	blankPreviewSource,
	onRetryPreview,
	returnPeriodContent,
	isPreparing = false,
	downloadDisabled = false,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1701QForm(form)
	const taxpayer = calculatePartyTax(form, "taxpayer")
	const spouse = calculatePartyTax(form, "spouse")

	useEffect(() => {
		if (!open) setFullscreen(false)
	}, [open])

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

	function setField<Key extends keyof Bir1701QFormData>(key: Key, value: Bir1701QFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setInformation(
		party: Party,
		key: keyof TaxpayerInformation | keyof SpouseInformation,
		value: string
	) {
		if (party === "taxpayer") {
			setField("taxpayer", { ...form.taxpayer, [key]: value } as TaxpayerInformation)
			return
		}
		setField("spouse", { ...form.spouse, [key]: value } as SpouseInformation)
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

	function setPenalties(party: Party, key: keyof PenaltiesInput, value: string) {
		const field = party === "taxpayer" ? "taxpayerPenalties" : "spousePenalties"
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

	function partyBackground(party: Party) {
		const taxpayerParty = party === "taxpayer"
		const name = taxpayerParty ? "Taxpayer" : "Spouse"
		const key = party
		const info = taxpayerParty ? form.taxpayer : form.spouse
		return (
			<>
				<Fields>
					<TextControl
						id={`${key}-tin`}
						label={taxpayerParty ? "Taxpayer Identification Number" : "Spouse TIN"}
						value={info.tin}
						onChange={value => setInformation(party, "tin", digitsOnly(value, 14))}
						error={taxpayerParty ? errors.taxpayerTin : errors.spouseTin}
					/>
					<TextControl
						id={`${key}-rdo`}
						label={`${name} RDO Code`}
						value={info.rdoCode}
						onChange={value => setInformation(party, "rdoCode", digitsOnly(value, 3))}
					/>
					<ChoiceGroup legend={`${name} Type`}>
						{(taxpayerParty
							? [
									["single-proprietor", "Single Proprietor"],
									["professional", "Professional"],
									["estate", "Estate"],
									["trust", "Trust"],
								]
							: [
									["single-proprietor", "Single Proprietor"],
									["professional", "Professional"],
									["compensation-earner", "Compensation Earner"],
								]
						).map(([value, label]) => (
							<Choice
								key={value}
								id={`${key}-type-${value}`}
								label={`${name} Type - ${label}`}
								checked={info.type === value}
								onChange={() => setInformation(party, "type", value!)}
							/>
						))}
					</ChoiceGroup>
					<ChoiceGroup legend={`${name} Alphanumeric Tax Code`}>
						{(["II011", "II012", "II013", "II014", "II015", "II016", "II017"] as AtcCode[]).map(
							atc => (
								<Choice
									key={atc}
									id={`${key}-atc-${atc}`}
									label={`${name} ATC - ${atc}`}
									checked={info.atc === atc}
									onChange={() => setInformation(party, "atc", atc)}
								/>
							)
						)}
					</ChoiceGroup>
					<TextControl
						id={`${key}-name`}
						label={`${name}'s Name`}
						value={info.name}
						onChange={value => setInformation(party, "name", value)}
						error={taxpayerParty ? errors.taxpayerName : errors.spouseName}
					/>
					<TextControl
						id={`${key}-citizenship`}
						label={`${name} Citizenship`}
						value={info.citizenship}
						onChange={value => setInformation(party, "citizenship", value)}
					/>
					<TextControl
						id={`${key}-foreign-tax`}
						label={`${name} Foreign Tax Number`}
						value={info.foreignTaxNumber}
						onChange={value => setInformation(party, "foreignTaxNumber", value)}
					/>
					<ChoiceGroup legend={`${name} Claiming Foreign Tax Credits`}>
						<Choice
							id={`${key}-foreign-yes`}
							label={`${name} Foreign Tax Credits - Yes`}
							checked={info.claimsForeignTaxCredits === "yes"}
							onChange={() => setInformation(party, "claimsForeignTaxCredits", "yes")}
						/>
						<Choice
							id={`${key}-foreign-no`}
							label={`${name} Foreign Tax Credits - No`}
							checked={info.claimsForeignTaxCredits === "no"}
							onChange={() => setInformation(party, "claimsForeignTaxCredits", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend={`${name} Tax Rate`}>
						<Choice
							id={`${key}-rate-graduated`}
							label={`${name} Tax Rate - Graduated`}
							checked={info.taxRate === "graduated"}
							onChange={() => setInformation(party, "taxRate", "graduated")}
						/>
						<Choice
							id={`${key}-rate-eight`}
							label={`${name} Tax Rate - 8%`}
							checked={info.taxRate === "eight-percent"}
							onChange={() => setInformation(party, "taxRate", "eight-percent")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend={`${name} Method of Deduction`}>
						<Choice
							id={`${key}-deduction-itemized`}
							label={`${name} Deduction - Itemized`}
							checked={info.deductionMethod === "itemized"}
							onChange={() => setInformation(party, "deductionMethod", "itemized")}
						/>
						<Choice
							id={`${key}-deduction-osd`}
							label={`${name} Deduction - OSD`}
							checked={info.deductionMethod === "osd"}
							onChange={() => setInformation(party, "deductionMethod", "osd")}
						/>
					</ChoiceGroup>
				</Fields>
				{taxpayerParty ? (
					<Fields>
						<TextControl
							id="taxpayer-address"
							label="Registered Address"
							value={form.taxpayer.registeredAddress}
							onChange={value => setInformation("taxpayer", "registeredAddress", value)}
							error={errors.registeredAddress}
						/>
						<TextControl
							id="taxpayer-zip"
							label="ZIP Code"
							value={form.taxpayer.zipCode}
							onChange={value => setInformation("taxpayer", "zipCode", digitsOnly(value, 4))}
						/>
						<TextControl
							id="taxpayer-birth"
							label="Taxpayer Date of Birth"
							value={form.taxpayer.dateOfBirth}
							onChange={value => setInformation("taxpayer", "dateOfBirth", value)}
							type="date"
						/>
						<TextControl
							id="taxpayer-email"
							label="Taxpayer Email Address"
							value={form.taxpayer.emailAddress}
							onChange={value => setInformation("taxpayer", "emailAddress", value)}
							type="email"
						/>
					</Fields>
				) : null}
			</>
		)
	}

	function graduatedFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerGraduated : form.spouseGraduated
		const result = party === "taxpayer" ? taxpayer.graduated : spouse.graduated
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${party}-grad-sales`,
						`${name} - Sales / Revenues / Receipts / Fees at Graduated Rates`,
						input.sales,
						value => setGraduated(party, "sales", value)
					)}
					{amount(
						`${party}-grad-cost`,
						`${name} - Cost of Sales / Services`,
						input.costOfSales,
						value => setGraduated(party, "costOfSales", value)
					)}
					{computed(
						`${party}-grad-gross`,
						`${name} - Gross Income / Loss from Operations`,
						result.grossIncome
					)}
					{amount(
						`${party}-grad-itemized`,
						`${name} - Total Allowable Itemized Deductions`,
						input.itemizedDeductions,
						value => setGraduated(party, "itemizedDeductions", value)
					)}
					{computed(`${party}-grad-osd`, `${name} - Optional Standard Deduction`, result.osd)}
					{computed(
						`${party}-grad-net`,
						`${name} - Net Income / Loss This Quarter`,
						result.netIncome
					)}
					{amount(
						`${party}-grad-previous`,
						`${name} - Taxable Income / Loss Previous Quarters`,
						input.previousQuarterTaxableIncome,
						value => setGraduated(party, "previousQuarterTaxableIncome", value)
					)}
					<TextControl
						id={`${party}-grad-non-operating-description`}
						label={`${name} - Non-Operating Income Description`}
						value={input.nonOperatingDescription}
						onChange={value => setGraduated(party, "nonOperatingDescription", value)}
					/>
					{amount(
						`${party}-grad-non-operating`,
						`${name} - Non-Operating Income`,
						input.nonOperatingIncome,
						value => setGraduated(party, "nonOperatingIncome", value)
					)}
					{amount(`${party}-grad-gpp`, `${name} - GPP Share`, input.gppShare, value =>
						setGraduated(party, "gppShare", value)
					)}
					{computed(
						`${party}-grad-total`,
						`${name} - Total Taxable Income / Loss to Date`,
						result.totalTaxableIncome
					)}
					{computed(`${party}-grad-tax`, `${name} - Tax Due at Graduated Rates`, result.taxDue)}
				</Fields>
			</Group>
		)
	}

	function eightPercentFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerEightPercent : form.spouseEightPercent
		const result = party === "taxpayer" ? taxpayer.eightPercent : spouse.eightPercent
		return (
			<Group title={name}>
				<Fields>
					{amount(
						`${party}-eight-sales`,
						`${name} - Sales / Revenues / Receipts / Fees at 8% Rate`,
						input.sales,
						value => setEightPercent(party, "sales", value)
					)}
					<TextControl
						id={`${party}-eight-non-operating-description`}
						label={`${name} - Non-Operating Income Description at 8% Rate`}
						value={input.nonOperatingDescription}
						onChange={value => setEightPercent(party, "nonOperatingDescription", value)}
					/>
					{amount(
						`${party}-eight-non-operating`,
						`${name} - Non-Operating Income at 8% Rate`,
						input.nonOperatingIncome,
						value => setEightPercent(party, "nonOperatingIncome", value)
					)}
					{computed(
						`${party}-eight-current`,
						`${name} - Total Income for the Quarter at 8% Rate`,
						result.currentQuarterIncome
					)}
					{amount(
						`${party}-eight-previous`,
						`${name} - Previous Quarter Taxable Income at 8% Rate`,
						input.previousQuarterTaxableIncome,
						value => setEightPercent(party, "previousQuarterTaxableIncome", value)
					)}
					{computed(
						`${party}-eight-cumulative`,
						`${name} - Cumulative Taxable Income`,
						result.cumulativeTaxableIncome
					)}
					{amount(
						`${party}-eight-reduction`,
						`${name} - Allowable Reduction at 8% Rate`,
						input.allowableReduction,
						value => setEightPercent(party, "allowableReduction", value)
					)}
					{computed(
						`${party}-eight-taxable`,
						`${name} - Taxable Income at 8% Rate`,
						result.taxableIncome
					)}
					{computed(`${party}-eight-tax`, `${name} - Tax Due at 8% Rate`, result.taxDue)}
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
			["previousQuarterPayments", "Tax Payments for Previous Quarters"],
			["previousQuarterWithheld", "Creditable Tax Withheld for Previous Quarters"],
			["currentQuarterWithheld", "Creditable Tax Withheld per BIR Form No. 2307"],
			["previouslyFiled", "Tax Paid in Previously Filed Return"],
			["foreignTaxCredits", "Foreign Tax Credits"],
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
						id={`${party}-credits-other-description`}
						label={`${name} - Other Tax Credits / Payments Description`}
						value={input.otherDescription}
						onChange={value => setCredits(party, "otherDescription", value)}
					/>
					{computed(
						`${party}-credits-total`,
						`${name} - Total Tax Credits / Payments`,
						result.totalCredits
					)}
					{computed(
						`${party}-tax-payable`,
						`${name} - Tax Payable / Overpayment`,
						result.taxPayable
					)}
				</Fields>
			</Group>
		)
	}

	function penaltyFields(party: Party) {
		const name = party === "taxpayer" ? "Taxpayer" : "Spouse"
		const input = party === "taxpayer" ? form.taxpayerPenalties : form.spousePenalties
		const result = party === "taxpayer" ? taxpayer : spouse
		return (
			<Group title={name}>
				<Fields>
					{amount(`${party}-surcharge`, `${name} - Surcharge`, input.surcharge, value =>
						setPenalties(party, "surcharge", value)
					)}
					{amount(`${party}-interest`, `${name} - Interest`, input.interest, value =>
						setPenalties(party, "interest", value)
					)}
					{amount(`${party}-compromise`, `${name} - Compromise`, input.compromise, value =>
						setPenalties(party, "compromise", value)
					)}
					{computed(
						`${party}-penalties-total`,
						`Schedule V.D ${name} Penalties Total`,
						result.totalPenalties
					)}
					{computed(
						`${party}-amount-total`,
						`Schedule V.D ${name} Net Amount`,
						result.totalAmountPayable
					)}
				</Fields>
			</Group>
		)
	}

	const editor = (
		<div className="space-y-6">
			<Section title="Return Details">
				<Fields>
					{!returnPeriodContent && (
						<TextControl
							id="1701q-year"
							label="For the Year"
							value={form.year}
							onChange={value => setField("year", digitsOnly(value, 4))}
							error={errors.year}
						/>
					)}
					<TextControl
						id="1701q-attachments"
						label="Number of Sheets Attached"
						value={form.numberOfAttachments}
						onChange={value => setField("numberOfAttachments", digitsOnly(value, 2))}
					/>
					{!returnPeriodContent && (
						<ChoiceGroup legend="Quarter">
							{(["first", "second", "third"] as const).map(quarter => (
								<Choice
									key={quarter}
									id={`1701q-quarter-${quarter}`}
									label={`Quarter - ${quarter[0]!.toUpperCase()}${quarter.slice(1)}`}
									checked={form.quarter === quarter}
									onChange={() => setField("quarter", quarter)}
								/>
							))}
						</ChoiceGroup>
					)}
					<ChoiceGroup legend="Amended Return">
						<Choice
							id="1701q-amended-yes"
							label="Amended Return - Yes"
							checked={form.amendedReturn === "yes"}
							onChange={() => setField("amendedReturn", "yes")}
						/>
						<Choice
							id="1701q-amended-no"
							label="Amended Return - No"
							checked={form.amendedReturn === "no"}
							onChange={() => setField("amendedReturn", "no")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part I - Background Information on Taxpayer / Filer">
				{partyBackground("taxpayer")}
			</Section>

			<Section title="Part II - Background Information on Spouse">
				{partyBackground("spouse")}
			</Section>

			<Section title="Part III - Total Tax Payable">
				<Fields>
					{computed("taxpayer-tax-due", "Taxpayer - Tax Due", taxpayer.selectedTaxDue)}
					{computed("spouse-tax-due", "Spouse - Tax Due", spouse.selectedTaxDue)}
					{computed(
						"taxpayer-part-three-credits",
						"Taxpayer - Less Tax Credits / Payments",
						taxpayer.totalCredits
					)}
					{computed(
						"spouse-part-three-credits",
						"Spouse - Less Tax Credits / Payments",
						spouse.totalCredits
					)}
					{computed(
						"taxpayer-part-three-payable",
						"Taxpayer - Tax Payable / Overpayment from Part III",
						taxpayer.taxPayable
					)}
					{computed(
						"spouse-part-three-payable",
						"Spouse - Tax Payable / Overpayment from Part III",
						spouse.taxPayable
					)}
					{computed(
						"taxpayer-part-three-penalties",
						"Taxpayer - Total Penalties from Part III",
						taxpayer.totalPenalties
					)}
					{computed(
						"spouse-part-three-penalties",
						"Spouse - Total Penalties from Part III",
						spouse.totalPenalties
					)}
					{computed(
						"taxpayer-part-three-total",
						"Taxpayer - Total Amount Payable / Overpayment",
						taxpayer.totalAmountPayable
					)}
					{computed(
						"spouse-part-three-total",
						"Spouse - Total Amount Payable / Overpayment",
						spouse.totalAmountPayable
					)}
					{computed(
						"1701q-aggregate",
						"Aggregate Amount Payable / Overpayment",
						calculateAggregatePayable(form)
					)}
					<TextControl
						id="1701q-signatory"
						label="Printed Name of Taxpayer / Authorized Representative"
						value={form.signatoryName}
						onChange={value => setField("signatoryName", value)}
						error={errors.signatoryName}
					/>
					<TextControl
						id="1701q-authorized-tin"
						label="Authorized Representative TIN"
						value={form.authorizedRepresentativeTin}
						onChange={value => setField("authorizedRepresentativeTin", digitsOnly(value, 14))}
					/>
				</Fields>
			</Section>

			<Section title="Part IV - Details of Payment">
				{form.paymentRows.map((row, index) => {
					const printedName = ["Cash / Bank Debit Memo", "Check", "Tax Debit Memo", "Others"][
						index
					]!
					return (
						<Group key={printedName} title={printedName}>
							<Fields>
								<TextControl
									id={`1701q-payment-${index}-particulars`}
									label={`${printedName} - Particulars`}
									value={row.particulars}
									onChange={value => setPayment(index, "particulars", value)}
									error={errors[`paymentRows[${index}].particulars`]}
								/>
								<TextControl
									id={`1701q-payment-${index}-bank`}
									label={`${printedName} - Drawee Bank / Agency`}
									value={row.draweeBank}
									onChange={value => setPayment(index, "draweeBank", value)}
									error={errors[`paymentRows[${index}].draweeBank`]}
								/>
								<TextControl
									id={`1701q-payment-${index}-number`}
									label={`${printedName} - Number`}
									value={row.number}
									onChange={value => setPayment(index, "number", value)}
									error={errors[`paymentRows[${index}].number`]}
								/>
								<TextControl
									id={`1701q-payment-${index}-date`}
									label={`${printedName} - Date`}
									value={row.date}
									onChange={value => setPayment(index, "date", value)}
									type="date"
									error={errors[`paymentRows[${index}].date`]}
								/>
								{amount(
									`1701q-payment-${index}-amount`,
									`${printedName} - Amount`,
									row.amount,
									value => setPayment(index, "amount", value)
								)}
							</Fields>
						</Group>
					)
				})}
				<Fields>
					<TextControl
						id="1701q-machine-validation"
						label="Machine Validation / Revenue Official Receipt Details"
						value={form.machineValidationDetails}
						onChange={value => setField("machineValidationDetails", value)}
					/>
					<TextControl
						id="1701q-receiving-office"
						label="Receiving Office / AAB Details"
						value={form.receivingOfficeDetails}
						onChange={value => setField("receivingOfficeDetails", value)}
					/>
				</Fields>
			</Section>

			<Section title="Part V.A - Graduated Income Tax Rate">
				{graduatedFields("taxpayer")}
				{graduatedFields("spouse")}
			</Section>

			<Section title="Part V.B - 8% Income Tax Rate">
				{eightPercentFields("taxpayer")}
				{eightPercentFields("spouse")}
			</Section>

			<Section title="Part V.C - Tax Credits / Payments">
				{creditFields("taxpayer")}
				{creditFields("spouse")}
			</Section>

			<Section title="Part V.D - Penalties">
				{penaltyFields("taxpayer")}
				{penaltyFields("spouse")}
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
							{editing ? "Edit" : "Create"} BIR Form No. 1701Q - Quarterly Income Tax Return
						</DialogTitle>
						<DialogDescription>
							Choose the return period, review the filing deadline, and complete the two-page form.
						</DialogDescription>
					</DialogHeader>
					<div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden p-4 xl:grid-cols-[2fr_3fr]">
						<Card data-testid="bir-1701q-form-panel" className="min-h-0 overflow-hidden py-0">
							<CardHeader className="border-b py-4">
								<CardTitle>BIR Form No. 1701Q</CardTitle>
								<CardDescription>
									Quarterly Income Tax Return for Individuals, Estates and Trusts.
								</CardDescription>
							</CardHeader>
							<CardContent
								ref={setScrollAreaRef}
								className="h-full overflow-y-auto px-4 pt-5 pb-32"
							>
								{returnPeriodContent}
								<BirValidationSummary data={form} errors={errors} />
								<fieldset disabled={isSaving || readOnly || isPreparing}>{editor}</fieldset>
							</CardContent>
						</Card>
						<Card
							data-testid="bir-1701q-preview-panel"
							className="flex min-h-0 flex-col overflow-hidden py-0"
						>
							<CardHeader className="border-b py-4">
								<div className="flex items-start justify-between gap-3">
									<div>
										<CardTitle>PDF Preview</CardTitle>
										<CardDescription>
											Values appear as a live, static two-page PDF overlay.
										</CardDescription>
									</div>
									<Button type="button" variant="outline" onClick={() => setFullscreen(true)}>
										Fullscreen
									</Button>
								</div>
							</CardHeader>
							<CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
								{previewError && (
									<div
										role="alert"
										className="border-destructive/50 bg-destructive/5 text-destructive mb-3 rounded-lg border p-4 text-sm"
									>
										{previewError}
									</div>
								)}
								{onRetryPreview && (
									<Button type="button" variant="outline" className="mb-3" onClick={onRetryPreview}>
										Reload PDF preview
									</Button>
								)}
								{previewSource ? (
									<iframe
										title="BIR Form 1701Q PDF preview"
										src={previewSource}
										className="min-h-0 w-full flex-1 rounded-md border"
									/>
								) : (
									<div
										role="status"
										className="text-muted-foreground flex h-full items-center justify-center text-sm"
									>
										{previewError
											? "Reload the template to restore the PDF preview."
											: "Loading the PDF template…"}
									</div>
								)}
							</CardContent>
						</Card>
					</div>
					<DialogFooter className="bg-background border-t px-4 py-3">
						<a
							href={blankPreviewSource || undefined}
							download="bir-form-1701q-blank.pdf"
							aria-disabled={!blankPreviewSource}
						>
							<Button type="button" variant="outline" disabled={!blankPreviewSource}>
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
							disabled={isSaving || readOnly || isGenerating || isPreparing}
						>
							{isSaving ? "Saving..." : "Save Draft"}
						</Button>
						<Button
							type="button"
							onClick={onDownload}
							disabled={isGenerating || isSaving || isPreparing || downloadDisabled}
						>
							{isGenerating ? "Generating..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={open && fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[96vh] w-[96vw] max-w-none flex-col gap-3 p-4 sm:max-w-[96vw]">
					<DialogHeader>
						<DialogTitle>BIR Form 1701Q - Fullscreen PDF Preview</DialogTitle>
						<DialogDescription>Two-page live preview of the official template.</DialogDescription>
					</DialogHeader>
					{previewSource ? (
						<iframe
							title="BIR Form 1701Q fullscreen PDF preview"
							src={previewSource}
							className="min-h-0 w-full flex-1 rounded-md border"
						/>
					) : null}
				</DialogContent>
			</Dialog>
		</>
	)
}
