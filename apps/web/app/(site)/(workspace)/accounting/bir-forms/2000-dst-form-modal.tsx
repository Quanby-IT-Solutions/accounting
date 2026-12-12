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
import { BirValidationSummary } from "@/features/bir-compliance/components/bir-validation-summary"
import { normalizeBirRate } from "@/features/bir-compliance/lib/tax-arithmetic"

import {
	calculateBir2000Dst,
	calculateDstScheduleLine,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir2000DstForm,
	type Bir2000DstFormData,
	type LooseStampRow,
	type PaymentRow,
	type ReceiptRow,
	type Signatory,
	type TaxDueRow,
} from "./2000-dst-model"
import { BIR_2000_DST_TEMPLATE_URL } from "./2000-dst-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir2000DstFormData
	onFormChange: (form: Bir2000DstFormData) => void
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
	type?: "date" | "email" | "text"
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

function Fields({ children }: { children: ReactNode }) {
	return (
		<div data-bir-2000-dst-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-2000-dst-section={title}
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

function TaxDueFields({
	row,
	index,
	onChange,
}: {
	row: TaxDueRow
	index: number
	onChange: (patch: Partial<TaxDueRow>) => void
}) {
	const prefix = `dst-tax-row-${index}`
	const calculation = row.calculation ?? "manual"
	const taxDue = calculateDstScheduleLine(row)
	return (
		<Fields>
			<Control
				id={`${prefix}-atc`}
				label="ATC"
				value={row.atc}
				onChange={atc => onChange({ atc })}
			/>
			<div className="space-y-1.5">
				<Label htmlFor={`${prefix}-method`}>Calculation</Label>
				<select
					id={`${prefix}-method`}
					className="bg-background block h-8 w-full rounded-lg border px-2"
					value={calculation}
					onChange={event =>
						onChange({ calculation: event.target.value as TaxDueRow["calculation"] })
					}
				>
					<option value="manual">Assessed amount</option>
					<option value="percentage">Percentage of tax base</option>
					<option value="per_unit">Per commenced unit</option>
				</select>
			</div>
			<Control
				id={`${prefix}-taxBase`}
				label="Tax base"
				value={row.taxBase}
				onChange={taxBase => onChange({ taxBase: normalizeAmount(taxBase) })}
			/>
			{calculation === "per_unit" ? (
				<>
					<Control
						id={`${prefix}-taxUnit`}
						label="Size of one unit"
						value={row.taxUnit ?? ""}
						onChange={taxUnit => onChange({ taxUnit: normalizeAmount(taxUnit) })}
					/>
					<Control
						id={`${prefix}-unitTaxAmount`}
						label="Tax per unit (PHP)"
						value={row.unitTaxAmount ?? ""}
						onChange={unitTaxAmount => onChange({ unitTaxAmount: normalizeAmount(unitTaxAmount) })}
					/>
				</>
			) : (
				<Control
					id={`${prefix}-taxRate`}
					label="Tax rate (%)"
					value={row.taxRate}
					onChange={taxRate => onChange({ taxRate: normalizeBirRate(taxRate) })}
				/>
			)}
			<Control
				id={`${prefix}-taxDue`}
				label="Tax due (PHP)"
				value={calculation === "manual" ? row.taxDue : (taxDue?.toFixed(2) ?? "")}
				readOnly={calculation !== "manual"}
				onChange={taxDue => onChange({ taxDue: normalizeAmount(taxDue) })}
			/>
		</Fields>
	)
}

export function Bir2000DstFormModal({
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
	const computed = calculateBir2000Dst(form)
	const errors = validateBir2000DstForm(form)

	function setField<Key extends keyof Bir2000DstFormData>(
		key: Key,
		value: Bir2000DstFormData[Key]
	) {
		onFormChange({ ...form, [key]: value })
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

	function setTaxDue(index: number, patch: Partial<TaxDueRow>) {
		setField(
			"taxDueRows",
			form.taxDueRows.map((row, candidate) => {
				if (candidate !== index) return row
				const next = { ...row, ...patch }
				if (next.calculation && next.calculation !== "manual") {
					next.taxDue = calculateDstScheduleLine(next)?.toFixed(2) ?? ""
				}
				return next
			})
		)
	}

	function setReceipt(
		field: "constructiveAffixtureRows" | "dstPaymentRows",
		index: number,
		key: keyof ReceiptRow,
		value: string
	) {
		setField(
			field,
			form[field].map((row, candidate) => (candidate === index ? { ...row, [key]: value } : row))
		)
	}

	function setLooseStamp(index: number, key: keyof LooseStampRow, value: string) {
		setField(
			"looseStampRows",
			form.looseStampRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function result(id: string, label: string, value: number) {
		return <Control id={id} label={label} value={formatMoney(value)} readOnly />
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
						{editing ? "Edit" : "Create"} BIR Form No. 2000 - Monthly Documentary Stamp Tax
						Declaration/Return
					</DialogTitle>
					<DialogDescription>
						Every page 1 field and all four page 2 schedules update on the fixed January 2018
						template.
					</DialogDescription>
				</DialogHeader>

				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]">
					<Card data-testid="bir-2000-dst-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 2000</CardTitle>
							<CardDescription>
								Enter monthly DST details in the printed form order.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<BirValidationSummary data={form} errors={errors} />
							<fieldset disabled={isSaving || readOnly} className="space-y-6">
								<Section title="Return Details">
									<Fields>
										<Control
											id="dst-month"
											label="For the Month Of"
											type="date"
											value={form.monthOf}
											onChange={value => setField("monthOf", value)}
											error={errors.monthOf}
										/>
										<Control
											id="dst-sheets"
											label="Manually attached sheets"
											value={form.numberOfSheets}
											onChange={value => setField("numberOfSheets", digitsOnly(value, 2))}
										/>
										<Group title="Amended Return">
											<div className="flex gap-4">
												{(["yes", "no"] as const).map(value => (
													<Choice
														key={value}
														id={`dst-amended-${value}`}
														label={value === "yes" ? "Yes" : "No"}
														checked={form.amendedReturn === value}
														onChange={() => setField("amendedReturn", value)}
													/>
												))}
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Part I - Background Information">
									<Fields>
										<Control
											id="dst-tin"
											label="Taxpayer Identification Number"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<Control
											id="dst-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<Control
											id="dst-name"
											label="Taxpayer's Name"
											value={form.taxpayerName}
											onChange={value => setField("taxpayerName", value)}
											error={errors.taxpayerName}
										/>
										<Control
											id="dst-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
										/>
										<Control
											id="dst-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
											error={errors.zipCode}
										/>
										<Control
											id="dst-contact"
											label="Contact Number"
											value={form.contactNumber}
											onChange={value => setField("contactNumber", value)}
											error={errors.contactNumber}
										/>
										<Control
											id="dst-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
											error={errors.emailAddress}
										/>
									</Fields>
								</Section>

								<Section title="Other Party and Mode of Affixture">
									<Fields>
										<Group title="Other Party to the Transaction">
											<div className="flex flex-wrap gap-4">
												{(
													[
														["creditor", "Creditor / Mortgagor"],
														["debtor", "Debtor / Mortgagee"],
														["none", "None"],
													] as const
												).map(([value, label]) => (
													<Choice
														key={value}
														id={`dst-party-${value}`}
														label={label}
														checked={form.otherPartyType === value}
														onChange={() => setField("otherPartyType", value)}
													/>
												))}
											</div>
										</Group>
										<Group title="Mode of Affixture">
											<div className="flex flex-wrap gap-4">
												{(
													[
														["edst", "eDST System"],
														["constructive", "Constructive Affixture"],
														["loose", "Loose Stamps"],
													] as const
												).map(([value, label]) => (
													<Choice
														key={value}
														id={`dst-affixture-${value}`}
														label={label}
														checked={form.affixtureMode === value}
														onChange={() => setField("affixtureMode", value)}
													/>
												))}
											</div>
										</Group>
										<Control
											id="dst-party-name"
											label="Other Party Name"
											value={form.otherPartyName}
											onChange={value => setField("otherPartyName", value)}
										/>
										<Control
											id="dst-party-tin"
											label="Other Party TIN"
											value={form.otherPartyTin}
											onChange={value => setField("otherPartyTin", digitsOnly(value, 14))}
										/>
									</Fields>
								</Section>

								<Section title="Part II - Computation of Payable">
									<Fields>
										{result("dst-tax-due", "14 Tax Due for the Month", computed.taxDueForMonth)}
										<Control
											id="dst-carryover"
											label="15A Balance Carried Over"
											value={form.balanceCarriedOver}
											onChange={value => setField("balanceCarriedOver", normalizeAmount(value))}
										/>
										{result(
											"dst-constructive-total",
											"15B Constructive Affixture Payments",
											computed.constructiveAffixturePayments
										)}
										{result("dst-advance-total", "15C Advance Payments", computed.advancePayments)}
										{result("dst-deductions", "15D Total Deductions", computed.totalDeductions)}
										{result("dst-net-tax", "16 Net Tax Payable", computed.netTaxPayable)}
										{(["surcharge", "interest", "compromise"] as const).map((key, index) => (
											<Control
												key={key}
												id={`dst-${key}`}
												label={`17${String.fromCharCode(65 + index)} ${key[0]!.toUpperCase()}${key.slice(1)}`}
												value={form[key]}
												onChange={value => setField(key, normalizeAmount(value))}
											/>
										))}
										{result("dst-penalties", "17D Total Penalties", computed.totalPenalties)}
										{result("dst-payable", "18 Total Amount Payable", computed.totalAmountPayable)}
										{result(
											"dst-loose-total",
											"19 Loose Documentary Stamps Sold",
											computed.looseStampRemittance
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
														id={`dst-${party}-${key}`}
														label={
															key === "tin" ? "TIN" : `${key[0]!.toUpperCase()}${key.slice(1)}`
														}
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
											id="dst-agent-accreditation"
											label="Tax Agent Accreditation / Attorney's Roll No."
											value={form.taxAgentAccreditationNo}
											onChange={value => setField("taxAgentAccreditationNo", value)}
										/>
										<Control
											id="dst-agent-issued"
											label="Date of Issue"
											type="date"
											value={form.accreditationDateIssued}
											onChange={value => setField("accreditationDateIssued", value)}
										/>
										<Control
											id="dst-agent-expiry"
											label="Date of Expiry"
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
															id={`dst-payment-${index}-${key}`}
															label={key.replaceAll(/([A-Z])/g, " $1")}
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
											id="dst-machine-validation"
											label="Machine Validation / Revenue Receipt Details"
											value={form.machineValidationDetails}
											onChange={value => setField("machineValidationDetails", value)}
										/>
										<Control
											id="dst-receiving-office"
											label="Receiving Office / AAB Details"
											value={form.receivingOfficeDetails}
											onChange={value => setField("receivingOfficeDetails", value)}
										/>
									</Fields>
								</Section>

								<Section title="Schedule 1 - Taxes Due for the Month">
									<p className="text-muted-foreground text-sm">
										Use the calculation and rate applicable to each instrument and its ATC. Enter
										the assessed amount for calculations involving other rules.
									</p>
									{form.taxDueRows.map((row, index) => (
										<Group key={index} title={`Tax Due Row ${index + 1}`}>
											<TaxDueFields
												row={row}
												index={index}
												onChange={patch => setTaxDue(index, patch)}
											/>
											{index >= 3 ? (
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() =>
														setField(
															"taxDueRows",
															form.taxDueRows.filter((_, candidate) => candidate !== index)
														)
													}
												>
													Remove row
												</Button>
											) : null}
										</Group>
									))}
									<Button
										type="button"
										variant="outline"
										onClick={() =>
											setField("taxDueRows", [
												...form.taxDueRows,
												{ atc: "", taxBase: "", taxRate: "", taxDue: "" },
											])
										}
									>
										Add tax due row
									</Button>
									<Fields>
										{result("dst-schedule-1-total", "Total Tax Due", computed.taxDueForMonth)}
									</Fields>
								</Section>

								{(
									[
										[
											"constructiveAffixtureRows",
											"Schedule 2 - Constructive Affixture",
											"Constructive Affixture",
										],
										["dstPaymentRows", "Schedule 3 - DST Payments and Purchases", "DST Payment"],
									] as const
								).map(([field, title, rowTitle]) => (
									<Section key={field} title={title}>
										{form[field].map((row, index) => (
											<Group key={index} title={`${rowTitle} ${index + 1}`}>
												<Fields>
													{(["date", "reference", "amount"] as const).map(key => (
														<Control
															key={key}
															id={`dst-${field}-${index}-${key}`}
															label={key === "reference" ? "Receipt / Reference No." : key}
															type={key === "date" ? "date" : "text"}
															value={row[key]}
															onChange={value =>
																setReceipt(
																	field,
																	index,
																	key,
																	key === "amount" ? normalizeAmount(value) : value
																)
															}
														/>
													))}
												</Fields>
											</Group>
										))}
										<Fields>
											{result(
												`dst-${field}-total`,
												"Total Payments",
												field === "constructiveAffixtureRows"
													? computed.constructiveAffixturePayments
													: computed.advancePayments
											)}
										</Fields>
									</Section>
								))}

								<Section title="Schedule 4 - Loose Documentary Stamps">
									{form.looseStampRows.map((row, index) => (
										<Group key={index} title={`Loose Stamp Remittance ${index + 1}`}>
											<Fields>
												{(
													[
														"rcoCode",
														"remittanceDate",
														"authorizedAgentBank",
														"amountRemitted",
														"inclusiveFrom",
														"inclusiveTo",
													] as const
												).map(key => (
													<Control
														key={key}
														id={`dst-loose-${index}-${key}`}
														label={key.replaceAll(/([A-Z])/g, " $1")}
														type={key === "remittanceDate" ? "date" : "text"}
														value={row[key]}
														onChange={value =>
															setLooseStamp(
																index,
																key,
																key === "amountRemitted" ? normalizeAmount(value) : value
															)
														}
													/>
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										{result(
											"dst-schedule-4-total",
											"Total Remittance",
											computed.looseStampRemittance
										)}
									</Fields>
								</Section>
							</fieldset>
						</CardContent>
					</Card>

					<Card
						data-testid="bir-2000-dst-preview-panel"
						className="h-fit min-w-0 xl:sticky xl:top-0"
					>
						<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
							<div>
								<CardTitle>Fixed PDF Preview</CardTitle>
								<CardDescription>
									The supplied two-page template updates live without editable PDF widgets.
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
									title="BIR Form 2000-DST PDF preview"
									src={previewSource}
									className="h-[calc(92vh-15rem)] min-h-[680px] w-full rounded-md border"
								/>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="bg-background border-t px-6 py-4">
					<a href={BIR_2000_DST_TEMPLATE_URL} download>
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
