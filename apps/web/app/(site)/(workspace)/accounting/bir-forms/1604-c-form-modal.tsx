"use client"

import { useCallback, useRef, useState, type ReactNode } from "react"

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
	calculateMonthlyAmountRemitted,
	calculateTotalAdjustment,
	calculateTotalAmountRemitted,
	calculateTotalPenalties,
	calculateTotalTaxesWithheld,
	digitsOnly,
	formatMoney,
	MONTH_NAMES,
	normalizeAmount,
	validateBir1604CForm,
	type Bir1604CFormData,
	type MonthlyRemittanceRow,
} from "./1604-c-model"
import { BIR_1604_C_TEMPLATE_URL } from "./1604-c-pdf"

type Props = {
	open: boolean
	editing: boolean
	form: Bir1604CFormData
	onFormChange: (form: Bir1604CFormData) => void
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
	return (
		<label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
			<Checkbox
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
			data-bir-1604-c-section={title}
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

export function Bir1604CFormModal({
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
	const errors = validateBir1604CForm(form)

	const setScrollAreaRef = useCallback(
		(node: HTMLDivElement | null) => {
			scrollAreaRef.current = node
			if (node && open) node.scrollTop = 0
		},
		[open]
	)

	function setField<Key extends keyof Bir1604CFormData>(key: Key, value: Bir1604CFormData[Key]) {
		onFormChange({ ...form, [key]: value })
	}

	function setMonthlyRow(index: number, key: keyof MonthlyRemittanceRow, value: string) {
		setField(
			"monthlyRemittances",
			form.monthlyRemittances.map((row, rowIndex) =>
				rowIndex === index ? { ...row, [key]: value } : row
			)
		)
	}

	const totalTaxesWithheld = calculateTotalTaxesWithheld(form)
	const totalAdjustment = calculateTotalAdjustment(form)
	const totalPenalties = calculateTotalPenalties(form)
	const totalAmountRemitted = calculateTotalAmountRemitted(form)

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
							BIR Form 1604-C editor opened
						</span>
						<DialogTitle>
							{editing ? "Edit" : "Create"} BIR Form No. 1604-C - Annual Information Return
						</DialogTitle>
						<DialogDescription>
							Enter each field in the same order as the printed form. Changes are overlaid onto the
							fixed BIR PDF preview.
						</DialogDescription>
					</DialogHeader>

					<div
						ref={setScrollAreaRef}
						className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5"
					>
						<div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
							<Card data-testid="bir-1604-c-form-panel" className="min-w-0">
								<CardHeader>
									<CardTitle>BIR Form No. 1604-C - Annual Information Return</CardTitle>
									<CardDescription>
										Fields below mirror the January 2018 BIR template.
									</CardDescription>
								</CardHeader>
								<CardContent className="space-y-6">
									<BirValidationSummary data={form} errors={errors} />
									{readOnly ? (
										<p role="status" className="text-muted-foreground text-sm">
											This saved return is read-only.
										</p>
									) : null}
									<fieldset disabled={readOnly || isSaving} className="min-w-0 space-y-6">
										<Section title="Return Details">
											<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-c-year"
													label="For the Year"
													value={form.year}
													onChange={value => setField("year", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.year}
												/>
												<TextControl
													id="bir-1604-c-sheets"
													label="Number of Sheet/s Attached"
													value={form.sheetsAttached}
													onChange={value => setField("sheetsAttached", digitsOnly(value, 2))}
													inputMode="numeric"
												/>
												<ChoiceGroup legend="Amended Return?">
													<Choice
														id="bir-1604-c-amended-yes"
														label="Amended Return - Yes"
														checked={form.amendedReturn === "yes"}
														onChange={checked => checked && setField("amendedReturn", "yes")}
													/>
													<Choice
														id="bir-1604-c-amended-no"
														label="Amended Return - No"
														checked={form.amendedReturn === "no"}
														onChange={checked => checked && setField("amendedReturn", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Part I - Background Information">
											<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-c-tin"
													label="Taxpayer Identification Number"
													value={form.tin}
													onChange={value => setField("tin", digitsOnly(value, 14))}
													inputMode="numeric"
													error={errors.tin}
												/>
												<TextControl
													id="bir-1604-c-rdo"
													label="RDO Code"
													value={form.rdoCode}
													onChange={value => setField("rdoCode", digitsOnly(value, 3))}
													inputMode="numeric"
													error={errors.rdoCode}
												/>
												<TextControl
													id="bir-1604-c-agent-name"
													label="Withholding Agent's Name"
													value={form.withholdingAgentName}
													onChange={value => setField("withholdingAgentName", value.toUpperCase())}
													maxLength={40}
													error={errors.withholdingAgentName}
												/>
												<TextControl
													id="bir-1604-c-address"
													label="Registered Address"
													value={form.registeredAddress}
													onChange={value => setField("registeredAddress", value.toUpperCase())}
													maxLength={71}
													error={errors.registeredAddress}
												/>
												<TextControl
													id="bir-1604-c-zip"
													label="ZIP Code"
													value={form.zipCode}
													onChange={value => setField("zipCode", digitsOnly(value, 4))}
													inputMode="numeric"
													error={errors.zipCode}
												/>
												<TextControl
													id="bir-1604-c-contact"
													label="Contact Number"
													value={form.contactNumber}
													onChange={value => setField("contactNumber", value)}
													inputMode="tel"
												/>
												<TextControl
													id="bir-1604-c-email"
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
														id="bir-1604-c-category-private"
														label="Private"
														checked={form.category === "private"}
														onChange={checked => checked && setField("category", "private")}
													/>
													<Choice
														id="bir-1604-c-category-government"
														label="Government"
														checked={form.category === "government"}
														onChange={checked => checked && setField("category", "government")}
													/>
												</ChoiceGroup>
												<ChoiceGroup legend="If private, top withholding agent?">
													<Choice
														id="bir-1604-c-top-yes"
														label="Top Withholding Agent - Yes"
														checked={form.topWithholdingAgent === "yes"}
														onChange={checked => checked && setField("topWithholdingAgent", "yes")}
													/>
													<Choice
														id="bir-1604-c-top-no"
														label="Top Withholding Agent - No"
														checked={form.topWithholdingAgent === "no"}
														onChange={checked => checked && setField("topWithholdingAgent", "no")}
													/>
												</ChoiceGroup>
											</div>
										</Section>

										<Section title="Year-end Adjustment Information">
											<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<ChoiceGroup legend="Released overwithholding refunds to employees?">
													<Choice
														id="bir-1604-c-refunds-yes"
														label="Released Refunds - Yes"
														checked={form.releasedRefunds === "yes"}
														onChange={checked => checked && setField("releasedRefunds", "yes")}
													/>
													<Choice
														id="bir-1604-c-refunds-no"
														label="Released Refunds - No"
														checked={form.releasedRefunds === "no"}
														onChange={checked => checked && setField("releasedRefunds", "no")}
													/>
												</ChoiceGroup>
												<TextControl
													id="bir-1604-c-refund-date"
													label="Date of Refund"
													value={form.refundDate}
													onChange={value => setField("refundDate", value)}
													type="date"
												/>
												<TextControl
													id="bir-1604-c-over-remittance"
													label="Total Amount of Over-remittance"
													value={form.overRemittanceAmount}
													onChange={value =>
														setField("overRemittanceAmount", normalizeAmount(value))
													}
													inputMode="decimal"
												/>
												<TextControl
													id="bir-1604-c-crediting-month"
													label="Month of First Crediting of Over-remittance"
													value={form.firstCreditingMonth}
													onChange={value => setField("firstCreditingMonth", digitsOnly(value, 2))}
													inputMode="numeric"
													error={errors.firstCreditingMonth}
												/>
											</div>
										</Section>

										<Section title="Part II - Summary of Remittances per BIR Form No. 1601-C">
											<div className="space-y-3">
												{form.monthlyRemittances.map((row, index) => {
													const month = MONTH_NAMES[index]!
													return (
														<Group key={month} title={month}>
															<div
																data-bir-1604-c-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-c-${index}-date`}
																	label={`${month} - Date of Remittance`}
																	value={row.dateOfRemittance}
																	onChange={value =>
																		setMonthlyRow(index, "dateOfRemittance", value)
																	}
																	type="date"
																/>
																<TextControl
																	id={`bir-1604-c-${index}-bank`}
																	label={`${month} - Drawee Bank / Bank Code / Agency`}
																	value={row.bankAgency}
																	onChange={value =>
																		setMonthlyRow(index, "bankAgency", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-c-${index}-reference`}
																	label={`${month} - TRA / eROR / eAR Number`}
																	value={row.referenceNumber}
																	onChange={value =>
																		setMonthlyRow(index, "referenceNumber", value.toUpperCase())
																	}
																/>
																<TextControl
																	id={`bir-1604-c-${index}-withheld`}
																	label={`${month} - Taxes Withheld`}
																	value={row.taxesWithheld}
																	onChange={value =>
																		setMonthlyRow(index, "taxesWithheld", normalizeAmount(value))
																	}
																	inputMode="decimal"
																/>
															</div>
														</Group>
													)
												})}
												<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-1604-c-total-taxes"
														label="Total Taxes Withheld"
														value={formatMoney(totalTaxesWithheld)}
														readOnly
													/>
												</div>
											</div>
										</Section>

										<Section title="Continuation of Part II">
											<div className="space-y-3">
												{form.monthlyRemittances.map((row, index) => {
													const month = MONTH_NAMES[index]!
													return (
														<Group key={month} title={`${month} Continuation`}>
															<div
																data-bir-1604-c-fields-grid
																className="grid gap-3 sm:grid-cols-2"
															>
																<TextControl
																	id={`bir-1604-c-${index}-adjustment`}
																	label={`${month} - Adjustment`}
																	value={row.adjustment}
																	onChange={value =>
																		setMonthlyRow(index, "adjustment", normalizeAmount(value))
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-c-${index}-penalties`}
																	label={`${month} - Penalties`}
																	value={row.penalties}
																	onChange={value =>
																		setMonthlyRow(index, "penalties", normalizeAmount(value))
																	}
																	inputMode="decimal"
																/>
																<TextControl
																	id={`bir-1604-c-${index}-total`}
																	label={`${month} - Total Amount Remitted`}
																	value={formatMoney(calculateMonthlyAmountRemitted(row))}
																	readOnly
																/>
															</div>
														</Group>
													)
												})}
												<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
													<TextControl
														id="bir-1604-c-total-adjustment"
														label="Total Adjustment"
														value={formatMoney(totalAdjustment)}
														readOnly
													/>
													<TextControl
														id="bir-1604-c-total-penalties"
														label="Total Penalties"
														value={formatMoney(totalPenalties)}
														readOnly
													/>
													<TextControl
														id="bir-1604-c-total-remitted"
														label="Total Amount Remitted"
														value={formatMoney(totalAmountRemitted)}
														readOnly
													/>
												</div>
											</div>
										</Section>

										<Section title="Signatory Information">
											<div data-bir-1604-c-fields-grid className="grid gap-3 sm:grid-cols-2">
												<TextControl
													id="bir-1604-c-individual-name"
													label="Individual Signatory Name"
													value={form.individualSignatoryName}
													onChange={value =>
														setField("individualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-c-individual-title"
													label="Individual Title / Designation"
													value={form.individualTitle}
													onChange={value => setField("individualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-c-individual-tin"
													label="Individual TIN"
													value={form.individualTin}
													onChange={value => setField("individualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-1604-c-non-individual-name"
													label="Non-Individual Signatory Name"
													value={form.nonIndividualSignatoryName}
													onChange={value =>
														setField("nonIndividualSignatoryName", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-c-non-individual-title"
													label="Non-Individual Title / Designation"
													value={form.nonIndividualTitle}
													onChange={value => setField("nonIndividualTitle", value.toUpperCase())}
												/>
												<TextControl
													id="bir-1604-c-non-individual-tin"
													label="Non-Individual TIN"
													value={form.nonIndividualTin}
													onChange={value => setField("nonIndividualTin", digitsOnly(value, 14))}
													inputMode="numeric"
												/>
												<TextControl
													id="bir-1604-c-accreditation"
													label="Tax Agent Accreditation No. / Attorney's Roll No."
													value={form.taxAgentAccreditationNo}
													onChange={value =>
														setField("taxAgentAccreditationNo", value.toUpperCase())
													}
												/>
												<TextControl
													id="bir-1604-c-accreditation-issue"
													label="Accreditation Date of Issue"
													value={form.accreditationDateOfIssue}
													onChange={value => setField("accreditationDateOfIssue", value)}
													type="date"
												/>
												<TextControl
													id="bir-1604-c-accreditation-expiry"
													label="Accreditation Date of Expiry"
													value={form.accreditationDateOfExpiry}
													onChange={value => setField("accreditationDateOfExpiry", value)}
													type="date"
												/>
											</div>
										</Section>
									</fieldset>
								</CardContent>
							</Card>

							<Card
								data-testid="bir-1604-c-preview-panel"
								className="h-fit min-w-0 xl:sticky xl:top-0"
							>
								<CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
									<div className="space-y-1">
										<CardTitle>Fixed PDF Preview</CardTitle>
										<CardDescription>
											The supplied flattened template updates with every entered value.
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
											title="BIR Form 1604-C PDF preview"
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
							href={BIR_1604_C_TEMPLATE_URL}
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
						<DialogTitle>BIR Form 1604-C - Fullscreen PDF Preview</DialogTitle>
						<DialogDescription>
							Review the populated fixed template before downloading.
						</DialogDescription>
					</DialogHeader>
					<div className="min-h-0 flex-1 overflow-hidden bg-white">
						<iframe
							title="BIR Form 1604-C fullscreen PDF preview"
							src={previewSource}
							className="h-full w-full"
						/>
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}
