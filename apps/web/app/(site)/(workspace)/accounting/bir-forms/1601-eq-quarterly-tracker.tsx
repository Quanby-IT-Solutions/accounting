"use client"

import { useMemo, useState } from "react"

import { Card, CardContent } from "@/core/components/ui/card"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/core/components/ui/dropdown-menu"
import { useBirFormsQuery } from "@/features/bir-compliance/api/use-bir-compliance"

import { blockedQuarterKeys, submitted0619EMonths } from "./1601-eq-amendment"

type Mark = "amended" | "submitted" | "draft" | "missing" | "future" | "null"

type QuarterState = {
	mark: Mark
	/** The amended return to open first, when this quarter has one. */
	amendedRecordId?: string
	/** The filed return this amendment replaces. */
	filedRecordId?: string
}

function isFiled(status: string) {
	const value = status.trim().toLowerCase()
	return value === "submitted" || value === "filed"
}

function isEditable(status: string) {
	const value = status.trim().toLowerCase()
	return value === "draft" || value === "generated"
}

const QUARTERS = [1, 2, 3, 4] as const

function manilaNow() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
	}).formatToParts(new Date())
	const year = Number(parts.find(p => p.type === "year")?.value ?? "0")
	const month = Number(parts.find(p => p.type === "month")?.value ?? "1")
	return { year, month, quarter: Math.floor((month - 1) / 3) + 1 }
}

function quarterKey(year: number, quarter: number) {
	return `${year}-Q${quarter}`
}

export function Bir1601EQQuarterlyTracker({
	onOpenQuarter,
	onOpenRecord,
}: {
	onOpenQuarter: (year: number, quarter: number) => void
	onOpenRecord: (recordId: string) => void
}) {
	const formsQuery = useBirFormsQuery({ formType: "1601-EQ" })
	const now = manilaNow()
	const [selectedYear, setSelectedYear] = useState<number | null>(null)

	const monthlyFormsQuery = useBirFormsQuery({ formType: "0619-E" })
	const forms = formsQuery.data ?? []
	const monthlyForms = monthlyFormsQuery.data ?? []

	// A quarter is blocked while its filed return credits a month whose 0619-E is
	// gone. This is derived on read, so a deletion stays visible however old the
	// quarter is — there is no window that stops looking at it.
	const submittedMonths = useMemo(() => submitted0619EMonths(monthlyForms), [monthlyForms])
	const blockedQuarters = useMemo(
		() => blockedQuarterKeys(forms, submittedMonths),
		[forms, submittedMonths]
	)

	// Anchor = earliest quarter reported on a saved form (year + quarter fields).
	const anchor = useMemo(() => {
		let earliest: { year: number; quarter: number } | null = null
		for (const f of forms) {
			const data = f.formData as { year?: unknown; quarter?: unknown } | null
			const year = Number(data?.year)
			const quarter = Number(data?.quarter)
			if (!Number.isInteger(year) || year < 1900 || year > 9999) continue
			if (!Number.isInteger(quarter) || quarter < 1 || quarter > 4) continue
			if (
				!earliest ||
				year * 4 + quarter < earliest.year * 4 + earliest.quarter
			) {
				earliest = { year, quarter }
			}
		}
		return earliest
	}, [forms])

	const anchorYear = anchor?.year ?? now.year
	const currentYear = now.year
	const years = useMemo(() => {
		const list: number[] = []
		for (let y = anchorYear; y <= currentYear; y++) list.push(y)
		return list
	}, [anchorYear, currentYear])

	const activeYear = selectedYear ?? currentYear

	// State by quarter key. An amended return outranks the lodged return: it is the
	// newest return for that quarter, so the quarter reads as amended even after it
	// is filed again.
	const stateByQuarter = useMemo(() => {
		const map = new Map<string, QuarterState>()
		const byQuarter = new Map<string, typeof forms>()
		for (const f of forms) {
			const data = f.formData as { year?: unknown; quarter?: unknown } | null
			const year = Number(data?.year)
			const quarter = Number(data?.quarter)
			if (!Number.isInteger(year) || !Number.isInteger(quarter)) continue
			if (quarter < 1 || quarter > 4) continue
			const key = quarterKey(year, quarter)
			if (!byQuarter.has(key)) byQuarter.set(key, [])
			byQuarter.get(key)!.push(f)
		}
		for (const [key, list] of byQuarter.entries()) {
			const kept = list.filter(f => f.status.trim().toLowerCase() !== "voided")
			if (!kept.length) continue
			const filed = kept.filter(f => isFiled(f.status))
			const amended = kept.filter(
				f => (f.formData as { amendedReturn?: unknown } | null)?.amendedReturn === "yes"
			)
			if (amended.length) {
				// Prefer the amendment still being worked on, otherwise the latest amended return.
				const current = amended.find(f => isEditable(f.status)) ?? amended[0]!
				const previous = filed.find(f => f.id !== current.id) ?? filed[0]
				map.set(key, {
					mark: "amended",
					amendedRecordId: String(current.id),
					filedRecordId: previous ? String(previous.id) : undefined,
				})
				continue
			}
			map.set(key, { mark: filed.length ? "submitted" : "draft" })
		}
		return map
	}, [forms])

	if (formsQuery.isPending) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Loading quarterly tracker…
				</CardContent>
			</Card>
		)
	}

	if (!anchor) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Create your first 1601-EQ quarterly form to start the tracker.
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="h-full rounded-2xl py-0 shadow-none">
			<CardContent className="flex flex-1 flex-col gap-3 p-5">
				<div className="flex items-center justify-between gap-3">
					<h3 className="text-sm font-semibold">Quarterly filing tracker</h3>
					<select
						className="rounded-md border bg-background px-2 py-1 text-sm"
						value={activeYear}
						onChange={e => setSelectedYear(Number(e.target.value))}
					>
						{years.map(y => (
							<option key={y} value={y}>
								{y}
							</option>
						))}
					</select>
				</div>
				<div className="flex flex-1 items-center">
					<div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
						{QUARTERS.map(quarter => {
						const key = quarterKey(activeYear, quarter)
						const state = stateByQuarter.get(key)
						let mark: Mark
						if (
							activeYear === anchor.year &&
							quarter < anchor.quarter
						) {
							mark = "null"
						} else if (state) {
							mark = state.mark
						} else if (
							activeYear === now.year &&
							quarter > now.quarter
						)
							mark = "future"
						else if (activeYear > now.year) mark = "future"
						else mark = "missing"
						const clickable = mark !== "null"
						// A "null" quarter is the only non-clickable cell, so it drops to the
						// muted foreground to stop it reading as a button.
						const muted = !clickable
						const bg = muted
							? "bg-muted/20"
							: mark === "amended"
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
											: mark === "future"
												? "bg-muted"
												: "bg-muted/40"
						const blocked =
							(mark === "submitted" || mark === "amended") &&
							blockedQuarters.has(key)
						const cellTitle = blocked
							? `${mark} · 0619-E replacement needed`
							: mark
						const cellClass = `flex min-h-[56px] flex-col items-center justify-center rounded-md px-1 py-2 text-xs transition ${bg} ${
							muted
								? "text-muted-foreground/60 cursor-default"
								: "text-foreground cursor-pointer hover:opacity-80"
						}`
						const cellContent = (
							<>
								<span className="font-medium">Q{quarter}</span>
								<span
									className={`mt-1 h-2.5 w-2.5 rounded-full ${badgeBg}${
										blocked ? " ring-2 ring-red-500 ring-offset-1" : ""
									}`}
									title={cellTitle}
									aria-label={cellTitle}
								/>
							</>
						)
						// A quarter holds more than one return once it is amended, so the cell
						// asks which one to open instead of guessing.
						if (state?.mark === "amended" && state.amendedRecordId) {
							const amendedId = state.amendedRecordId
							const filedId = state.filedRecordId
							return (
								<DropdownMenu key={key}>
									<DropdownMenuTrigger
										className={`${cellClass} border border-sky-500/30`}
										title={`${cellTitle} — Q${quarter} ${activeYear}`}
										aria-label={`Q${quarter} ${activeYear}, amended. Open the amended or previous return.`}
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
								key={key}
								type="button"
								disabled={!clickable}
								onClick={() => {
									if (!clickable) return
									onOpenQuarter(activeYear, quarter)
								}}
								aria-disabled={muted}
								className={cellClass}
								title={cellTitle}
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
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-red-500" />{" "}
						Needs 0619-E replacement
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
