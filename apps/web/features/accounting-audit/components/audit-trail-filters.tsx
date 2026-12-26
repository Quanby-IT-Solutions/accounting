"use client"

import { useRef, useState } from "react"
import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"

import type { AccountingAuditQueryField } from "../api/use-accounting-audit"

export type AuditTrailSearchField = "all" | AccountingAuditQueryField

const searchFields = {
	all: {
		label: "All fields",
		placeholder: "Invoice number, buyer, buyer TIN, or activity",
	},
	invoiceNo: { label: "Invoice number", placeholder: "Enter invoice number" },
	buyer: { label: "Buyer", placeholder: "Enter buyer name" },
	tin: { label: "Buyer TIN", placeholder: "Enter buyer TIN" },
	user: { label: "User", placeholder: "Enter user name or role" },
	module: { label: "Module", placeholder: "Enter module name" },
	activity: { label: "Activity", placeholder: "Enter activity or action" },
	reference: { label: "Reference", placeholder: "Enter reference" },
} satisfies Record<AuditTrailSearchField, { label: string; placeholder: string }>

/** Date presets use Manila calendar days, regardless of the browser's timezone. */
function manilaDay(offsetDays = 0) {
	const now = new Date(Date.now() + offsetDays * 86_400_000)
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(now)
}

function manilaWeekStart() {
	const weekday = new Date(`${manilaDay()}T00:00:00Z`).getUTCDay()
	return manilaDay(-((weekday + 6) % 7))
}

const DATE_PRESETS = [
	{ label: "Today", range: () => [manilaDay(), manilaDay()] as const },
	{ label: "This week", range: () => [manilaWeekStart(), manilaDay()] as const },
	{
		label: "This month",
		range: () => [`${manilaDay().slice(0, 8)}01`, manilaDay()] as const,
	},
	{ label: "Last 30 days", range: () => [manilaDay(-29), manilaDay()] as const },
] as const

type AuditTrailFiltersProps = {
	draft: string
	query: string
	searchField: AuditTrailSearchField
	dateFrom: string
	dateTo: string
	rangeError: string | null
	onDraftChange: (value: string) => void
	onSearch: (value: string, field: AuditTrailSearchField) => void
	onDateChange: (from: string, to: string) => void
}

export function AuditTrailFilters({
	draft,
	query,
	searchField,
	dateFrom,
	dateTo,
	rangeError,
	onDraftChange,
	onSearch,
	onDateChange,
}: AuditTrailFiltersProps) {
	const input = useRef<HTMLInputElement>(null)
	const [activePreset, setActivePreset] = useState<(typeof DATE_PRESETS)[number]["label"] | null>(
		null
	)
	const dirty = draft.trim() !== query

	function changeDates(from: string, to: string) {
		setActivePreset(null)
		onDateChange(from, to)
	}

	return (
		<section aria-label="Audit trail filters" className="bg-card rounded-xl border p-3 sm:p-4">
			<form
				role="search"
				aria-label="Audit record search"
				onSubmit={event => {
					event.preventDefault()
					onSearch(draft.trim(), searchField)
				}}
			>
				<div className="flex flex-wrap items-end gap-2">
					<div className="min-w-0 basis-full space-y-1 sm:basis-auto">
						<Label htmlFor="audit-search-field" className="text-muted-foreground text-xs">
							Search by
						</Label>
						<Select<AuditTrailSearchField>
							value={searchField}
							onValueChange={field => {
								if (field !== null) onSearch(draft.trim(), field)
							}}
						>
							<SelectTrigger id="audit-search-field" className="bg-background h-10 w-full sm:w-38">
								<SelectValue>{searchFields[searchField].label}</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{Object.entries(searchFields).map(([field, { label }]) => (
									<SelectItem key={field} value={field}>
										{label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="min-w-0 flex-1 basis-full space-y-1 sm:basis-52">
						<Label htmlFor="audit-search" className="text-muted-foreground text-xs">
							Search audit records
						</Label>
						<div className="relative">
							<HugeiconsIcon
								icon={Search01Icon}
								aria-hidden="true"
								className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
							/>
							<Input
								ref={input}
								id="audit-search"
								type="search"
								value={draft}
								maxLength={200}
								autoComplete="off"
								spellCheck={false}
								placeholder={searchFields[searchField].placeholder}
								aria-describedby={dirty ? "audit-search-unapplied" : undefined}
								onChange={event => onDraftChange(event.target.value)}
								className="bg-background h-10 pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden"
							/>
							{draft || query ? (
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label="Clear search"
									onClick={() => {
										onSearch("", searchField)
										input.current?.focus()
									}}
									className="text-muted-foreground absolute top-1/2 right-1 -translate-y-1/2"
								>
									<HugeiconsIcon icon={Cancel01Icon} aria-hidden="true" className="size-4" />
								</Button>
							) : null}
						</div>
					</div>
					<Button type="submit" className="h-10 px-4" disabled={Boolean(rangeError)}>
						Search
					</Button>
					{dateFrom || dateTo || draft || query || searchField !== "all" ? (
						<Button
							type="button"
							variant="ghost"
							className="text-muted-foreground h-10"
							onClick={() => {
								onSearch("", "all")
								changeDates("", "")
							}}
						>
							Reset filters
						</Button>
					) : null}
				</div>
				{dirty ? (
					<p id="audit-search-unapplied" className="text-muted-foreground mt-2 text-xs">
						Search to apply your changes.
					</p>
				) : null}
			</form>
			<fieldset className="mt-3 min-w-0 border-t pt-3">
				<legend className="sr-only">Date range</legend>
				<div className="flex flex-wrap items-end gap-x-4 gap-y-3">
					<div className="grid min-w-0 grow grid-cols-2 gap-2 sm:grow-0">
						<div className="min-w-0 space-y-1">
							<Label htmlFor="audit-date-from" className="text-muted-foreground text-xs">
								From
							</Label>
							<Input
								id="audit-date-from"
								type="date"
								value={dateFrom}
								max={dateTo || undefined}
								aria-invalid={Boolean(rangeError)}
								aria-describedby={rangeError ? "audit-date-error" : undefined}
								onChange={event => changeDates(event.target.value, dateTo)}
								className="bg-background sm:w-36"
							/>
						</div>
						<div className="min-w-0 space-y-1">
							<Label htmlFor="audit-date-to" className="text-muted-foreground text-xs">
								To
							</Label>
							<Input
								id="audit-date-to"
								type="date"
								value={dateTo}
								min={dateFrom || undefined}
								aria-invalid={Boolean(rangeError)}
								aria-describedby={rangeError ? "audit-date-error" : undefined}
								onChange={event => changeDates(dateFrom, event.target.value)}
								className="bg-background sm:w-36"
							/>
						</div>
					</div>
					<div className="flex flex-wrap gap-1.5">
						{DATE_PRESETS.map(preset => {
							const pressed = activePreset === preset.label
							return (
								<Button
									key={preset.label}
									type="button"
									variant={pressed ? "secondary" : "outline"}
									size="sm"
									aria-pressed={pressed}
									onClick={() => {
										const [from, to] = preset.range()
										setActivePreset(preset.label)
										onDateChange(from, to)
									}}
								>
									{preset.label}
								</Button>
							)
						})}
						{dateFrom || dateTo ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="text-muted-foreground"
								onClick={() => changeDates("", "")}
							>
								Clear dates
							</Button>
						) : null}
					</div>
				</div>
				{rangeError ? (
					<p id="audit-date-error" role="alert" className="text-destructive mt-2 text-sm">
						{rangeError}
					</p>
				) : null}
			</fieldset>
		</section>
	)
}
