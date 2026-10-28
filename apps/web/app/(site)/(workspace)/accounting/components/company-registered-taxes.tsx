"use client"

import { birDeadlineRule } from "@repo/contracts/bir-filing"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { Textarea } from "@/core/components/ui/textarea"
import { findBirForm, getBirFormGroups } from "@/features/accounting-fmis/bir-form-catalog"

type RegisteredTax = {
	id: string
	taxType: string
	formType: string
	filingStartDate: string
	filingFrequency: string
	filingDueDate: string
}

type RegisteredTaxField = Exclude<keyof RegisteredTax, "id">

const MAX_REGISTERED_TAXES = 50
const TAX_FIELDS: readonly RegisteredTaxField[] = [
	"taxType",
	"formType",
	"filingStartDate",
	"filingFrequency",
	"filingDueDate",
]

function readRegisteredTaxes(value: string): RegisteredTax[] | null {
	if (!value.trim()) return []
	try {
		const parsed: unknown = JSON.parse(value)
		if (!Array.isArray(parsed) || parsed.length > MAX_REGISTERED_TAXES) return null
		const ids = new Set<string>()
		for (const row of parsed) {
			if (
				!row ||
				typeof row !== "object" ||
				typeof row.id !== "string" ||
				!row.id.trim() ||
				ids.has(row.id) ||
				TAX_FIELDS.some(field => typeof row[field] !== "string")
			) {
				return null
			}
			ids.add(row.id)
		}
		return parsed as RegisteredTax[]
	} catch {
		return null
	}
}

function SavedTaxDataNotice() {
	return (
		<p
			role="alert"
			className="border-destructive/20 bg-destructive/5 text-destructive rounded-md border px-4 py-3 text-sm leading-6"
		>
			The saved registered tax entries could not be displayed. Your saved data has not changed.
			Reload the profile before editing these entries.
		</p>
	)
}

export function CompanyRegisteredTaxesEditor({
	id,
	value,
	onChange,
	disabled = false,
	invalid = false,
}: {
	id: string
	value: string
	onChange: (value: string) => void
	disabled?: boolean
	invalid?: boolean
}) {
	const rows = readRegisteredTaxes(value)

	function updateRow(rowId: string, field: RegisteredTaxField, nextValue: string) {
		if (disabled || rows === null) return
		onChange(
			JSON.stringify(
				rows.map(row => {
					if (row.id !== rowId) return row
					if (
						field === "filingFrequency" &&
						findBirForm(row.formType)?.frequency === row.filingFrequency
					)
						return row
					const form = field === "formType" ? findBirForm(nextValue) : undefined
					return {
						...row,
						[field]: form?.formNo ?? nextValue,
						...(field === "formType"
							? {
									filingFrequency: form?.frequency ?? "",
									...(form ? { filingDueDate: birDeadlineRule(form.formNo).description } : {}),
								}
							: {}),
					}
				})
			)
		)
	}

	function addRow() {
		if (disabled || rows === null || rows.length >= MAX_REGISTERED_TAXES) return
		onChange(
			JSON.stringify([
				...rows,
				{
					id: crypto.randomUUID(),
					taxType: "",
					formType: "",
					filingStartDate: "",
					filingFrequency: "",
					filingDueDate: "",
				},
			])
		)
	}

	function removeRow(rowId: string) {
		if (disabled || rows === null) return
		onChange(JSON.stringify(rows.filter(row => row.id !== rowId)))
	}

	return (
		<div
			id={id}
			role="group"
			tabIndex={-1}
			aria-label="Registered tax types"
			aria-invalid={invalid || undefined}
			aria-describedby={`${id}-help${invalid ? ` ${id}-error` : ""}`}
			className={`min-w-0 space-y-4 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#204888] ${invalid ? "border border-red-300 bg-red-50/50 p-3 dark:border-red-900 dark:bg-red-950/20" : ""}`}
		>
			<p id={`${id}-help`} className="text-muted-foreground text-sm leading-6">
				Optional reference details from your BIR Certificate of Registration. Enter only the tax,
				form, and filing information available to you.
			</p>
			{rows === null ? (
				<SavedTaxDataNotice />
			) : rows.length === 0 ? (
				<div className="border-primary/20 bg-primary/[0.03] dark:bg-primary/5 rounded-md border border-dashed px-5 py-6">
					<p className="text-foreground text-sm font-medium">No registered tax entries added</p>
					<p className="text-muted-foreground mt-1 max-w-xl text-sm leading-6">
						Add the tax types listed on your certificate. Leave this section empty if you do not
						have those details available yet.
					</p>
				</div>
			) : (
				<div className="space-y-4">
					{rows.map((row, index) => {
						const selectedForm = findBirForm(row.formType)
						const fieldId = (field: RegisteredTaxField) => `${id}-${row.id}-${field}`
						return (
							<fieldset
								key={row.id}
								disabled={disabled}
								aria-describedby={`${id}-help`}
								className="border-border bg-background min-w-0 overflow-hidden rounded-md border"
							>
								<legend className="sr-only">Registered tax entry {index + 1}</legend>
								<div className="border-border bg-muted/30 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-5">
									<div className="flex min-w-0 items-center gap-3">
										<span className="bg-primary/10 text-primary flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold tabular-nums">
											{index + 1}
										</span>
										<p className="text-foreground min-w-0 text-sm font-medium break-words">
											{row.taxType.trim() || "Registered tax entry"}
										</p>
									</div>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										disabled={disabled}
										aria-label={`Remove registered tax entry ${index + 1}${row.taxType.trim() ? `: ${row.taxType.trim()}` : ""}`}
										className="text-muted-foreground hover:text-destructive rounded-lg"
										onClick={() => removeRow(row.id)}
									>
										Remove
									</Button>
								</div>

								<details open>
									<summary className="cursor-pointer px-5 py-3 text-sm font-medium text-[#204888] dark:text-blue-300">
										{row.formType || "New tax entry"}{" "}
										<span className="text-muted-foreground font-normal">
											{row.filingFrequency ? ` · ${row.filingFrequency}` : ""} · Filing details
										</span>
									</summary>
									<div className="grid min-w-0 gap-4 p-4 sm:grid-cols-2 sm:p-6">
										<div className="min-w-0 space-y-2">
											<Label htmlFor={fieldId("taxType")}>Tax Type</Label>
											<Input
												id={fieldId("taxType")}
												value={row.taxType}
												maxLength={160}
												placeholder="As printed on your certificate"
												className="h-11 rounded-md"
												disabled={disabled}
												onChange={event => updateRow(row.id, "taxType", event.target.value)}
											/>
										</div>
										<div className="min-w-0 space-y-2">
											<Label htmlFor={fieldId("formType")}>Form Type</Label>
											<Select
												value={selectedForm?.formNo ?? row.formType}
												disabled={disabled}
												onValueChange={value => updateRow(row.id, "formType", value ?? "")}
											>
												<SelectTrigger
													id={fieldId("formType")}
													className="w-full min-w-0 rounded-md px-3 data-[size=default]:h-11"
													disabled={disabled}
												>
													<SelectValue className="min-w-0">
														{row.formType ? (
															<span className="flex min-w-0 items-center gap-1.5">
																<span className="text-foreground shrink-0">
																	{selectedForm?.formNo ?? row.formType}
																</span>
																<span className="truncate text-gray-500 dark:text-gray-400">
																	({selectedForm?.shortTitle ?? "saved legacy form"})
																</span>
															</span>
														) : (
															"Select a BIR form"
														)}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">Select a BIR form</SelectItem>
													{row.formType && !selectedForm ? (
														<SelectItem value={row.formType}>
															{row.formType}{" "}
															<span className="text-gray-500 dark:text-gray-400">
																(saved legacy form)
															</span>
														</SelectItem>
													) : null}
													{getBirFormGroups().map(group => (
														<SelectGroup key={group.id}>
															<SelectLabel>{group.title}</SelectLabel>
															{group.forms.map(form => (
																<SelectItem
																	key={form.slug}
																	value={form.formNo}
																	label={form.formNo + " (" + form.shortTitle + ")"}
																>
																	<span className="text-foreground">{form.formNo}</span>
																	<span className="text-gray-500 dark:text-gray-400">
																		({form.shortTitle})
																	</span>
																</SelectItem>
															))}
														</SelectGroup>
													))}
												</SelectContent>
											</Select>
											{row.formType && !findBirForm(row.formType) ? (
												<p className="text-muted-foreground text-xs">
													Saved form preserved. Select a supported form to enable its sidebar entry.
												</p>
											) : null}
										</div>
										<div className="min-w-0 space-y-2">
											<Label htmlFor={fieldId("filingStartDate")}>Filing Start Date</Label>
											<Input
												id={fieldId("filingStartDate")}
												type="date"
												value={row.filingStartDate}
												className="h-11 rounded-md"
												disabled={disabled}
												onChange={event => updateRow(row.id, "filingStartDate", event.target.value)}
											/>
										</div>
										<div className="min-w-0 space-y-2">
											<Label htmlFor={fieldId("filingFrequency")}>Filing Frequency</Label>
											<Input
												id={fieldId("filingFrequency")}
												value={row.filingFrequency}
												readOnly={findBirForm(row.formType)?.frequency === row.filingFrequency}
												maxLength={120}
												placeholder="e.g. Monthly, Quarterly, or Annually"
												className="h-11 rounded-md"
												disabled={disabled}
												onChange={event => updateRow(row.id, "filingFrequency", event.target.value)}
											/>
										</div>
										<div className="min-w-0 space-y-2 sm:col-span-2">
											<Label htmlFor={fieldId("filingDueDate")}>Filing Due Date</Label>
											<Textarea
												id={fieldId("filingDueDate")}
												value={row.filingDueDate}
												maxLength={500}
												placeholder="Copy the complete due date instructions from your certificate"
												rows={2}
												className="min-h-20 resize-y rounded-md leading-6"
												disabled={disabled}
												onChange={event => updateRow(row.id, "filingDueDate", event.target.value)}
											/>
										</div>
									</div>
								</details>
							</fieldset>
						)
					})}
				</div>
			)}
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Button
					type="button"
					variant="outline"
					disabled={disabled || rows === null || rows.length >= MAX_REGISTERED_TAXES}
					className="border-primary/25 text-primary h-10 rounded-md px-4"
					onClick={addRow}
				>
					<span aria-hidden="true" className="text-lg leading-none">
						+
					</span>
					Add registered tax
				</Button>
				{rows !== null ? (
					<p className="text-muted-foreground text-xs" aria-live="polite" aria-atomic="true">
						{rows.length >= MAX_REGISTERED_TAXES
							? "Maximum of 50 registered tax entries reached."
							: `${rows.length} registered tax ${rows.length === 1 ? "entry" : "entries"}`}
					</p>
				) : null}
			</div>
		</div>
	)
}

export function CompanyRegisteredTaxesPreview({ value }: { value: string }) {
	const rows = readRegisteredTaxes(value)
	if (rows === null) return <SavedTaxDataNotice />
	if (rows.length === 0) {
		return <p className="text-muted-foreground text-sm">No registered tax entries added.</p>
	}
	return (
		<div className="border-border min-w-0 overflow-x-auto rounded-md border">
			<table className="w-full min-w-[640px] text-left text-sm">
				<caption className="sr-only">Company registered taxes and filing instructions</caption>
				<thead className="bg-muted/50 text-muted-foreground text-xs">
					<tr>
						{[
							"Form Type",
							"Tax Type",
							"Filing Frequency",
							"Filing Start Date",
							"Filing Due Date",
						].map(label => (
							<th key={label} scope="col" className="px-4 py-3 font-medium">
								{label}
							</th>
						))}
					</tr>
				</thead>
				<tbody className="divide-border divide-y">
					{rows.map(row => (
						<tr key={row.id} className="align-top">
							<th scope="row" className="text-foreground px-4 py-4 font-medium">
								{row.formType || "Not provided"}
								{findBirForm(row.formType) ? (
									<span className="text-muted-foreground mt-1 block text-xs font-normal">
										({findBirForm(row.formType)?.shortTitle})
									</span>
								) : null}
							</th>
							<td className="max-w-64 px-4 py-4 break-words">{row.taxType || "Not provided"}</td>
							<td className="px-4 py-4">{row.filingFrequency || "Not provided"}</td>
							<td className="px-4 py-4 tabular-nums">{row.filingStartDate || "Not provided"}</td>
							<td className="max-w-80 min-w-48 px-4 py-4">
								{row.filingDueDate?.trim() ? (
									<details>
										<summary className="cursor-pointer rounded-sm text-[#204888] focus-visible:outline-2 dark:text-blue-300">
											View instructions
										</summary>
										<p className="text-muted-foreground mt-2 break-words whitespace-pre-wrap">
											{row.filingDueDate}
										</p>
									</details>
								) : (
									"Not provided"
								)}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	)
}
