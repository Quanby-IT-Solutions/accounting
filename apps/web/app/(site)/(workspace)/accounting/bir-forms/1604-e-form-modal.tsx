"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react"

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
	calculateExpandedTaxWithheld,
	calculateRemittancePenalties,
	calculateRemittanceTaxes,
	calculateRemittanceTotal,
	calculateRowAmountRemitted,
	calculateSchedule3Total,
	calculateSchedule4Total,
	digitsOnly,
	formatMoney,
	MONTH_NAMES,
	normalizeAmount,
	QUARTER_NAMES,
	validateBir1604EForm,
	type Bir1604EFormData,
	type QuarterlyRemittance1604E,
	type ExemptWithholdingPayee,
	type ExpandedWithholdingPayee,
	type RemittanceRow,
} from "./1604-e-model"
import { BIR_1604_E_TEMPLATE_URL } from "./1604-e-pdf"

/** Locks every control except the period fields until a valid year is set. */
const LockedContext = createContext(false)

type Props = {
	open: boolean
	editing: boolean
	form: Bir1604EFormData
	onFormChange: (form: Bir1604EFormData) => void
	onOpenChange: (open: boolean) => void
	onSave: () => void
	onDownload: () => void
	isGenerating: boolean
	isSaving?: boolean
	readOnly?: boolean
	quarterlyRemittances?: QuarterlyRemittance1604E[]
	previewSource: string
	previewError: string | null
	// Set when the backend refuses to calculate the year because a quarterly
	// 1601-EQ is not submitted yet; shown inline and locks the return.
	blockedReason?: string | null
}

type TextControlProps = {
	id: string
	label: string
	value: string
	onChange?: (value: string) => void
	error?: string
	inputMode?: "decimal" | "email" | "numeric" | "text" | "tel"
	readOnly?: boolean
	ignoreLock?: boolean
	disabled?: boolean
	type?: "date" | "email" | "text"
	maxLength?: number
}

function TextControl({
	id,
	label,
	value,
	onChange,
	error,
	inputMode,
	maxLength,
	readOnly,
	ignoreLock = false,
	disabled: disabledProp = false,
	type = "text",
}: TextControlProps) {
	const locked = useContext(LockedContext)
	const isDisabled = (locked && !ignoreLock) || disabledProp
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
				disabled={isDisabled}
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
	ignoreLock = false,
}: {
	id: string
	label: string
	checked: boolean
	onChange: (checked: boolean) => void
	ignoreLock?: boolean
}) {
	const locked = useContext(LockedContext)
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
				id={id}
				aria-label={label}
				checked={checked}
				disabled={locked && !ignoreLock}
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
			data-bir-1604-e-section={title}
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

export function Bir1604EFormModal({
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
	quarterlyRemittances,
	previewSource,
	previewError,
	blockedReason,
}: Props) {
	const [fullscreen, setFullscreen] = useState(false)
	const initialFocusRef = useRef<HTMLSpanElement>(null)
	const scrollAreaRef = useRef<HTMLDivElement>(null)
	const errors = validateBir1604EForm(form)
	const yearValid = /^\d{4}$/.test(form.year)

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

	function setField<Key extends keyof Bir1604EFormData>(key: Key, value: Bir1604EFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setRemittanceRow(
		schedule: "schedule1" | "schedule2",
		index: number,
		key: keyof RemittanceRow,
		value: string
	) {
		setField(
			schedule,
			form[schedule].map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setSchedule3Row(index: number, key: keyof ExpandedWithholdingPayee, value: string) {
		setField(
			"schedule3",
			form.schedule3.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function setSchedule4Row(index: number, key: keyof ExemptWithholdingPayee, value: string) {
		setField(
			"schedule4",
			form.schedule4.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row))
		)
	}

	function renderRemittanceSection(
		schedule: "schedule1" | "schedule2",
		title: string,
		rowNames: readonly string[]
	) {
		const scheduleNumber = schedule === "schedule1" ? 1 : 2
		const rows = form[schedule]
		return (
			<Section title={title}>
				<p className="text-xs text-muted-foreground">
					Compact remittance rows. Edit inline; totals update automatically.
				</p>
				<div className="overflow-x-auto rounded-lg border">
					<div className="min-w-[1080px]">
						<div className="grid grid-cols-[6rem_8rem_1.5fr_1.2fr_7rem_7rem_7rem] gap-3 border-b bg-muted/40 px-4 py-3 text-xs font-semibold">
							<span>Period</span>
							<span>Date of Remittance</span>
							<span>Drawee Bank / Bank Code / Agency</span>
							<span>TRA / eROR / eAR Number</span>
							<span>Taxes Withheld</span>
							<span>Penalties</span>
							<span>Total Remitted</span>
						</div>
						{rows.map((row, index) => {
							const rowName =
								schedule === "schedule1"
									? `${rowNames[index]} Quarter`
									: rowNames[index]!
							return (
								<div
									key={rowName}
									className="grid grid-cols-[6rem_8rem_1.5fr_1.2fr_7rem_7rem_7rem] gap-3 border-t px-4 py-3"
								>
									<span className="flex items-center text-xs font-medium text-muted-foreground">
										{rowName}
									</span>
									<Input
										id={`bir-1604-e-${schedule}-${index}-date`}
										aria-label={`${rowName} - Date of Remittance`}
										type="date"
										value={row.dateOfRemittance}
										onChange={event =>
											setRemittanceRow(schedule, index, "dateOfRemittance", event.target.value)
										}
										className="h-9"
									/>
									<Input
										id={`bir-1604-e-${schedule}-${index}-bank`}
										aria-label={`${rowName} - Drawee Bank / Bank Code / Agency`}
										value={row.bankAgency}
										onChange={event =>
											setRemittanceRow(
												schedule,
												index,
												"bankAgency",
												event.target.value.toUpperCase()
											)
										}
										className="h-9"
									/>
									<Input
										id={`bir-1604-e-${schedule}-${index}-reference`}
										aria-label={`${rowName} - TRA / eROR / eAR Number`}
										value={row.referenceNumber}
										onChange={event =>
											setRemittanceRow(
												schedule,
												index,
												"referenceNumber",
												event.target.value.toUpperCase()
											)
										}
										className="h-9"
									/>
									<Input
										id={`bir-1604-e-${schedule}-${index}-tax`}
										aria-label={`${rowName} - Taxes Withheld`}
										inputMode="decimal"
										value={row.taxesWithheld}
										onChange={event =>
											setRemittanceRow(
												schedule,
												index,
												"taxesWithheld",
												normalizeAmount(event.target.value)
											)
										}
										className="h-9"
									/>
									<Input
										id={`bir-1604-e-${schedule}-${index}-penalties`}
										aria-label={`${rowName} - Penalties`}
										inputMode="decimal"
										value={row.penalties}
										onChange={event =>
											setRemittanceRow(
												schedule,
												index,
												"penalties",
												normalizeAmount(event.target.value)
											)
										}
										className="h-9"
									/>
									<div className="flex h-9 items-center rounded-md border bg-muted/40 px-3 text-xs font-semibold tabular-nums">
										{formatMoney(calculateRowAmountRemitted(row))}
									</div>
								</div>
							)
						})}
					</div>
				</div>
				<div className="grid gap-4 sm:grid-cols-3">
					<TextControl
						id={`bir-1604-e-${schedule}-total-tax`}
						label={`Schedule ${scheduleNumber} - Total Taxes Withheld`}
						value={formatMoney(calculateRemittanceTaxes(rows))}
						readOnly
					/>
					<TextControl
						id={`bir-1604-e-${schedule}-total-penalties`}
						label={`Schedule ${scheduleNumber} - Total Penalties`}
						value={formatMoney(calculateRemittancePenalties(rows))}
						readOnly
					/>
					<TextControl
						id={`bir-1604-e-${schedule}-total-remitted`}
						label={`Schedule ${scheduleNumber} - Total Amount Remitted`}
						value={formatMoney(calculateRemittanceTotal(rows))}
						readOnly
					/>
				</div>
			</Section>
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
							BIR Form 1604-E editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1604-E - Annual Information Return
						</DialogTitle>
						<DialogDescription>
							Enter each field in printed order. Changes are overlaid onto the supplied two-page BIR
							PDF.
						</DialogDescription>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
					>
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-1604-e-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1604-E - Annual Information Return</CardTitle>
									<CardDescription>
										Fields below mirror both pages of the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{blockedReason ? (
										<div
											role="alert"
											className="border-destructive/30 bg-destructive/10 text-destructive rounded-lg border p-3 text-sm"
										>
											{blockedReason}
										</div>
									) : null}
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<LockedContext.Provider value={!yearValid || Boolean(blockedReason)}>
									<fieldset disabled={readOnly || isSaving} className="min-w-0 space-y-6">
																					<Section title="Return Details">
												<div className="rounded-lg border-2 border-primary/40 bg-primary/5 p-4 mb-6 space-y-3">
													<p className="text-sm font-semibold text-primary">
														Set the period (required first)
													</p>
													<div data-bir-1604-e-fields-grid className="grid gap-3 sm:grid-cols-2">
														<TextControl
															id="bir-1604-e-year"
															label="For the Year"
															value={form.year}
															onChange={value => setField("year", digitsOnly(value, 4))}
															inputMode="numeric"
															error={errors.year}
															ignoreLock
														/>
													</div>
												</div>
												<div data-bir-1604-e-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-1604-e-sheets"
													label="Number of Sheet/s Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 2))}
													inputMode="numeric"
												/>
												<ChoiceGroup legend="Amended Return?">
													<Choice
														id="bir-1604-e-amended-yes"
														label="Amended Return - Yes"
														checked={form.amendedReturn === "yes"}
														onChange={checked => checked && setField("amendedReturn", "yes")}
													/>
													<Choice
														id="bir-1604-e-amended-no"
														label="Amended Return - No"
														checked={form.amendedReturn === "no"}
														onChange={checked => checked && setField("amendedReturn", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-1604-e-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-e-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1604-e-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<TextControl
													id="bir-1604-e-agent-name"
													label="Withholding Agent's Name"
													value={form.withholdingAgentName}
													onChange={value => setField("withholdingAgentName", value.toUpperCase())}
													maxLength={40}
													error={errors.withholdingAgentName}
												/>
												<TextControl
													id="bir-1604-e-address"
													label="Registered Address"
													value={form.registeredAddress}
													onChange={value => setField("registeredAddress", value.toUpperCase())}
													maxLength={71}
													error={errors.registeredAddress}
												/>
												<TextControl
													id="bir-1604-e-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1604-e-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value)}
													inputMode="tel"
												/>
												<TextControl
													id="bir-1604-e-email"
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
														id="bir-1604-e-category-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => checked && setField("category", "private")}
													/>
													<Choice
														id="bir-1604-e-category-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => checked && setField("category", "government")}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="If private, top withholding agent?">
													<Choice
														id="bir-1604-e-top-yes"
														label="Top Withholding Agent - Yes"
														checked={form.topWithholdingAgent === "yes"}
														onChange={checked => checked && setField("topWithholdingAgent", "yes")}
													/>
													<Choice
														id="bir-1604-e-top-no"
														label="Top Withholding Agent - No"
														checked={form.topWithholdingAgent === "no"}
														onChange={checked => checked && setField("topWithholdingAgent", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										{renderRemittanceSection(
											"schedule1",
											"Part II - Schedule 1 - BIR Form No. 1601-EQ",
											QUARTER_NAMES
										)}
										{yearValid && quarterlyRemittances && quarterlyRemittances.some(q => q.thirdMonth) ? (
											<Section title="3rd Month per Quarter (from saved 1601-EQ)">
												<div className="space-y-3">
													{quarterlyRemittances.map(q => (
														<Group
															key={q.quarter}
															title={`${QUARTER_NAMES[q.quarter - 1]} Quarter - 3rd Month`}
														>
															<div data-bir-1604-e-fields-grid className="grid gap-3 sm:grid-cols-2">
																<TextControl
																	id={`bir-1604-e-third-${q.quarter}-base`}
																	label="3rd Month Tax Base"
																	value={
																		q.thirdMonth ? formatMoney(q.thirdMonth.totalIncome) : "—"
																	}
																	readOnly
																/>
																<TextControl
																	id={`bir-1604-e-third-${q.quarter}-withheld`}
																	label="3rd Month Tax Withheld"
																	value={
																		q.thirdMonth
																			? formatMoney(q.thirdMonth.totalTaxWithheld)
																			: "—"
																	}
																	readOnly
																/>
															</div>
														</Group>
													))}
												</div>
											</Section>
										) : null}
										{renderRemittanceSection(
											"schedule2",
											"Part II - Schedule 2 - BIR Form No. 1606",
											MONTH_NAMES
										)}

										<Section title="Signatory Information">
											<div data-bir-1604-e-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-e-individual-name"
													label="Individual Signatory Name"
													value={form.individualSignatoryName}
													onChange={value =>
														setField("individualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-e-individual-title"
													label="Individual Title / Designation"
													value={form.individualTitle}
													onChange={value => setField("individualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-e-individual-tin"
													label="Individual TIN"
													value={form.individualTin}
													onChange={value => setField("individualTin", digitsOnly(value, 14))}
												/>
												<TextControl
													id="bir-1604-e-non-individual-name"
													label="Non-Individual Signatory Name"
													value={form.nonIndividualSignatoryName}
													onChange={value =>
														setField("nonIndividualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-e-non-individual-title"
													label="Non-Individual Title / Designation"
													value={form.nonIndividualTitle}
													onChange={value => setField("nonIndividualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-e-non-individual-tin"
													label="Non-Individual TIN"
													value={form.nonIndividualTin}
													onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
												/>
												<TextControl
													id="bir-1604-e-accreditation"
													label="Tax Agent Accreditation No. / Attorney's Roll No."
													value={form.taxAgentAccreditationNo}
													onChange={value =>
														setField("taxAgentAccreditationNo", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-e-accreditation-issue"
													label="Accreditation Date of Issue"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
													type="date"
												/>
												<TextControl
													id="bir-1604-e-accreditation-expiry"
													label="Accreditation Date of Expiry"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
													type="date"
												/>
											</div>
										</Section>

										<Section title="Part III - Schedule 3 - Expanded Withholding Tax Payees">
											<div className="space-y-3">
												{form.schedule3.map((row, index) => {
													const prefix = `Schedule 3 - Row ${index + 1}`
													return (
														<Group key={index} title={`Payee Row ${index + 1}`}>
															<div
																data-bir-1604-e-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-e-s3-${index}-seq`}
																	label={`${prefix} - Sequence No.`}
																	value={row.sequenceNumber}
																	onChange={value =>
																		setSchedule3Row(index, "sequenceNumber", digitsOnly(value, 3))
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-tin`}
																	label={`${prefix} - TIN`}
																	value={row.tin}
																	onChange={value =>
																		setSchedule3Row(index, "tin", digitsOnly(value, 14))
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-name`}
																	label={`${prefix} - Payee Name`}
																	value={row.name}
																	onChange={value =>
																		setSchedule3Row(index, "name", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-atc`}
																	label={`${prefix} - ATC`}
																	value={row.atc}
																	onChange={value =>
																		setSchedule3Row(index, "atc", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-income`}
																	label={`${prefix} - Amount of Income Payment`}
																	value={row.amountOfIncomePayment}
																	onChange={value =>
																		setSchedule3Row(
																			index,
																			"amountOfIncomePayment",
																			normalizeAmount(value)
																		)
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-rate`}
																	label={`${prefix} - Tax Rate`}
																	value={row.taxRate}
																	onChange={value =>
																		setSchedule3Row(index, "taxRate", normalizeBirRate(value))
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-e-s3-${index}-withheld`}
																	label={`${prefix} - Amount of Tax Withheld`}
																	value={formatMoney(calculateExpandedTaxWithheld(row))}
																	readOnly
																/>
															</div>
														</Group>
													)
												})}
												<TextControl
													id="bir-1604-e-s3-total"
													label="Schedule 3 - Total Amount of Tax Withheld"
													value={formatMoney(calculateSchedule3Total(form))}
													readOnly
												/>
											</div>
										</Section>

										<Section title="Part III - Schedule 4 - Other Payees Exempt from Withholding Tax">
											<div className="space-y-3">
												{form.schedule4.map((row, index) => {
													const prefix = `Schedule 4 - Row ${index + 1}`
													return (
														<Group key={index} title={`Payee Row ${index + 1}`}>
															<div
																data-bir-1604-e-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-e-s4-${index}-seq`}
																	label={`${prefix} - Sequence No.`}
																	value={row.sequenceNumber}
																	onChange={value =>
																		setSchedule4Row(index, "sequenceNumber", digitsOnly(value, 3))
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s4-${index}-tin`}
																	label={`${prefix} - TIN`}
																	value={row.tin}
																	onChange={value =>
																		setSchedule4Row(index, "tin", digitsOnly(value, 14))
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s4-${index}-name`}
																	label={`${prefix} - Payee Name`}
																	value={row.name}
																	onChange={value =>
																		setSchedule4Row(index, "name", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s4-${index}-atc`}
																	label={`${prefix} - ATC`}
																	value={row.atc}
																	onChange={value =>
																		setSchedule4Row(index, "atc", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s4-${index}-nature`}
																	label={`${prefix} - Nature of Income Payment`}
																	value={row.natureOfIncome}
																	onChange={value =>
																		setSchedule4Row(index, "natureOfIncome", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-e-s4-${index}-income`}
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
															</div>
														</Group>
													)
												})}
												<TextControl
													id="bir-1604-e-s4-total"
													label="Schedule 4 - Total Income Payments Exempt from Withholding Tax"
													value={formatMoney(calculateSchedule4Total(form))}
													readOnly
												/>
											</div>
										</Section>
									</fieldset>
									</LockedContext.Provider>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1604-e-preview-panel"
								className="h-fit min-w-0 xl:sticky xl:top-0"
							>
								<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
									<div className="space-y-1">
										<CardTitle>Fixed PDF Preview</CardTitle>
										<CardDescription>
											The supplied flattened two-page template updates with every entered value.
										</CardDescription>
									</div>
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => setFullscreen(true)}
									>
										Fullscreen
									</Button>
								</CardHeader>
								<CardContent>
									{previewError ? (
										<div className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border p-4 text-sm">
											{previewError}
										</div>
									) : null}
									<div className="overflow-hidden rounded-lg border bg-white">
										<iframe
											title="BIR Form 1604-E PDF preview"
											src={previewSource}
											className="h-[70vh] min-h-[680px] w-full"
										/>
									</div>
								</CardContent>
							</Card>
						</div>
					</div>

					<DialogFooter className="bg-background shrink-0 border-t px-4 py-3 sm:px-6">
						<a
							href={BIR_1604_E_TEMPLATE_URL}
							download
							className="border-border bg-background hover:bg-muted inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-sm font-medium transition"
						>
							Download Blank PDF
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
							disabled={isSaving || readOnly}
						>
							{isSaving ? "Saving…" : editing ? "Update Draft" : "Save Draft"}
						</Button>
						<Button type="button" onClick={onDownload} disabled={isGenerating || isSaving}>
							{isGenerating ? "Generating..." : "Fill & Download PDF"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog open={fullscreen} onOpenChange={setFullscreen}>
				<DialogContent className="flex h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
					<DialogHeader className="shrink-0 border-b px-6 py-4">
						<DialogTitle>BIR Form 1604-E - Fullscreen PDF Preview</DialogTitle>
						<DialogDescription>Review both populated pages before downloading.</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<iframe
							title="BIR Form 1604-E fullscreen PDF preview"
							src={previewSource}
							className="h-full w-full"
						/>
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}
