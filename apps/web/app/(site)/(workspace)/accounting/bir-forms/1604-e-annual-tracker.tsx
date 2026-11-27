"use client"

import { useMemo } from "react"

import { Card, CardContent } from "@/core/components/ui/card"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { useBirFormsQuery } from "@/features/bir-compliance/api/use-bir-compliance"

type Mark = "amended" | "submitted" | "draft" | "missing" | "future"

type YearState = {
	mark: Mark
	/** The amended return to open first, when this year has one. */
	amendedRecordId?: string
	/** The filed return this amendment replaces. */
	filedRecordId?: string
}

type FormLike = {
	id?: string | number
	formType: string
	filingYear: unknown
	formData: unknown
	status: string
}

const EWT_FORM_TYPES = new Set(["0619-E", "1601-EQ", "1604-E"])
const TRACKED_FORM_TYPE = "1604-E"
const YEAR_SPAN = 10

function manilaNow() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
	}).formatToParts(new Date())
	return Number(parts.find(p => p.type === "year")?.value ?? "0")
}

function isFiled(status: string) {
	const value = status.trim().toLowerCase()
	return value === "submitted" || value === "filed"
}

function isEditable(status: string) {
	const value = status.trim().toLowerCase()
	return value === "draft" || value === "generated"
}

function reportingYear(form: FormLike): number | null {
	const filedYear = Number(form.filingYear)
	if (Number.isInteger(filedYear) && filedYear >= 1900 && filedYear <= 9999)
		return filedYear
	const data = form.formData as { year?: unknown; monthOf?: unknown } | null
	const dataYear = Number(data?.year)
	if (Number.isInteger(dataYear) && dataYear >= 1900 && dataYear <= 9999)
		return dataYear
	const monthOf = String(data?.monthOf ?? "").slice(0, 4)
	const monthYear = Number(monthOf)
	if (Number.isInteger(monthYear) && monthYear >= 1900 && monthYear <= 9999)
		return monthYear
	return null
}

export function Bir1604EAnnualTracker({
	onOpenYear,
	onOpenRecord,
}: {
	onOpenYear: (year: number) => void
	onOpenRecord: (recordId: string) => void
}) {
	const formsQuery = useBirFormsQuery()
	const currentYear = manilaNow()

	const forms = (formsQuery.data ?? []) as FormLike[]

	const anchorYear = useMemo(() => {
		let earliest: number | null = null
		for (const form of forms) {
			if (!EWT_FORM_TYPES.has(form.formType)) continue
			const year = reportingYear(form)
			if (year === null) continue
			if (earliest === null || year < earliest) earliest = year
		}
		return earliest
	}, [forms])

	const years = useMemo(() => {
		if (anchorYear === null) return []
		const list: number[] = []
		for (let year = anchorYear; year <= anchorYear + YEAR_SPAN; year++) {
			list.push(year)
		}
		return list
	}, [anchorYear])

	const stateByYear = useMemo(() => {
		const map = new Map<number, YearState>()
		const byYear = new Map<number, FormLike[]>()
		for (const form of forms) {
			if (form.formType !== TRACKED_FORM_TYPE) continue
			const year = reportingYear(form)
			if (year === null) continue
			if (!byYear.has(year)) byYear.set(year, [])
			byYear.get(year)!.push(form)
		}
		for (const [year, list] of byYear.entries()) {
			const kept = list.filter(f => f.status.trim().toLowerCase() !== "voided")
			if (!kept.length) continue
			const filed = kept.filter(f => isFiled(f.status))
			const amended = kept.filter(
				f => (f.formData as { amendedReturn?: unknown } | null)?.amendedReturn === "yes"
			)
			if (amended.length) {
				const current =
					amended.find(f => isEditable(f.status)) ?? amended[0]!
				const previous = filed.find(f => String(f.id) !== String(current.id)) ?? filed[0]
				map.set(year, {
					mark: "amended",
					amendedRecordId: String(current.id),
					filedRecordId: previous ? String(previous.id) : undefined,
				})
				continue
			}
			map.set(year, { mark: filed.length ? "submitted" : "draft" })
		}
		return map
	}, [forms])

	if (formsQuery.isPending) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Loading annual tracker…
				</CardContent>
			</Card>
		)
	}

	if (anchorYear === null) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Create your first EWT form to start the tracker.
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="h-full rounded-2xl py-0 shadow-none">
			<CardContent className="flex flex-1 flex-col gap-3 p-5">
				<div className="flex items-center justify-between gap-3">
					<h3 className="text-sm font-semibold">Annual filing tracker</h3>
				</div>
				<div className="flex flex-1 items-center">
					<div className="grid w-full grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-11">
						{years.map(year => {
							const state = stateByYear.get(year)
							let mark: Mark
							if (state) mark = state.mark
							else if (year < currentYear) mark = "missing"
							else mark = "future"

							const bg =
								mark === "amended"
									? "bg-sky-500/10"
									: "bg-muted/40"
							const badgeBg =
								mark === "amended"
									? "bg-sky-500"
									: mark === "submitted"
										? "bg-emerald-500"
										: mark === "missing"
											? "bg-red-500"
											: mark === "draft"
												? "bg-amber-400/80"
												: "bg-muted"
							const cellClass = `flex min-h-[56px] flex-col items-center justify-center rounded-md px-1 py-2 text-xs transition ${bg} text-foreground cursor-pointer hover:opacity-80`
							const cellContent = (
								<>
									<span className="font-medium">{year}</span>
									<span
										className={`mt-1 h-2.5 w-2.5 rounded-full ${badgeBg}`}
										title={mark}
										aria-label={mark}
									/>
								</>
							)

							if (state?.mark === "amended" && state.amendedRecordId) {
								const amendedId = state.amendedRecordId
								const filedId = state.filedRecordId
								return (
									<DropdownMenu key={year}>
										<DropdownMenuTrigger
											className={`${cellClass} border border-sky-500/30`}
											title={`${mark} — ${year}`}
											aria-label={`${year}, amended. Open the amended or previous return.`}
										>
											{cellContent}
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start" className="w-auto min-w-52">
											<DropdownMenuItem onClick={() => onOpenRecord(amendedId)}>
												Open amended form
											</DropdownMenuItem>
											{filedId ? (
												<DropdownMenuItem onClick={() => onOpenRecord(filedId)}>
													Open previous filed form
												</DropdownMenuItem>
											) : null}
										</DropdownMenuContent>
									</DropdownMenu>
								)
							}

							return (
								<button
									key={year}
									type="button"
									onClick={() => onOpenYear(year)}
									className={cellClass}
									title={mark}
								>
									{cellContent}
								</button>
							)
						})}
					</div>
				</div>
				<div className="mt-auto flex flex-wrap gap-3 text-xs text-muted-foreground">
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-500" /> Amended
					</span>
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" /> Submitted
					</span>
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500" /> Missing
					</span>
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400/80" /> Draft
					</span>
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-muted" /> Not yet
					</span>
				</div>
			</CardContent>
		</Card>
	)
}
