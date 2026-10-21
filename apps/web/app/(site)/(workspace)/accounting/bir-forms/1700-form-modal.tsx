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
	calculateScheduleTotals,
	calculateTotalPayments,
	digitsOnly,
	formatWhole,
	normalizeWholeAmount,
	validateBir1700Form,
	type Bir1700FormData,
	type EmployerRow,
	type PayableInput,
	type PaymentRow,
	type TaxPartyInput,
} from "./1700-model"
import { BIR_1700_TEMPLATE_URL } from "./1700-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1700FormData
	onFormChange: (form: Bir1700FormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
	readOnly?: boolean
	type?: "date" | "email" | "text"
}

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	inputMode,
	readOnly,
	type = "text",
}: TextControlProps) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode={inputMode}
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
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				id={id}
				aria-label={label}
				checked={checked}
				onCheckedChange={() => onChange()}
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
			<div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">{children}</div>
		</fieldset>
	)
}

function Fields({ children }: { children: ReactNode }) {
	return (
		<div data-bir-1700-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1700-section={title}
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

function amountControl(
	id: string,
	label: string,
	value: string,
	onChange: (value: string) => void
) {
	return (
		<TextControl
			id={id}
			label={label}
			value={value}
			inputMode="decimal"
			onChange={next => onChange(normalizeWholeAmount(next))}
		/>
	)
}

export function Bir1700FormModal({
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
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1700Form(form)
	const taxpayer = calculatePartyTax(form, "taxpayer")
	const spouse = calculatePartyTax(form, "spouse")
	const taxpayerSchedule = calculateScheduleTotals(form, "taxpayer")
	const spouseSchedule = calculateScheduleTotals(form, "spouse")

	useEffect(() => {
		if (!open) return
		const frame = window.requestAnimationFrame(() => {
			if (scrollAreaRef.current) scrollAreaRef.current.scrollTop = 0
		})
		return () => window.cancelAnimationFrame(frame)
	}, [open])

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1700FormData>(key: Key, value: Bir1700FormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setTax(owner: "taxpayer" | "spouse", key: keyof TaxPartyInput, value: string) {
		const field = owner === "taxpayer" ? "taxpayerTax" : "spouseTax"
		setField(field, { ...form[field], [key]: value })
	}

	function setPayable(owner: "taxpayer" | "spouse", key: keyof PayableInput, value: string) {
		const field = owner === "taxpayer" ? "taxpayerPayable" : "spousePayable"
		setField(field, { ...form[field], [key]: value })
	}

	function setPayment(index: number, key: keyof PaymentRow, value: string) {
		setField(
			"paymentRows",
			form.paymentRows.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setEmployer(index: number, key: keyof EmployerRow, value: string) {
		setField(
			"employers",
			form.employers.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function computed(id: string, label: string, value: number) {
		return <TextControl id={id} label={label} value={formatWhole(value)} readOnly />
	}

	const fieldContent = (
		<div className="space-y-6">
			<Section title="Return Details">
				<Fields>
					<TextControl
						id="bir-1700-year"
						label="For the Year"
						value={form.year}
						error={errors.year}
						inputMode="numeric"
						onChange={value => setField("year", digitsOnly(value, 4))}
					/>
					<TextControl
						id="bir-1700-atc"
						label="Alphanumeric Tax Code"
						value={form.atc}
						onChange={value => setField("atc", value.toUpperCase())}
					/>
					<ChoiceGroup legend="Amended Return">
						<Choice
							id="bir-1700-amended-no"
							label="Amended Return - No"
							checked={form.amendedReturn === "no"}
							onChange={() => setField("amendedReturn", "no")}
						/>
						<Choice
							id="bir-1700-amended-yes"
							label="Amended Return - Yes"
							checked={form.amendedReturn === "yes"}
							onChange={() => setField("amendedReturn", "yes")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part I - Background Information on Taxpayer / Filer">
				<Fields>
					<TextControl
						id="bir-1700-taxpayer-tin"
						label="Taxpayer Identification Number"
						value={form.taxpayerTin}
						error={errors.taxpayerTin}
						inputMode="numeric"
						onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="bir-1700-taxpayer-rdo"
						label="Taxpayer RDO Code"
						value={form.taxpayerRdoCode}
						error={errors.taxpayerRdoCode}
						inputMode="numeric"
						onChange={value => setField("taxpayerRdoCode", digitsOnly(value, 3))}
					/>
					<ChoiceGroup legend="Taxpayer Type">
						<Choice
							id="bir-1700-taxpayer-employee"
							label="Taxpayer Type - Employee"
							checked={form.taxpayerType === "employee"}
							onChange={() => setField("taxpayerType", "employee")}
						/>
						<Choice
							id="bir-1700-taxpayer-nranetb"
							label="Taxpayer Type - NRANETB"
							checked={form.taxpayerType === "nranetb"}
							onChange={() => setField("taxpayerType", "nranetb")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1700-taxpayer-name"
						label="Taxpayer's Name"
						value={form.taxpayerName}
						onChange={value => setField("taxpayerName", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-taxpayer-last-name"
						label="Taxpayer Last Name (Page 2)"
						value={form.taxpayerLastName}
						onChange={value => setField("taxpayerLastName", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-address"
						label="Registered Address"
						value={form.registeredAddress}
						onChange={value => setField("registeredAddress", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-zip"
						label="ZIP Code"
						value={form.zipCode}
						error={errors.zipCode}
						inputMode="numeric"
						onChange={value => setField("zipCode", digitsOnly(value, 4))}
					/>
					<TextControl
						id="bir-1700-dob"
						label="Date of Birth"
						value={form.dateOfBirth}
						type="date"
						onChange={value => setField("dateOfBirth", value)}
					/>
					<TextControl
						id="bir-1700-email"
						label="Taxpayer Email Address"
						value={form.emailAddress}
						type="email"
						inputMode="email"
						onChange={value => setField("emailAddress", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-citizenship"
						label="Taxpayer Citizenship"
						value={form.taxpayerCitizenship}
						onChange={value => setField("taxpayerCitizenship", value.toUpperCase())}
					/>
					<ChoiceGroup legend="Taxpayer Foreign Tax Credits">
						<Choice
							id="bir-1700-taxpayer-ftc-no"
							label="Taxpayer Foreign Tax Credits - No"
							checked={form.taxpayerClaimsForeignTaxCredits === "no"}
							onChange={() => setField("taxpayerClaimsForeignTaxCredits", "no")}
						/>
						<Choice
							id="bir-1700-taxpayer-ftc-yes"
							label="Taxpayer Foreign Tax Credits - Yes"
							checked={form.taxpayerClaimsForeignTaxCredits === "yes"}
							onChange={() => setField("taxpayerClaimsForeignTaxCredits", "yes")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1700-taxpayer-ftn"
						label="Taxpayer Foreign Tax Number"
						value={form.taxpayerForeignTaxNumber}
						onChange={value => setField("taxpayerForeignTaxNumber", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-taxpayer-contact"
						label="Taxpayer Contact Number"
						value={form.taxpayerContactNumber}
						inputMode="tel"
						onChange={value => setField("taxpayerContactNumber", digitsOnly(value, 15))}
					/>
					<ChoiceGroup legend="Civil Status">
						{[
							["married", "Married"],
							["single", "Single"],
							["legally-separated", "Legally Separated"],
							["widowed", "Widow / Widower"],
						].map(([value, label]) => (
							<Choice
								key={value}
								id={`bir-1700-civil-${value}`}
								label={`Civil Status - ${label}`}
								checked={form.civilStatus === value}
								onChange={() => setField("civilStatus", value as Bir1700FormData["civilStatus"])}
							/>
						))}
					</ChoiceGroup>
					<ChoiceGroup legend="Spouse Has Income">
						<Choice
							id="bir-1700-spouse-income-yes"
							label="Spouse Has Income - Yes"
							checked={form.spouseHasIncome === "yes"}
							onChange={() => setField("spouseHasIncome", "yes")}
						/>
						<Choice
							id="bir-1700-spouse-income-no"
							label="Spouse Has Income - No"
							checked={form.spouseHasIncome === "no"}
							onChange={() => setField("spouseHasIncome", "no")}
						/>
					</ChoiceGroup>
					<ChoiceGroup legend="Filing Status">
						<Choice
							id="bir-1700-filing-joint"
							label="Filing Status - Joint"
							checked={form.filingStatus === "joint"}
							onChange={() => setField("filingStatus", "joint")}
						/>
						<Choice
							id="bir-1700-filing-separate"
							label="Filing Status - Separate"
							checked={form.filingStatus === "separate"}
							onChange={() => setField("filingStatus", "separate")}
						/>
					</ChoiceGroup>
				</Fields>
			</Section>

			<Section title="Part II - Background Information on Spouse">
				<Fields>
					<TextControl
						id="bir-1700-spouse-tin"
						label="Spouse TIN"
						value={form.spouseTin}
						error={errors.spouseTin}
						inputMode="numeric"
						onChange={value => setField("spouseTin", digitsOnly(value, 14))}
					/>
					<TextControl
						id="bir-1700-spouse-rdo"
						label="Spouse RDO Code"
						value={form.spouseRdoCode}
						error={errors.spouseRdoCode}
						inputMode="numeric"
						onChange={value => setField("spouseRdoCode", digitsOnly(value, 3))}
					/>
					<ChoiceGroup legend="Spouse Type">
						<Choice
							id="bir-1700-spouse-employee"
							label="Spouse Type - Employee"
							checked={form.spouseType === "employee"}
							onChange={() => setField("spouseType", "employee")}
						/>
						<Choice
							id="bir-1700-spouse-nranetb"
							label="Spouse Type - NRANETB"
							checked={form.spouseType === "nranetb"}
							onChange={() => setField("spouseType", "nranetb")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1700-spouse-name"
						label="Spouse's Name"
						value={form.spouseName}
						onChange={value => setField("spouseName", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-spouse-contact"
						label="Spouse Contact Number"
						value={form.spouseContactNumber}
						inputMode="tel"
						onChange={value => setField("spouseContactNumber", digitsOnly(value, 15))}
					/>
					<TextControl
						id="bir-1700-spouse-citizenship"
						label="Spouse Citizenship"
						value={form.spouseCitizenship}
						onChange={value => setField("spouseCitizenship", value.toUpperCase())}
					/>
					<ChoiceGroup legend="Spouse Foreign Tax Credits">
						<Choice
							id="bir-1700-spouse-ftc-no"
							label="Spouse Foreign Tax Credits - No"
							checked={form.spouseClaimsForeignTaxCredits === "no"}
							onChange={() => setField("spouseClaimsForeignTaxCredits", "no")}
						/>
						<Choice
							id="bir-1700-spouse-ftc-yes"
							label="Spouse Foreign Tax Credits - Yes"
							checked={form.spouseClaimsForeignTaxCredits === "yes"}
							onChange={() => setField("spouseClaimsForeignTaxCredits", "yes")}
						/>
					</ChoiceGroup>
					<TextControl
						id="bir-1700-spouse-ftn"
						label="Spouse Foreign Tax Number"
						value={form.spouseForeignTaxNumber}
						onChange={value => setField("spouseForeignTaxNumber", value.toUpperCase())}
					/>
				</Fields>
			</Section>

			<Section title="Part III - Total Tax Payable">
				{(["taxpayer", "spouse"] as const).map(owner => {
					const title = owner === "taxpayer" ? "Taxpayer" : "Spouse"
					const values = owner === "taxpayer" ? taxpayer : spouse
					return (
						<Group key={owner} title={title}>
							<Fields>
								{computed(`bir-1700-${owner}-tax-due`, `${title} - Tax Due`, values.selectedTaxDue)}
								{computed(
									`bir-1700-${owner}-credits`,
									`${title} - Total Tax Credits`,
									values.totalTaxCredits
								)}
								{computed(
									`bir-1700-${owner}-net`,
									`${title} - Net Tax Payable / Overpayment (Part III)`,
									values.netTaxPayable
								)}
								{amountControl(
									`bir-1700-${owner}-second`,
									`${title} - Second Installment`,
									form[`${owner}Payable`].secondInstallment,
									value => setPayable(owner, "secondInstallment", value)
								)}
								{computed(
									`bir-1700-${owner}-amount-payable`,
									`${title} - Amount of Tax Payable`,
									values.amountTaxPayable
								)}
								{amountControl(
									`bir-1700-${owner}-surcharge`,
									`${title} - Surcharge`,
									form[`${owner}Payable`].surcharge,
									value => setPayable(owner, "surcharge", value)
								)}
								{amountControl(
									`bir-1700-${owner}-interest`,
									`${title} - Interest`,
									form[`${owner}Payable`].interest,
									value => setPayable(owner, "interest", value)
								)}
								{amountControl(
									`bir-1700-${owner}-compromise`,
									`${title} - Compromise`,
									form[`${owner}Payable`].compromise,
									value => setPayable(owner, "compromise", value)
								)}
								{computed(
									`bir-1700-${owner}-penalties`,
									`${title} - Total Penalties`,
									values.totalPenalties
								)}
								{computed(
									`bir-1700-${owner}-total`,
									`${title} - Total Amount Payable`,
									values.totalAmountPayable
								)}
							</Fields>
						</Group>
					)
				})}
				<Fields>
					{computed(
						"bir-1700-aggregate-payable",
						"Aggregate Amount Payable",
						calculateAggregatePayable(form)
					)}
				</Fields>
			</Section>

			<Section title="Signatory and Attachments">
				<Fields>
					<TextControl
						id="bir-1700-signatory"
						label="Printed Name of Taxpayer / Authorized Representative"
						value={form.signatoryName}
						onChange={value => setField("signatoryName", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-attachments"
						label="Number of Attachments"
						value={form.numberOfAttachments}
						inputMode="numeric"
						onChange={value => setField("numberOfAttachments", digitsOnly(value, 3))}
					/>
				</Fields>
			</Section>

			<Section title="Part IV - Details of Payment">
				{form.paymentRows.slice(0, 3).map((row, index) => {
					const title =
						(["Cash / Bank Debit Memo", "Check", "Tax Debit Memo"] as const)[index] ?? "Payment"
					return (
						<Group key={title} title={title}>
							<Fields>
								<TextControl
									id={`bir-1700-payment-${index}-bank`}
									label={`${title} - Drawee Bank / Agency`}
									value={row.draweeBank}
									onChange={value => setPayment(index, "draweeBank", value.toUpperCase())}
								/>
								<TextControl
									id={`bir-1700-payment-${index}-number`}
									label={`${title} - Number`}
									value={row.number}
									onChange={value => setPayment(index, "number", value.toUpperCase())}
								/>
								<TextControl
									id={`bir-1700-payment-${index}-date`}
									label={`${title} - Date`}
									value={row.date}
									type="date"
									onChange={value => setPayment(index, "date", value)}
								/>
								{amountControl(
									`bir-1700-payment-${index}-amount`,
									`${title} - Amount`,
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
							id="bir-1700-other-particulars"
							label="Others - Particulars"
							value={form.otherPaymentParticulars}
							onChange={value => setField("otherPaymentParticulars", value.toUpperCase())}
						/>
						<TextControl
							id="bir-1700-other-number"
							label="Others - Reference Number"
							value={form.paymentRows[3]?.number ?? ""}
							onChange={value => setPayment(3, "number", value.toUpperCase())}
						/>
						<TextControl
							id="bir-1700-other-date"
							label="Others - Date"
							value={form.paymentRows[3]?.date ?? ""}
							type="date"
							onChange={value => setPayment(3, "date", value)}
						/>
						{amountControl(
							"bir-1700-other-amount",
							"Others - Amount",
							form.paymentRows[3]?.amount ?? "",
							value => setPayment(3, "amount", value)
						)}
					</Fields>
				</Group>
				<Fields>
					{computed(
						"bir-1700-total-payments",
						"Total Payment Details",
						calculateTotalPayments(form)
					)}
					<TextControl
						id="bir-1700-machine-validation"
						label="Machine Validation / Revenue Official Receipt Details"
						value={form.machineValidationDetails}
						onChange={value => setField("machineValidationDetails", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-receiving-office"
						label="Receiving Office and Date"
						value={form.receivingOfficeDetails}
						onChange={value => setField("receivingOfficeDetails", value.toUpperCase())}
					/>
				</Fields>
			</Section>

			<Section title="Part V.A - Subject to Graduated Rates">
				{(["taxpayer", "spouse"] as const).map(owner => {
					const title = owner === "taxpayer" ? "Taxpayer" : "Spouse"
					const values = owner === "taxpayer" ? taxpayer : spouse
					const inputs = owner === "taxpayer" ? form.taxpayerTax : form.spouseTax
					return (
						<Group key={owner} title={title}>
							<Fields>
								{computed(
									`bir-1700-${owner}-gross-regular`,
									`Schedule 1 - ${title} Gross Compensation at Regular Rates`,
									values.grossRegular
								)}
								{amountControl(
									`bir-1700-${owner}-non-tax-regular`,
									`${title} - Non-Taxable / Exempt Compensation at Regular Rates`,
									inputs.nonTaxableRegular,
									value => setTax(owner, "nonTaxableRegular", value)
								)}
								{computed(
									`bir-1700-${owner}-taxable-regular`,
									`${title} - Taxable Compensation at Regular Rates`,
									values.taxableRegular
								)}
								{amountControl(
									`bir-1700-${owner}-other-regular`,
									`${title} - Other Taxable Income at Regular Rates`,
									inputs.otherTaxableRegular,
									value => setTax(owner, "otherTaxableRegular", value)
								)}
								{computed(
									`bir-1700-${owner}-total-regular`,
									`${title} - Total Taxable Income at Regular Rates`,
									values.totalTaxableRegular
								)}
								{computed(
									`bir-1700-${owner}-tax-due-regular`,
									`${title} - Tax Due at Regular Rates`,
									values.taxDueRegular
								)}
							</Fields>
						</Group>
					)
				})}
				<Fields>
					<TextControl
						id="bir-1700-other-regular-description"
						label="Other Taxable Non-Business Income Description"
						value={form.otherTaxableRegularDescription}
						onChange={value => setField("otherTaxableRegularDescription", value.toUpperCase())}
					/>
				</Fields>
			</Section>

			<Section title="Part V.B - Subject to 25% Flat Rate for NRANETB">
				{(["taxpayer", "spouse"] as const).map(owner => {
					const title = owner === "taxpayer" ? "Taxpayer" : "Spouse"
					const values = owner === "taxpayer" ? taxpayer : spouse
					const inputs = owner === "taxpayer" ? form.taxpayerTax : form.spouseTax
					return (
						<Group key={owner} title={title}>
							<Fields>
								{computed(
									`bir-1700-${owner}-gross-flat`,
									`Schedule 1 - ${title} Gross Compensation at 25% Flat Rate`,
									values.grossFlat
								)}
								{amountControl(
									`bir-1700-${owner}-non-tax-flat`,
									`${title} - Non-Taxable / Exempt Compensation at 25% Flat Rate`,
									inputs.nonTaxableFlat,
									value => setTax(owner, "nonTaxableFlat", value)
								)}
								{computed(
									`bir-1700-${owner}-taxable-flat`,
									`${title} - Taxable Compensation at 25% Flat Rate`,
									values.taxableFlat
								)}
								{amountControl(
									`bir-1700-${owner}-other-flat`,
									`${title} - Other Taxable Income at 25% Flat Rate`,
									inputs.otherTaxableFlat,
									value => setTax(owner, "otherTaxableFlat", value)
								)}
								{computed(
									`bir-1700-${owner}-total-flat`,
									`${title} - Total Taxable Income at 25% Flat Rate`,
									values.totalTaxableFlat
								)}
								{computed(
									`bir-1700-${owner}-tax-due-flat`,
									`${title} - Tax Due at 25% Flat Rate`,
									values.taxDueFlat
								)}
							</Fields>
						</Group>
					)
				})}
				<Fields>
					<TextControl
						id="bir-1700-non-tax-flat-description"
						label="Non-Taxable / Exempt Compensation Description"
						value={form.nonTaxableFlatDescription}
						onChange={value => setField("nonTaxableFlatDescription", value.toUpperCase())}
					/>
					<TextControl
						id="bir-1700-other-flat-description"
						label="Other Taxable Income at 25% Flat Rate Description"
						value={form.otherTaxableFlatDescription}
						onChange={value => setField("otherTaxableFlatDescription", value.toUpperCase())}
					/>
				</Fields>
			</Section>

			<Section title="Part V.C - Tax Credits / Payments">
				{(["taxpayer", "spouse"] as const).map(owner => {
					const title = owner === "taxpayer" ? "Taxpayer" : "Spouse"
					const values = owner === "taxpayer" ? taxpayer : spouse
					const inputs = owner === "taxpayer" ? form.taxpayerTax : form.spouseTax
					return (
						<Group key={owner} title={title}>
							<Fields>
								{computed(
									`bir-1700-${owner}-withheld`,
									`${title} - Tax Withheld per Schedule 1`,
									values.taxWithheld
								)}
								{amountControl(
									`bir-1700-${owner}-previously-paid`,
									`${title} - Tax Paid in Previously Filed Return`,
									inputs.taxPaidPreviously,
									value => setTax(owner, "taxPaidPreviously", value)
								)}
								{amountControl(
									`bir-1700-${owner}-foreign-credit`,
									`${title} - Foreign Tax Credits`,
									inputs.foreignTaxCredits,
									value => setTax(owner, "foreignTaxCredits", value)
								)}
								{amountControl(
									`bir-1700-${owner}-other-credit`,
									`${title} - Other Tax Credits / Payments`,
									inputs.otherTaxCredits,
									value => setTax(owner, "otherTaxCredits", value)
								)}
								{computed(
									`bir-1700-${owner}-total-credits`,
									`${title} - Total Tax Credits / Payments`,
									values.totalTaxCredits
								)}
								{computed(
									`bir-1700-${owner}-net-tax`,
									`${title} - Net Tax Payable / Overpayment`,
									values.netTaxPayable
								)}
							</Fields>
						</Group>
					)
				})}
				<Fields>
					<TextControl
						id="bir-1700-other-credit-description"
						label="Other Tax Credits / Payments Description"
						value={form.otherTaxCreditsDescription}
						onChange={value => setField("otherTaxCreditsDescription", value.toUpperCase())}
					/>
				</Fields>
			</Section>

			<Section title="Part VI - Schedule 1 - Gross Compensation Income and Tax Withheld">
				{form.employers.map((row, index) => (
					<Group key={`employer-${index + 1}`} title={`Employer ${index + 1}`}>
						<Fields>
							<ChoiceGroup legend={`Employer ${index + 1} Owner`}>
								<Choice
									id={`bir-1700-employer-${index}-taxpayer`}
									label={`Employer ${index + 1} - Taxpayer`}
									checked={row.owner === "taxpayer"}
									onChange={() => setEmployer(index, "owner", "taxpayer")}
								/>
								<Choice
									id={`bir-1700-employer-${index}-spouse`}
									label={`Employer ${index + 1} - Spouse`}
									checked={row.owner === "spouse"}
									onChange={() => setEmployer(index, "owner", "spouse")}
								/>
							</ChoiceGroup>
							<TextControl
								id={`bir-1700-employer-${index}-name`}
								label={`Employer ${index + 1} - Name of Employer`}
								value={row.name}
								onChange={value => setEmployer(index, "name", value.toUpperCase())}
							/>
							<TextControl
								id={`bir-1700-employer-${index}-tin`}
								label={`Employer ${index + 1} - Employer TIN`}
								value={row.tin}
								inputMode="numeric"
								onChange={value => setEmployer(index, "tin", digitsOnly(value, 14))}
							/>
							{amountControl(
								`bir-1700-employer-${index}-regular`,
								`Employer ${index + 1} - Compensation Subject to Regular Rates`,
								row.compensationRegular,
								value => setEmployer(index, "compensationRegular", value)
							)}
							{amountControl(
								`bir-1700-employer-${index}-flat`,
								`Employer ${index + 1} - Compensation Subject to 25% Flat Rate`,
								row.compensationFlat,
								value => setEmployer(index, "compensationFlat", value)
							)}
							{amountControl(
								`bir-1700-employer-${index}-withheld`,
								`Employer ${index + 1} - Tax Withheld`,
								row.taxWithheld,
								value => setEmployer(index, "taxWithheld", value)
							)}
						</Fields>
					</Group>
				))}
				<Group title="Schedule 1 Totals">
					<Fields>
						{computed(
							"bir-1700-schedule-taxpayer-regular",
							"Schedule 1 - Taxpayer Total Compensation at Regular Rates",
							taxpayerSchedule.grossRegular
						)}
						{computed(
							"bir-1700-schedule-spouse-regular",
							"Schedule 1 - Spouse Total Compensation at Regular Rates",
							spouseSchedule.grossRegular
						)}
						{computed(
							"bir-1700-schedule-taxpayer-flat",
							"Schedule 1 - Taxpayer Total Compensation at 25% Flat Rate",
							taxpayerSchedule.grossFlat
						)}
						{computed(
							"bir-1700-schedule-spouse-flat",
							"Schedule 1 - Spouse Total Compensation at 25% Flat Rate",
							spouseSchedule.grossFlat
						)}
						{computed(
							"bir-1700-schedule-taxpayer-withheld",
							"Schedule 1 - Taxpayer Total Tax Withheld",
							taxpayerSchedule.taxWithheld
						)}
						{computed(
							"bir-1700-schedule-spouse-withheld",
							"Schedule 1 - Spouse Total Tax Withheld",
							spouseSchedule.taxWithheld
						)}
					</Fields>
				</Group>
			</Section>
		</div>
	)

	const previewCard = (
		<Card data-testid="bir-1700-preview-panel" className="flex h-full min-h-0 flex-col">
			<CardHeader className="flex-row items-start justify-between gap-4 pb-3">
				<div>
					<CardTitle className="text-base">Fixed PDF Preview</CardTitle>
					<CardDescription>
						The supplied two-page BIR template is flattened. Values appear as a live PDF overlay.
					</CardDescription>
				</div>
				<Button type="button" variant="outline" size="sm" onClick={() => setFullscreen(true)}>
					Fullscreen
				</Button>
			</CardHeader>
			<CardContent className="min-h-0 flex-1">
				<BirValidationSummary data={form} errors={errors} />
				{previewError ? (
					<div role="alert" className="text-destructive rounded-md border p-4 text-sm">
						{previewError}
					</div>
				) : (
					<iframe
						title="BIR Form 1700 PDF preview"
						src={previewSource || BIR_1700_TEMPLATE_URL}
						className="h-full min-h-[640px] w-full rounded-md border"
					/>
				)}
			</CardContent>
		</Card>
	)

	return (
		<>
			<Dialog open={open} onOpenChange={value => !isSaving && onOpenChange(value)}>
				<DialogContent
					showCloseButton={!isSaving}
					initialFocus={initialFocusRef}
					className="flex h-[94vh] max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]"
				>
					<DialogHeader className="border-b px-6 py-4">
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1700 - Annual Income Tax Return
						</DialogTitle>
						<DialogDescription id="bir-1700-description">
							Enter each field in printed order. Changes are overlaid onto both pages of the fixed
							BIR PDF preview.
						</DialogDescription>
						<span ref={initialFocusRef} tabIndex={-1} className="sr-only">
							BIR Form 1700 editor opened
						</span>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
					>
						<Card data-testid="bir-1700-form-panel" className="h-fit">
							<CardHeader>
								<CardTitle className="text-base">
									BIR Form No. 1700 - Annual Income Tax Return
								</CardTitle>
								<CardDescription>
									All fields mirror the supplied two-page January 2018 ENCS template.
								</CardDescription>
							</CardHeader>
							<CardContent>
								<fieldset disabled={isSaving || readOnly}>{fieldContent}</fieldset>
							</CardContent>
						</Card>
						<div className="min-h-[720px] xl:sticky xl:top-0 xl:h-[calc(94vh-10rem)]">
							{previewCard}
						</div>
					</div>

					<DialogFooter className="bg-background border-t px-6 py-3">
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								const link = document.createElement("a")
								link.href = BIR_1700_TEMPLATE_URL
								link.download = "bir-form-1700-blank.pdf"
								link.click()
							}}
						>
							Download Blank PDF
						</Button>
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
							{isGenerating ? "Generating..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="h-[96vh] w-[96vw] max-w-[96vw] p-3 sm:max-w-[96vw]">
					<DialogHeader className="sr-only">
						<DialogTitle>BIR Form 1700 PDF Preview</DialogTitle>
						<DialogDescription>Fullscreen preview of the populated BIR form.</DialogDescription>
					</DialogHeader>
					<iframe
						title="Fullscreen BIR Form 1700 PDF preview"
						src={previewSource || BIR_1700_TEMPLATE_URL}
						className="h-full w-full rounded-md border"
					/>
				</DialogContent>
			</Dialog>
		</>
	)
}
