"use client"

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react"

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
	calculateFinalTaxWithheld,
	calculateFringeTaxWithheld,
	calculateQuarterAmountRemitted,
	calculateRemittancePenalties,
	calculateRemittanceTaxes,
	calculateRemittanceTotal,
	calculateSchedule4Total,
	calculateSchedule5Total,
	calculateSchedule6Total,
	digitsOnly,
	formatMoney,
	normalizeAmount,
	QUARTER_NAMES,
	validateBir1604FForm,
	type Bir1604FFormData,
	type ExemptIncomePayee,
	type FinalWithholdingPayee,
	type FringeBenefitEmployee,
	type QuarterlyRemittanceRow,
} from "./1604-f-model"
import { BIR_1604_F_TEMPLATE_URL } from "./1604-f-pdf"

export const Bir1604FGeneratedContext = createContext(false)

type Props = {
	open: boolean
	editing: boolean
	form: Bir1604FFormData
	onFormChange: (form: Bir1604FFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	previewSource: string
	previewError: string | null
	autoFillPanel?: ReactNode
	disableActions?: boolean
	isAutoFilling?: boolean
	blankPreviewSource?: string
	onReloadPreview?: () => void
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
	maxLength?: number
}

const REMITTANCE_SCHEDULES = [
	{
		key: "schedule1",
		title: "Part II - Schedule 1 - BIR Form No. 1601-FQ",
		description: "Final Taxes Withheld",
	},
	{
		key: "schedule2",
		title: "Part II - Schedule 2 - BIR Form No. 1602Q",
		description: "Interest Payments",
	},
	{
		key: "schedule3",
		title: "Part II - Schedule 3 - BIR Form No. 1603Q",
		description: "Fringe Benefits",
	},
] as const

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	inputMode,
	maxLength,
	readOnly,
	type = "text",
}: TextControlProps) {
	const generated = useContext(Bir1604FGeneratedContext)
	readOnly =
		readOnly ||
		(generated &&
			/^bir-1604-f-(year|sheets|tin$|rdo|agent-name$|address$|zip|contact|email|relief|schedule|s[456]-)/.test(
				id
			))
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode={inputMode}
				value={value}
				onChange={event => onChange?.(event.target.value)}
				maxLength={maxLength}
				readOnly={readOnly}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? `${id}-error` : undefined}
				className={readOnly ? "bg-muted/50 font-medium" : undefined}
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
	onChange: (checked: boolean) => void
}) {
	const generated = useContext(Bir1604FGeneratedContext)
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				disabled={generated && /bir-1604-f-(amended|relief)/.test(id)}
				id={id}
				aria-label={label}
				checked={checked}
				onCheckedChange={value => onChange(value === true)}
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

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section
			data-bir-1604-f-section={title}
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

export function Bir1604FFormModal({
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
	autoFillPanel,
	disableActions = false,
	isAutoFilling = false,
	blankPreviewSource,
	onReloadPreview,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1604FForm(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1604FFormData>(key: Key, value: Bir1604FFormData[Key]) {
		if (
			form.afVersion === 1 &&
			[
				"year",
				"tin",
				"rdoCode",
				"withholdingAgentName",
				"registeredAddress",
				"zipCode",
				"contactNumber",
				"emailAddress",
				"sheetsAttached",
				"amendedReturn",
				"hasTaxRelief",
				"taxReliefDetails",
				"schedule1",
				"schedule2",
				"schedule3",
				"schedule4",
				"schedule5",
				"schedule6",
			].includes(key)
		)
			return
		onFormChange({ ...form, [key]: value })
	}

	function setRemittanceRow(
		schedule: "schedule1" | "schedule2" | "schedule3",
		index: number,
		key: keyof QuarterlyRemittanceRow,
		value: string
	) {
		setField(
			schedule,
			form[schedule].map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setSchedule4Row(index: number, key: keyof FinalWithholdingPayee, value: string) {
		setField(
			"schedule4",
			form.schedule4.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setSchedule5Row(index: number, key: keyof FringeBenefitEmployee, value: string) {
		setField(
			"schedule5",
			form.schedule5.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setSchedule6Row(index: number, key: keyof ExemptIncomePayee, value: string) {
		setField(
			"schedule6",
			form.schedule6.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	return (
		<>
			<Dialog
				open={open}
				onOpenChange={nextOpen => {
					if (isSaving) return
					if (!nextOpen) setFullscreen(false)
					onOpenChange(nextOpen)
				}}
			>
				<DialogContent
					initialFocus={initialFocusRef}
					className="flex max-h-[94vh] w-[calc(100vw-1rem)] max-w-[96rem] flex-col gap-0 overflow-hidden p-0 sm:w-[calc(100vw-2rem)] sm:max-w-[96rem]"
				>
					<DialogHeader className="shrink-0 border-b px-4 py-4 pr-14 sm:px-6 sm:py-5">
						<span ref={initialFocusRef} tabIndex={-1} className="sr-only">
							BIR Form 1604-F editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1604-F - Annual Information Return
						</DialogTitle>
						<DialogDescription>
							Enter each field in the same order as the printed form. Changes are overlaid onto the
							BIR PDF preview, including generated annual attachments.
						</DialogDescription>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
					>
						{autoFillPanel}
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-1604-f-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1604-F - Annual Information Return</CardTitle>
									<CardDescription>
										Fields below mirror both pages of the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<fieldset
										disabled={readOnly || isSaving || isAutoFilling}
										className="min-w-0 space-y-6"
									>
										<Section title="Return Details">
											{form.afVersion === 1 && (
												<div className="space-y-3 rounded-md border p-3">
													<p className="text-sm">
														Generated from {form.afIncome?.length ?? 0} income sources and{" "}
														{form.afPayments?.length ?? 0} BIR payments. Correct financial values in
														Annual source review, then refresh.
													</p>
													<label className="grid gap-1 text-sm">
														Withholding agent registration
														<select
															aria-label="Withholding agent registration"
															className="h-9 rounded border px-2"
															value={form.agentKind ?? ""}
															onChange={e =>
																setField("agentKind", e.target.value as "individual" | "entity")
															}
														>
															<option value="">Choose registration</option>
															<option value="entity">Non-individual / company</option>
															<option value="individual">Individual</option>
														</select>
													</label>
													{form.agentKind === "individual" && (
														<TextControl
															id="bir-1604-f-agent-surname"
															label="Individual agent surname (page 2)"
															value={form.agentLastName ?? ""}
															onChange={v => setField("agentLastName", v)}
														/>
													)}
													<Choice
														id="bir-1604-f-confirmation"
														label="I have reviewed the registration, signatory, relief, quarterly reconciliation and attachments."
														checked={form.filingDetailsConfirmed === true}
														onChange={v => setField("filingDetailsConfirmed", v)}
													/>
												</div>
											)}
											<div data-bir-1604-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-f-year"
													label="For the Year"
													value={form.year}
													onChange={value => setField("year", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.year}
												/>
												<TextControl
													id="bir-1604-f-sheets"
													label="Number of Sheet/s Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 2))}
													inputMode="numeric"
												/>
												<ChoiceGroup legend="Amended Return?">
													<Choice
														id="bir-1604-f-amended-yes"
														label="Amended Return - Yes"
														checked={form.amendedReturn === "yes"}
														onChange={checked => checked && setField("amendedReturn", "yes")}
													/>
													<Choice
														id="bir-1604-f-amended-no"
														label="Amended Return - No"
														checked={form.amendedReturn === "no"}
														onChange={checked => checked && setField("amendedReturn", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-1604-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-f-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1604-f-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<TextControl
													id="bir-1604-f-agent-name"
													label="Withholding Agent's Name"
													value={form.withholdingAgentName}
													onChange={value => setField("withholdingAgentName", value.toUpperCase())}
													maxLength={40}
													error={errors.withholdingAgentName}
												/>
												<TextControl
													id="bir-1604-f-address"
													label="Registered Address"
													value={form.registeredAddress}
													onChange={value => setField("registeredAddress", value.toUpperCase())}
													maxLength={71}
													error={errors.registeredAddress}
												/>
												<TextControl
													id="bir-1604-f-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1604-f-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value)}
													inputMode="tel"
												/>
												<TextControl
													id="bir-1604-f-email"
													label="Email Address"
													value={form.emailAddress}
													onChange={value => setField("emailAddress", value.toUpperCase())}
													inputMode="email"
													type="email"
													maxLength={29}
													error={errors.emailAddress}
												/>
												<ChoiceGroup legend="Category of Withholding Agent">
													<Choice
														id="bir-1604-f-category-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => checked && setField("category", "private")}
													/>
													<Choice
														id="bir-1604-f-category-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => checked && setField("category", "government")}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="If private, top withholding agent?">
													<Choice
														id="bir-1604-f-top-yes"
														label="Top Withholding Agent - Yes"
														checked={form.topWithholdingAgent === "yes"}
														onChange={checked => checked && setField("topWithholdingAgent", "yes")}
													/>
													<Choice
														id="bir-1604-f-top-no"
														label="Top Withholding Agent - No"
														checked={form.topWithholdingAgent === "no"}
														onChange={checked => checked && setField("topWithholdingAgent", "no")}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="Payees availing of tax relief?">
													<Choice
														id="bir-1604-f-relief-yes"
														label="Tax Relief - Yes"
														checked={form.hasTaxRelief === "yes"}
														onChange={checked => checked && setField("hasTaxRelief", "yes")}
													/>
													<Choice
														id="bir-1604-f-relief-no"
														label="Tax Relief - No"
														checked={form.hasTaxRelief === "no"}
														onChange={checked => checked && setField("hasTaxRelief", "no")}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1604-f-relief-details"
													label="Tax Relief Details"
													value={form.taxReliefDetails}
													onChange={value => setField("taxReliefDetails", value.toUpperCase())}
												/>
											</div>
										</Section>

										{REMITTANCE_SCHEDULES.map(schedule => {
											const rows = form[schedule.key]
											return (
												<Section key={schedule.key} title={schedule.title}>
													<p className="text-muted-foreground text-xs">{schedule.description}</p>
													<div className="space-y-3">
														{rows.map((row, index) => {
															const quarter = QUARTER_NAMES[index]!
															const prefix = `Schedule ${schedule.key.at(-1)} - ${quarter} Quarter`
															return (
																<Group key={quarter} title={`${quarter} Quarter`}>
																	<div
																		data-bir-1604-f-fields-grid
																		className="grid gap-3 sm:grid-cols-2"
																	>
																		<TextControl
																			id={`bir-1604-f-${schedule.key}-${index}-date`}
																			label={`${prefix} - Date of Remittance`}
																			value={row.dateOfRemittance}
																			onChange={value =>
																				setRemittanceRow(
																					schedule.key,
																					index,
																					"dateOfRemittance",
																					value
																				)
																			}
																			type="date"
																		/>
																		<TextControl
																			id={`bir-1604-f-${schedule.key}-${index}-reference`}
																			label={`${prefix} - TRA / eROR / eAR Number`}
																			value={row.referenceNumber}
																			onChange={value =>
																				setRemittanceRow(
																					schedule.key,
																					index,
																					"referenceNumber",
																					value.toUpperCase()
																				)
																			}
																		/>
																		<TextControl
																			id={`bir-1604-f-${schedule.key}-${index}-tax`}
																			label={`${prefix} - Taxes Withheld`}
																			value={row.taxesWithheld}
																			onChange={value =>
																				setRemittanceRow(
																					schedule.key,
																					index,
																					"taxesWithheld",
																					normalizeAmount(value)
																				)
																			}
																			inputMode="decimal"
																		/>
																		<TextControl
																			id={`bir-1604-f-${schedule.key}-${index}-penalties`}
																			label={`${prefix} - Penalties`}
																			value={row.penalties}
																			onChange={value =>
																				setRemittanceRow(
																					schedule.key,
																					index,
																					"penalties",
																					normalizeAmount(value)
																				)
																			}
																			inputMode="decimal"
																		/>
																		<TextControl
																			id={`bir-1604-f-${schedule.key}-${index}-total`}
																			label={`${prefix} - Total Amount Remitted`}
																			value={formatMoney(calculateQuarterAmountRemitted(row))}
																			readOnly
																		/>
																	</div>
																</Group>
															)
														})}
														<div data-bir-1604-f-fields-grid className="grid gap-3 sm:grid-cols-2">
															<TextControl
																id={`bir-1604-f-${schedule.key}-total-tax`}
																label={`Schedule ${schedule.key.at(-1)} - Total Taxes Withheld`}
																value={formatMoney(calculateRemittanceTaxes(rows))}
																readOnly
															/>
															<TextControl
																id={`bir-1604-f-${schedule.key}-total-penalties`}
																label={`Schedule ${schedule.key.at(-1)} - Total Penalties`}
																value={formatMoney(calculateRemittancePenalties(rows))}
																readOnly
															/>
															<TextControl
																id={`bir-1604-f-${schedule.key}-total-remitted`}
																label={`Schedule ${schedule.key.at(-1)} - Total Amount Remitted`}
																value={formatMoney(calculateRemittanceTotal(rows))}
																readOnly
															/>
														</div>
													</div>
												</Section>
											)
										})}

										<Section title="Signatory Information">
											<div data-bir-1604-f-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-f-individual-name"
													label="Individual Signatory Name"
													value={form.individualSignatoryName}
													onChange={value =>
														setField("individualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-f-individual-title"
													label="Individual Title / Designation"
													value={form.individualTitle}
													onChange={value => setField("individualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-f-individual-tin"
													label="Individual TIN"
													value={form.individualTin}
													onChange={value => setField("individualTin", digitsOnly(value, 14))}
												/>
												<TextControl
													id="bir-1604-f-non-individual-name"
													label="Non-Individual Signatory Name"
													value={form.nonIndividualSignatoryName}
													onChange={value =>
														setField("nonIndividualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-f-non-individual-title"
													label="Non-Individual Title / Designation"
													value={form.nonIndividualTitle}
													onChange={value => setField("nonIndividualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-f-non-individual-tin"
													label="Non-Individual TIN"
													value={form.nonIndividualTin}
													onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
												/>
												<TextControl
													id="bir-1604-f-accreditation"
													label="Tax Agent Accreditation No. / Attorney's Roll No."
													value={form.taxAgentAccreditationNo}
													onChange={value =>
														setField("taxAgentAccreditationNo", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-f-accreditation-issue"
													label="Accreditation Date of Issue"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
													type="date"
												/>
												<TextControl
													id="bir-1604-f-accreditation-expiry"
													label="Accreditation Date of Expiry"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
													type="date"
												/>
											</div>
										</Section>

										<Section title="Part III - Schedule 4 - Final Withholding Tax Payees">
											<div className="space-y-3">
												{form.schedule4.map((row, index) => {
													const prefix = `Schedule 4 - Row ${index + 1}`
													return (
														<Group key={index} title={`Payee Row ${index + 1}`}>
															<div
																data-bir-1604-f-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-f-s4-${index}-seq`}
																	label={`${prefix} - Sequence No.`}
																	value={row.sequenceNumber}
																	onChange={value =>
																		setSchedule4Row(index, "sequenceNumber", digitsOnly(value, 3))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-tin`}
																	label={`${prefix} - TIN`}
																	value={row.tin}
																	onChange={value =>
																		setSchedule4Row(index, "tin", digitsOnly(value, 14))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-name`}
																	label={`${prefix} - Payee Name`}
																	value={row.name}
																	onChange={value =>
																		setSchedule4Row(index, "name", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-address`}
																	label={`${prefix} - Address`}
																	value={row.address}
																	onChange={value =>
																		setSchedule4Row(index, "address", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-status`}
																	label={`${prefix} - Status`}
																	value={row.status}
																	onChange={value =>
																		setSchedule4Row(
																			index,
																			"status",
																			value.toUpperCase().slice(0, 1)
																		)
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-atc`}
																	label={`${prefix} - ATC`}
																	value={row.atc}
																	onChange={value =>
																		setSchedule4Row(index, "atc", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-nature`}
																	label={`${prefix} - Nature of Income Payment`}
																	value={row.natureOfIncome}
																	onChange={value =>
																		setSchedule4Row(index, "natureOfIncome", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-income`}
																	label={`${prefix} - Amount of Income Payment`}
																	value={row.amountOfIncomePayment}
																	onChange={value =>
																		setSchedule4Row(
																			index,
																			"amountOfIncomePayment",
																			normalizeAmount(value)
																		)
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-rate`}
																	label={`${prefix} - Tax Rate`}
																	value={row.taxRate}
																	onChange={value =>
																		setSchedule4Row(index, "taxRate", normalizeBirRate(value))
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-f-s4-${index}-withheld`}
																	label={`${prefix} - Amount of Tax Withheld`}
																	value={formatMoney(calculateFinalTaxWithheld(row))}
																	readOnly
																/>
															</div>
														</Group>
													)
												})}
												<TextControl
													id="bir-1604-f-s4-total"
													label="Schedule 4 - Total Final Withholding Tax"
													value={formatMoney(calculateSchedule4Total(form))}
													readOnly
												/>
											</div>
										</Section>

										<Section title="Part III - Schedule 5 - Employees Given Fringe Benefits">
											<div className="space-y-3">
												{form.schedule5.map((row, index) => {
													const prefix = `Schedule 5 - Row ${index + 1}`
													return (
														<Group key={index} title={`Employee Row ${index + 1}`}>
															<div
																data-bir-1604-f-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-f-s5-${index}-seq`}
																	label={`${prefix} - Sequence No.`}
																	value={row.sequenceNumber}
																	onChange={value =>
																		setSchedule5Row(index, "sequenceNumber", digitsOnly(value, 3))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-tin`}
																	label={`${prefix} - TIN`}
																	value={row.tin}
																	onChange={value =>
																		setSchedule5Row(index, "tin", digitsOnly(value, 14))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-name`}
																	label={`${prefix} - Employee Name`}
																	value={row.name}
																	onChange={value =>
																		setSchedule5Row(index, "name", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-atc`}
																	label={`${prefix} - ATC`}
																	value={row.atc}
																	onChange={value =>
																		setSchedule5Row(index, "atc", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-nature`}
																	label={`${prefix} - Nature of Fringe Benefit`}
																	value={row.natureOfFringeBenefit}
																	onChange={value =>
																		setSchedule5Row(
																			index,
																			"natureOfFringeBenefit",
																			value.toUpperCase()
																		)
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-benefit`}
																	label={`${prefix} - Amount of Fringe Benefit`}
																	value={row.amountOfFringeBenefit}
																	onChange={value =>
																		setSchedule5Row(
																			index,
																			"amountOfFringeBenefit",
																			normalizeAmount(value)
																		)
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-grossed`}
																	label={`${prefix} - Grossed-Up Monetary Value`}
																	value={row.grossedUpMonetaryValue}
																	onChange={value =>
																		setSchedule5Row(
																			index,
																			"grossedUpMonetaryValue",
																			normalizeAmount(value)
																		)
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-rate`}
																	label={`${prefix} - Tax Rate`}
																	value={row.taxRate}
																	onChange={value =>
																		setSchedule5Row(index, "taxRate", normalizeBirRate(value))
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-f-s5-${index}-withheld`}
																	label={`${prefix} - Amount of Tax Withheld`}
																	value={formatMoney(calculateFringeTaxWithheld(row))}
																	readOnly
																/>
															</div>
														</Group>
													)
												})}
												<TextControl
													id="bir-1604-f-s5-total"
													label="Schedule 5 - Total Fringe Benefits Tax"
													value={formatMoney(calculateSchedule5Total(form))}
													readOnly
												/>
											</div>
										</Section>

										<Section title="Part III - Schedule 6 - Other Payees Exempt from Withholding Tax">
											<div className="space-y-3">
												{form.schedule6.map((row, index) => {
													const prefix = `Schedule 6 - Row ${index + 1}`
													return (
														<Group key={index} title={`Payee Row ${index + 1}`}>
															<div
																data-bir-1604-f-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-f-s6-${index}-seq`}
																	label={`${prefix} - Sequence No.`}
																	value={row.sequenceNumber}
																	onChange={value =>
																		setSchedule6Row(index, "sequenceNumber", digitsOnly(value, 3))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-tin`}
																	label={`${prefix} - TIN`}
																	value={row.tin}
																	onChange={value =>
																		setSchedule6Row(index, "tin", digitsOnly(value, 14))
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-name`}
																	label={`${prefix} - Payee Name`}
																	value={row.name}
																	onChange={value =>
																		setSchedule6Row(index, "name", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-address`}
																	label={`${prefix} - Address`}
																	value={row.address}
																	onChange={value =>
																		setSchedule6Row(index, "address", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-status`}
																	label={`${prefix} - Status`}
																	value={row.status}
																	onChange={value =>
																		setSchedule6Row(
																			index,
																			"status",
																			value.toUpperCase().slice(0, 1)
																		)
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-atc`}
																	label={`${prefix} - ATC`}
																	value={row.atc}
																	onChange={value =>
																		setSchedule6Row(index, "atc", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-nature`}
																	label={`${prefix} - Nature of Income Payment`}
																	value={row.natureOfIncome}
																	onChange={value =>
																		setSchedule6Row(index, "natureOfIncome", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-f-s6-${index}-income`}
																	label={`${prefix} - Amount of Income Payment`}
																	value={row.amountOfIncomePayment}
																	onChange={value =>
																		setSchedule6Row(
																			index,
																			"amountOfIncomePayment",
																			normalizeAmount(value)
																		)
																	}
																	inputMode="decimal"
																/>
															</div>
														</Group>
													)
												})}
												<TextControl
													id="bir-1604-f-s6-total"
													label="Schedule 6 - Total Income Payments Exempt from Withholding Tax"
													value={formatMoney(calculateSchedule6Total(form))}
													readOnly
												/>
											</div>
										</Section>
									</fieldset>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1604-f-preview-panel"
								className="h-fit min-w-0 xl:sticky xl:top-0"
							>
								<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
									<div className="space-y-1">
										<CardTitle>Fixed PDF Preview</CardTitle>
										<CardDescription>
											The BIR template and complete annual attachments update with the reviewed
											values.
										</CardDescription>
									</div>
									<div className="flex flex-wrap gap-2">
										{onReloadPreview ? (
											<Button type="button" variant="outline" size="sm" onClick={onReloadPreview}>
												Reload PDF preview
											</Button>
										) : null}
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => setFullscreen(true)}
											disabled={!previewSource}
										>
											Fullscreen
										</Button>
									</div>
								</CardHeader>
								<CardContent>
									{previewError ? (
										<div className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border p-4 text-sm">
											{previewError}
										</div>
									) : null}
									<div className="overflow-hidden rounded-lg border bg-white">
										{previewSource ? (
											<iframe
												title="BIR Form 1604-F PDF preview"
												src={previewSource}
												className="h-[70vh] min-h-[680px] w-full"
											/>
										) : (
											<p role="status" className="text-muted-foreground p-6 text-sm">
												{previewError
													? "Reload the PDF preview to try again."
													: "Loading the official PDF template…"}
											</p>
										)}
									</div>
								</CardContent>
							</Card>
						</div>
					</div>

					<DialogFooter className="bg-background shrink-0 border-t px-4 py-3 sm:px-6">
						{blankPreviewSource !== "" ? (
							<a
								href={blankPreviewSource ?? BIR_1604_F_TEMPLATE_URL}
								download
								className="border-border bg-background hover:bg-muted inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-sm font-medium transition"
							>
								Download Blank PDF
							</a>
						) : null}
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
							disabled={isSaving || readOnly || disableActions}
						>
							{isSaving ? "Saving…" : editing ? "Update Draft" : "Save Draft"}
						</Button>
						<Button
							type="button"
							onClick={onDownload}
							disabled={isGenerating || isSaving || disableActions}
						>
							{isGenerating ? "Generating..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4">
						<DialogTitle>BIR Form 1604-F - Fullscreen PDF Preview</DialogTitle>
						<DialogDescription>
							Review the populated form and all attachments before downloading.
						</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<iframe
							title="BIR Form 1604-F fullscreen PDF preview"
							src={previewSource}
							className="h-full w-full"
						/>
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}
