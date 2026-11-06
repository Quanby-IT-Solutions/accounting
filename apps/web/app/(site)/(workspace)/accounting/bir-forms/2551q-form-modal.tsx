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
	calculateBir2551Q,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	validateBir2551QForm,
	type Bir2551QFormData,
	type PaymentRow,
	type PercentageTaxRow,
	type Signatory,
} from "./2551q-model"
import { BIR_2551Q_TEMPLATE_URL } from "./2551q-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir2551QFormData
	onFormChange: (form: Bir2551QFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	downloadDisabled?: boolean
	readOnly?: boolean
	sourceGenerated?: boolean
	preparationControls?: ReactNode
	preparationRequired?: boolean
	isPreparing?: boolean
	onRetryPreview?: () => void
	blankPreviewSource?: string
	previewSource: string
	previewError: string | null
}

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
		<div data-bir-2551q-fields-grid className="grid gap-4 sm:grid-cols-2">
			{children}
		</div>
	)
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-2551q-section={title}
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

export function Bir2551QFormModal({
	open,
	editing,
	form,
	onFormChange,
	onOpenChange,
	onSave,
	onDownload,
	isGenerating,
	isSaving = false,
	downloadDisabled = false,
	readOnly = false,
	sourceGenerated = false,
	preparationControls,
	preparationRequired = false,
	isPreparing = false,
	onRetryPreview,
	blankPreviewSource,
	previewSource,
	previewError,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const computed = calculateBir2551Q(form)
	const errors: Record<string, string> = preparationRequired ? {} : validateBir2551QForm(form)

	function setField<Key extends keyof Bir2551QFormData>(key: Key, value: Bir2551QFormData[Key]) {
		if (
			sourceGenerated &&
			["periodType", "yearEndedMonth", "yearEndedYear", "quarter", "scheduleRows"].includes(key)
		)
			return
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

	function setSchedule(index: number, key: keyof PercentageTaxRow, value: string) {
		setField(
			"scheduleRows",
			form.scheduleRows.map((row, candidate) =>
				candidate === index ? { ...row, [key]: value } : row
			)
		)
	}

	function amountControl(
		id: string,
		label: string,
		key:
			| "creditablePercentageTaxWithheld"
			| "taxPaidPreviously"
			| "otherTaxCreditAmount"
			| "surcharge"
			| "interest"
			| "compromise"
	) {
		return (
			<Control
				id={id}
				label={label}
				value={form[key]}
				onChange={value => setField(key, normalizeAmount(value))}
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
						{editing ? "Edit" : "Create"} BIR Form No. 2551Q - Quarterly Percentage Tax Return
					</DialogTitle>
					<DialogDescription>
						Choose the return period, load its generated BIR report, and review the form before
						saving.
					</DialogDescription>
				</DialogHeader>

				<div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 xl:grid-cols-[2fr_3fr]">
					<Card data-testid="bir-2551q-form-panel" className="h-fit min-w-0">
						<CardHeader>
							<CardTitle>BIR Form No. 2551Q</CardTitle>
							<CardDescription>
								Review the quarterly percentage tax details in the printed form order.
							</CardDescription>
						</CardHeader>
						<CardContent className="space-y-6">
							{preparationControls}
							<BirValidationSummary data={form} errors={errors} />
							{sourceGenerated && (
								<p className="bg-muted/50 rounded-md border p-3 text-sm">
									Schedule 1 uses the prepared posted-book snapshot. Review credits, payments,
									penalties and taxpayer details before downloading.
								</p>
							)}
							{readOnly ? (
								<p role="status" className="text-muted-foreground text-sm">
									This saved return is read-only.
								</p>
							) : null}
							<fieldset
								disabled={readOnly || isSaving || isPreparing || preparationRequired}
								className="min-w-0 space-y-6"
							>
								<fieldset disabled={sourceGenerated && !preparationControls} className="space-y-4">
									<Section title="Return Details">
										<Fields>
											{!preparationControls && (
												<>
													<Group title="For the">
														<div className="flex gap-4">
															<Choice
																id="percentage-period-calendar"
																label="Calendar"
																checked={form.periodType === "calendar"}
																onChange={() => setField("periodType", "calendar")}
															/>
															<Choice
																id="percentage-period-fiscal"
																label="Fiscal"
																checked={form.periodType === "fiscal"}
																onChange={() => setField("periodType", "fiscal")}
															/>
														</div>
													</Group>
													<Fields>
														<Control
															id="percentage-year-month"
															label="Year Ended Month"
															value={form.yearEndedMonth}
															onChange={value => setField("yearEndedMonth", digitsOnly(value, 2))}
															error={errors.yearEndedMonth}
														/>
														<Control
															id="percentage-year-year"
															label="Year Ended Year"
															value={form.yearEndedYear}
															onChange={value => setField("yearEndedYear", digitsOnly(value, 4))}
															error={errors.yearEndedYear}
														/>
													</Fields>
													<Group title="Quarter">
														<div className="grid grid-cols-2 gap-2">
															{(["first", "second", "third", "fourth"] as const).map(
																(value, index) => (
																	<Choice
																		key={value}
																		id={`percentage-quarter-${value}`}
																		label={`${index + 1}${index === 0 ? "st" : index === 1 ? "nd" : index === 2 ? "rd" : "th"}`}
																		checked={form.quarter === value}
																		onChange={() => setField("quarter", value)}
																	/>
																)
															)}
														</div>
													</Group>
												</>
											)}
											<Group title="Amended Return?">
												<div className="flex gap-4">
													<Choice
														id="percentage-amended-yes"
														label="Yes"
														checked={form.amendedReturn === "yes"}
														onChange={() => setField("amendedReturn", "yes")}
													/>
													<Choice
														id="percentage-amended-no"
														label="No"
														checked={form.amendedReturn === "no"}
														onChange={() => setField("amendedReturn", "no")}
													/>
												</div>
											</Group>
											<Control
												id="percentage-sheets"
												label="Number of Sheet/s Attached"
												value={form.numberOfSheets}
												maxLength={2}
												error={errors.numberOfSheets}
												onChange={value => setField("numberOfSheets", digitsOnly(value, 2))}
											/>
										</Fields>
									</Section>
								</fieldset>

								<Section title="Part I - Background Information">
									<Fields>
										<Control
											id="percentage-tin"
											label="Taxpayer Identification Number (TIN)"
											value={form.taxpayerTin}
											onChange={value => setField("taxpayerTin", digitsOnly(value, 14))}
											error={errors.taxpayerTin}
										/>
										<Control
											id="percentage-rdo"
											label="RDO Code"
											value={form.rdoCode}
											onChange={value => setField("rdoCode", digitsOnly(value, 3))}
											error={errors.rdoCode}
										/>
										<Control
											id="percentage-name"
											label="Taxpayer's Name"
											value={form.taxpayerName}
											onChange={value => setField("taxpayerName", value)}
											error={errors.taxpayerName}
											maxLength={40}
										/>
										<Control
											id="percentage-address"
											label="Registered Address"
											value={form.registeredAddress}
											onChange={value => setField("registeredAddress", value)}
											error={errors.registeredAddress}
											maxLength={70}
										/>
										<Control
											id="percentage-zip"
											label="ZIP Code"
											value={form.zipCode}
											onChange={value => setField("zipCode", digitsOnly(value, 4))}
											error={errors.zipCode}
										/>
										<Control
											id="percentage-contact"
											label="Contact Number"
											value={form.contactNumber}
											onChange={value => setField("contactNumber", value)}
											error={errors.contactNumber}
										/>
										<Control
											id="percentage-email"
											label="Email Address"
											type="email"
											value={form.emailAddress}
											onChange={value => setField("emailAddress", value)}
											error={errors.emailAddress}
											maxLength={28}
										/>
										<Group title="Tax Relief under Special Law or Treaty">
											<div className="flex gap-4">
												<Choice
													id="percentage-relief-yes"
													label="Yes"
													checked={form.taxRelief === "yes"}
													onChange={() => setField("taxRelief", "yes")}
												/>
												<Choice
													id="percentage-relief-no"
													label="No"
													checked={form.taxRelief === "no"}
													onChange={() => setField("taxRelief", "no")}
												/>
											</div>
										</Group>
										<Control
											id="percentage-relief-details"
											label="Tax Relief Details"
											value={form.taxReliefDetails}
											onChange={value => setField("taxReliefDetails", value)}
										/>
										<Group title="Income Tax Rate">
											<div className="space-y-2">
												<Choice
													id="percentage-rate-graduated"
													label="Graduated income tax rate"
													checked={form.incomeTaxRate === "graduated"}
													onChange={() => setField("incomeTaxRate", "graduated")}
												/>
												<Choice
													id="percentage-rate-eight"
													label="8% income tax rate"
													checked={form.incomeTaxRate === "eightPercent"}
													onChange={() => setField("incomeTaxRate", "eightPercent")}
												/>
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Part II - Total Tax Payable">
									<Fields>
										{result("percentage-total-tax-due", "14 Total Tax Due", computed.totalTaxDue)}
										{amountControl(
											"percentage-withheld",
											"15 Creditable Percentage Tax Withheld",
											"creditablePercentageTaxWithheld"
										)}
										{amountControl(
											"percentage-prior-tax",
											"16 Tax Paid in Return Previously Filed",
											"taxPaidPreviously"
										)}
										<Control
											id="percentage-other-credit-description"
											label="17 Other Tax Credit / Payment Description"
											value={form.otherTaxCreditDescription}
											onChange={value => setField("otherTaxCreditDescription", value)}
										/>
										{amountControl(
											"percentage-other-credit",
											"17 Other Tax Credit / Payment Amount",
											"otherTaxCreditAmount"
										)}
										{result(
											"percentage-total-credits",
											"18 Total Tax Credits / Payments",
											computed.totalTaxCredits
										)}
										{result(
											"percentage-tax-payable",
											"19 Tax Still Payable / (Overpayment)",
											computed.taxStillPayable
										)}
										{amountControl("percentage-surcharge", "20 Surcharge", "surcharge")}
										{amountControl("percentage-interest", "21 Interest", "interest")}
										{amountControl("percentage-compromise", "22 Compromise", "compromise")}
										{result(
											"percentage-total-penalties",
											"23 Total Penalties",
											computed.totalPenalties
										)}
										{result(
											"percentage-total-payable",
											"24 Total Amount Payable / (Overpayment)",
											computed.totalAmountPayable
										)}
										<Group title="Overpayment Disposition">
											<div className="space-y-2">
												<Choice
													id="percentage-overpayment-refund"
													label="To be refunded"
													checked={form.overpaymentOption === "refund"}
													onChange={() => setField("overpaymentOption", "refund")}
												/>
												<Choice
													id="percentage-overpayment-tcc"
													label="Tax Credit Certificate"
													checked={form.overpaymentOption === "taxCreditCertificate"}
													onChange={() => setField("overpaymentOption", "taxCreditCertificate")}
												/>
											</div>
										</Group>
									</Fields>
								</Section>

								<Section title="Declaration and Signatories">
									{(["individualSignatory", "nonIndividualSignatory"] as const).map(party => (
										<Group
											key={party}
											title={
												party === "individualSignatory" ? "For Individual" : "For Non-Individual"
											}
										>
											<Fields>
												{(["name", "title", "tin"] as const).map(key => (
													<Control
														key={key}
														id={`percentage-${party}-${key}`}
														label={`${party === "individualSignatory" ? "Individual" : "Non-Individual"} ${key === "tin" ? "TIN" : key[0]!.toUpperCase() + key.slice(1)}`}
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
											id="percentage-agent-accreditation"
											label="Tax Agent Accreditation / Attorney's Roll No."
											value={form.taxAgentAccreditationNo}
											onChange={value => setField("taxAgentAccreditationNo", value)}
										/>
										<Control
											id="percentage-accreditation-issued"
											label="Date of Issue"
											type="date"
											value={form.accreditationDateIssued}
											onChange={value => setField("accreditationDateIssued", value)}
										/>
										<Control
											id="percentage-accreditation-expiry"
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
												{(
													[
														["particulars", "Particulars"],
														["draweeBank", "Drawee Bank / Agency"],
														["number", "Number"],
														["date", "Date"],
														["amount", "Amount"],
													] as const
												).map(([key, label]) => (
													<Control
														key={key}
														id={`percentage-payment-${index}-${key}`}
														label={`${label} ${index + 1}`}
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
												))}
											</Fields>
										</Group>
									))}
									<Fields>
										<Control
											id="percentage-machine-validation"
											label="Machine Validation / Revenue Official Receipt Details"
											value={form.machineValidationDetails}
											onChange={value => setField("machineValidationDetails", value)}
										/>
										<Control
											id="percentage-receiving-office"
											label="Receiving Office / AAB Details"
											value={form.receivingOfficeDetails}
											onChange={value => setField("receivingOfficeDetails", value)}
										/>
									</Fields>
								</Section>

								<fieldset disabled={sourceGenerated} className="space-y-4">
									<Section title="Schedule 1 - Computation of Tax">
										{form.scheduleRows.map((row, index) => (
											<Group key={index} title={`Schedule Row ${index + 1}`}>
												<Fields>
													<Control
														id={`percentage-schedule-${index}-atc`}
														label={`ATC Row ${index + 1}`}
														value={row.atc}
														onChange={value => setSchedule(index, "atc", value)}
													/>
													<Control
														id={`percentage-schedule-${index}-taxable`}
														label={`Taxable Amount Row ${index + 1}`}
														value={row.taxableAmount}
														onChange={value =>
															setSchedule(index, "taxableAmount", normalizeAmount(value))
														}
													/>
													<Control
														id={`percentage-schedule-${index}-rate`}
														label={`Tax Rate Row ${index + 1}`}
														value={row.taxRate}
														onChange={value =>
															setSchedule(index, "taxRate", normalizeBirRate(value))
														}
													/>
													<Control
														id={`percentage-schedule-${index}-due`}
														label={`Tax Due Row ${index + 1}`}
														value={row.taxDue}
														onChange={value => setSchedule(index, "taxDue", normalizeAmount(value))}
													/>
												</Fields>
											</Group>
										))}
										{errors.scheduleRows ? (
											<p className="text-destructive text-xs">{errors.scheduleRows}</p>
										) : null}
										{result(
											"percentage-schedule-total",
											"Schedule 1 Total Tax Due",
											computed.totalTaxDue
										)}
									</Section>
								</fieldset>
							</fieldset>
						</CardContent>
					</Card>

					<Card data-testid="bir-2551q-preview-panel" className="h-fit min-w-0 xl:sticky xl:top-0">
						<CardHeader className="flex-row items-start justify-between gap-4">
							<div>
								<CardTitle>PDF Preview</CardTitle>
								<CardDescription>
									Review the official form here. Correct highlighted fields to update the filled
									preview.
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
									title="BIR Form 2551Q PDF preview"
									src={previewSource}
									className={fullscreen ? "h-[calc(100vh-220px)] w-full" : "h-[68vh] w-full"}
								/>
							) : (
								<p role="status" className="text-muted-foreground py-6 text-sm">
									{previewError
										? "Reload the template to restore the PDF preview."
										: "Loading the PDF template…"}
								</p>
							)}
						</CardContent>
					</Card>
				</div>

				<DialogFooter className="border-t px-6 py-4">
					<a
						href={blankPreviewSource || BIR_2551Q_TEMPLATE_URL}
						download="bir-form-2551q-blank.pdf"
					>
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
						disabled={isSaving || readOnly || isPreparing || preparationRequired}
					>
						Save Draft
					</Button>
					<Button
						type="button"
						onClick={onDownload}
						disabled={
							isGenerating || isSaving || isPreparing || preparationRequired || downloadDisabled
						}
					>
						{isGenerating ? "Generating..." : "Fill & Download PDF"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
