"use client"

import { useEffect, useMemo, useState } from "react"

import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import {
	Field,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@/core/components/ui/field"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	GenerateStatementDocumentPreview,
	type DocumentPreviewFormat,
} from "@/features/financial-statements/components/statement-document-preview"
import {
	FINANCIAL_STATEMENT_TYPE_OPTIONS,
	toGenerateStatementPayload,
	validateGenerateStatementForm,
	type FinancialStatementTypeValue,
	type GenerateStatementFormValues,
} from "@/features/financial-statements/lib/generate-statement-form"

export type GenerateStatementPeriodOption = {
	id: number
	label: string
	fiscalYear: string
	status?: string | null
}

type GenerateStatementDialogProps = {
	open: boolean
	onOpenChange: (open: boolean) => void
	periods: GenerateStatementPeriodOption[]
	periodsLoading?: boolean
	periodsError?: string | null
	isSubmitting?: boolean
	onSubmit: (payload: {
		statementType: FinancialStatementTypeValue
		periodId: number
		comparativePeriodId?: number
	}) => Promise<void> | void
}

const EMPTY_FORM: GenerateStatementFormValues = {
	statementType: "income_statement",
	periodId: null,
	comparativePeriodId: null,
}

function periodLabel(period: GenerateStatementPeriodOption) {
	const status = period.status ? ` · ${period.status}` : ""
	return `${period.label} (${period.fiscalYear})${status}`
}

export function GenerateStatementDialog({
	open,
	onOpenChange,
	periods,
	periodsLoading = false,
	periodsError = null,
	isSubmitting = false,
	onSubmit,
}: GenerateStatementDialogProps) {
	const [form, setForm] = useState<GenerateStatementFormValues>(EMPTY_FORM)
	const [formError, setFormError] = useState<string | null>(null)
	const [previewFormat, setPreviewFormat] = useState<DocumentPreviewFormat>("pdf")

	const periodIdsKey = useMemo(() => periods.map(period => period.id).join(","), [periods])

	useEffect(() => {
		if (!open) return
		setFormError(null)
		setForm(prev => ({
			statementType: prev.statementType || "income_statement",
			periodId:
				prev.periodId && periods.some(period => period.id === prev.periodId) ? prev.periodId : null,
			comparativePeriodId:
				prev.comparativePeriodId && periods.some(period => period.id === prev.comparativePeriodId)
					? prev.comparativePeriodId
					: null,
		}))
		// periodIdsKey avoids resetting the form on new array identities from parent renders.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [open, periodIdsKey])

	const selectedPeriod = useMemo(
		() => periods.find(period => period.id === form.periodId) ?? null,
		[form.periodId, periods]
	)
	const selectedComparative = useMemo(
		() => periods.find(period => period.id === form.comparativePeriodId) ?? null,
		[form.comparativePeriodId, periods]
	)

	const previewInput = useMemo(() => toGenerateStatementPayload(form), [form])

	async function handleSubmit() {
		const validationError = validateGenerateStatementForm(form)
		if (validationError) {
			setFormError(validationError)
			return
		}
		const payload = toGenerateStatementPayload(form)
		if (!payload) {
			setFormError("Complete the required fields before generating.")
			return
		}
		try {
			setFormError(null)
			await onSubmit(payload)
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Failed to generate the statement.")
		}
	}

	const periodSelectDisabled = periodsLoading || periods.length === 0 || isSubmitting
	const periodValue = form.periodId ? String(form.periodId) : ""
	const comparativeValue = form.comparativePeriodId ? String(form.comparativePeriodId) : "none"
	const statementTypeValue = form.statementType || "income_statement"

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-7xl">
				<DialogHeader className="shrink-0 border-b px-4 py-3 pr-10 sm:px-6 sm:py-4 sm:pr-10">
					<DialogTitle>Generate Statement</DialogTitle>
					<DialogDescription>
						Choose the statement type, periods, and preview format. The right panel shows only the
						document preview.
					</DialogDescription>
				</DialogHeader>

				<div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-6 xl:overflow-hidden">
					<div className="grid min-w-0 gap-6 xl:h-full xl:min-h-0 xl:grid-cols-[minmax(0,3fr)_minmax(420px,2fr)]">
						<div className="min-w-0 space-y-5 xl:min-h-0 xl:overflow-y-auto xl:pr-2">
							<section className="space-y-4 rounded-md border p-4">
								<div className="text-sm font-semibold">Statement options</div>
								<FieldGroup className="gap-4">
									<Field data-invalid={formError && !form.statementType ? true : undefined}>
										<FieldLabel htmlFor="fs-statement-type">Statement type</FieldLabel>
										<Select
											value={statementTypeValue}
											onValueChange={value => {
												setFormError(null)
												setForm(prev => ({
													...prev,
													statementType:
														(value as FinancialStatementTypeValue) || "income_statement",
												}))
											}}
											disabled={isSubmitting}
										>
											<SelectTrigger
												id="fs-statement-type"
												className="w-full"
												aria-label="Statement type"
												aria-invalid={Boolean(formError && !form.statementType)}
											>
												<SelectValue placeholder="Select statement type" />
											</SelectTrigger>
											<SelectContent>
												{FINANCIAL_STATEMENT_TYPE_OPTIONS.map(option => (
													<SelectItem key={option.value} value={option.value}>
														{option.label}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>

									<Field data-invalid={formError && !form.periodId ? true : undefined}>
										<FieldLabel htmlFor="fs-reporting-period">Reporting period</FieldLabel>
										<Select
											value={periodValue}
											onValueChange={value => {
												setFormError(null)
												const nextPeriodId = value ? Number(value) : null
												setForm(prev => ({
													...prev,
													periodId: nextPeriodId,
													comparativePeriodId:
														nextPeriodId && prev.comparativePeriodId === nextPeriodId
															? null
															: prev.comparativePeriodId,
												}))
											}}
											disabled={periodSelectDisabled}
										>
											<SelectTrigger
												id="fs-reporting-period"
												className="w-full"
												aria-label="Reporting period"
												aria-invalid={Boolean(formError && !form.periodId)}
											>
												<SelectValue
													placeholder={periodsLoading ? "Loading periods…" : "Select a period"}
												>
													{selectedPeriod ? periodLabel(selectedPeriod) : null}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{periods.map(period => (
													<SelectItem key={period.id} value={String(period.id)}>
														{periodLabel(period)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										<FieldDescription>
											{periodsError
												? periodsError
												: periodsLoading
													? "Loading accounting periods…"
													: periods.length === 0
														? "No accounting periods are available yet."
														: "The statement will be built from posted balances in this period."}
										</FieldDescription>
									</Field>

									<Field>
										<FieldLabel htmlFor="fs-comparative-period">Comparative period</FieldLabel>
										<Select
											value={comparativeValue}
											onValueChange={value => {
												setFormError(null)
												setForm(prev => ({
													...prev,
													comparativePeriodId: value === "none" || !value ? null : Number(value),
												}))
											}}
											disabled={periodSelectDisabled}
										>
											<SelectTrigger
												id="fs-comparative-period"
												className="w-full"
												aria-label="Comparative period"
											>
												<SelectValue placeholder="No comparison">
													{selectedComparative ? periodLabel(selectedComparative) : "No comparison"}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="none">No comparison</SelectItem>
												{periods.map(period => (
													<SelectItem
														key={period.id}
														value={String(period.id)}
														disabled={period.id === form.periodId}
													>
														{periodLabel(period)}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
										<FieldDescription>
											Optional. Pick another period for variance columns, or keep No comparison.
										</FieldDescription>
									</Field>

									<Field>
										<FieldLabel id="fs-preview-format-label">Preview format</FieldLabel>
										<div
											role="group"
											aria-labelledby="fs-preview-format-label"
											className="flex flex-wrap gap-2"
										>
											<Button
												type="button"
												size="sm"
												variant={previewFormat === "pdf" ? "default" : "outline"}
												aria-pressed={previewFormat === "pdf"}
												onClick={() => setPreviewFormat("pdf")}
												disabled={isSubmitting}
											>
												PDF
											</Button>
											<Button
												type="button"
												size="sm"
												variant={previewFormat === "xlsx" ? "default" : "outline"}
												aria-pressed={previewFormat === "xlsx"}
												onClick={() => setPreviewFormat("xlsx")}
												disabled={isSubmitting}
											>
												Excel
											</Button>
										</div>
										<FieldDescription>
											Shows a live document preview on the right from the export template.
										</FieldDescription>
									</Field>

									{formError ? <FieldError>{formError}</FieldError> : null}
								</FieldGroup>
							</section>
						</div>

						<aside className="flex min-h-[24rem] min-w-0 flex-col xl:h-full xl:min-h-0">
							<div className="min-h-0 flex-1 [&_>_*]:h-full">
								<GenerateStatementDocumentPreview
									input={previewInput}
									format={previewFormat}
									enabled={open && previewInput !== null}
								/>
							</div>
						</aside>
					</div>
				</div>

				{formError ? (
					<div
						role="alert"
						className="text-destructive bg-destructive/5 shrink-0 border-t px-4 py-3 text-sm sm:px-6"
					>
						{formError}
					</div>
				) : null}

				<div className="bg-background flex shrink-0 flex-col-reverse gap-2 border-t px-4 py-3 sm:flex-row sm:justify-end sm:px-6 sm:py-4">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSubmitting}
					>
						Cancel
					</Button>
					<Button
						type="button"
						onClick={() => void handleSubmit()}
						disabled={isSubmitting || periodsLoading || periods.length === 0}
					>
						{isSubmitting ? "Generating…" : "Generate statement"}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}
