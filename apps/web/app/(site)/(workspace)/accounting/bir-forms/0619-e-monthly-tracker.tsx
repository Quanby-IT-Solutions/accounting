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

const MONTH_NAMES = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
]

type Mark = "amended" | "submitted" | "draft" | "missing" | "future" | "null" | "quarter"

type MonthState = {
	mark: Mark
	/** The amended return to open first, when this month has one. */
	amendedRecordId?: string
	/** The filed return this amendment replaces. */
	filedRecordId?: string
}

function isFiled(status: string) {
	const value = status.trim().toLowerCase()
	return value === "submitted" || value === "filed"
}

const QUARTER_MONTHS = new Set([3, 6, 9, 12])

function manilaNow() {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
	}).formatToParts(new Date())
	const year = Number(parts.find(p => p.type === "year")?.value ?? "0")
	const month = Number(parts.find(p => p.type === "month")?.value ?? "1")
	return { year, month }
}

function monthKey(year: number, month: number) {
	return `${year}-${String(month).padStart(2, "0")}`
}

export function Bir0619EMonthlyTracker({
	onOpenMonth,
	onOpenRecord,
}: {
	onOpenMonth: (monthKey: string) => void
	onOpenRecord: (recordId: string) => void
}) {
	const formsQuery = useBirFormsQuery({ formType: "0619-E" })
	const now = manilaNow()
	const [selectedYear, setSelectedYear] = useState<number | null>(null)

	const forms = formsQuery.data ?? []

	// Anchor = earliest form by its reported month (monthOf), not by when it was created.
	const anchor = useMemo(() => {
		const candidates = forms
			.map(f => String((f.formData as { monthOf?: unknown } | null)?.monthOf ?? "").slice(0, 7))
			.filter(mo => /^\d{4}-\d{2}$/.test(mo))
		if (!candidates.length) return null
		const mo = [...candidates].sort()[0]
		if (!mo) return null
		return { year: Number(mo.slice(0, 4)), month: Number(mo.slice(5, 7)) }
	}, [forms])

	const anchorYear = anchor?.year ?? now.year
	const currentYear = now.year
	const years = useMemo(() => {
		const list: number[] = []
		for (let y = anchorYear; y <= currentYear; y++) list.push(y)
		return list
	}, [anchorYear, currentYear])

	const activeYear = selectedYear ?? currentYear

	// State by month key. An amended return outranks the lodged return: it is the newest
	// return for that month, so the month reads as amended even after it is filed again.
	const stateByMonth = useMemo(() => {
		const map = new Map<string, MonthState>()
		// group forms by month
		const byMonth = new Map<string, typeof forms>()
		for (const f of forms) {
			const mo = String((f.formData as { monthOf?: unknown } | null)?.monthOf ?? "").slice(0, 7)
			if (!/^\d{4}-\d{2}$/.test(mo)) continue
			if (!byMonth.has(mo)) byMonth.set(mo, [])
			byMonth.get(mo)!.push(f)
		}
		for (const [mo, list] of byMonth.entries()) {
			const kept = list.filter(f => f.status.trim().toLowerCase() !== "voided")
			if (!kept.length) continue
			const filed = kept.filter(f => isFiled(f.status))
			const amended = kept.filter(
				f => (f.formData as { amendedForm?: unknown } | null)?.amendedForm === "yes"
			)
			if (amended.length) {
				// Prefer the amendment still being worked on, otherwise the latest amended return.
				const current =
					amended.find(f => f.status === "draft" || f.status === "generated") ?? amended[0]!
				const previous = filed.find(f => f.id !== current.id) ?? filed[0]
				map.set(mo, {
					mark: "amended",
					amendedRecordId: String(current.id),
					filedRecordId: previous ? String(previous.id) : undefined,
				})
				continue
			}
			map.set(mo, { mark: filed.length ? "submitted" : "draft" })
		}
		return map
	}, [forms])

	if (formsQuery.isPending) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Loading monthly tracker…
				</CardContent>
			</Card>
		)
	}

	if (!anchor) {
		return (
			<Card className="h-full rounded-2xl py-0 shadow-none">
				<CardContent className="p-5 text-sm text-muted-foreground">
					Create your first 0619-E monthly form to start the tracker.
				</CardContent>
			</Card>
		)
	}

	return (
		<Card className="h-full rounded-2xl py-0 shadow-none">
			<CardContent className="flex flex-1 flex-col gap-3 p-5">
				<div className="flex items-center justify-between gap-3">
					<h3 className="text-sm font-semibold">Monthly filing tracker</h3>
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
					<div className="grid w-full grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-12">
					{Array.from({ length: 12 }, (_, i) => i + 1).map(month => {
						const key = monthKey(activeYear, month)
						const state = stateByMonth.get(key)
						let mark: Mark
						if (activeYear === anchor.year && month < anchor.month) {
							mark = "null"
						} else if (state) {
							mark = state.mark
						} else if (QUARTER_MONTHS.has(month)) mark = "quarter"
						else if (activeYear === now.year && month > now.month) mark = "future"
						else if (activeYear > now.year) mark = "future"
						else mark = "missing"
						const clickable = mark !== "null" && mark !== "quarter"
						// Only "for quarter" and "null" months are non-clickable, so both drop to the
						// muted foreground and a quieter fill to stop them reading as buttons.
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
										: mark === "quarter"
											? "bg-purple-400/30"
											: mark === "future"
												? "bg-muted"
												: "bg-muted/40"
						const cellClass = `flex min-h-[56px] flex-col items-center justify-center rounded-md px-1 py-2 text-xs transition ${bg} ${
							muted
								? "text-muted-foreground/60 cursor-default"
								: "text-foreground cursor-pointer hover:opacity-80"
						}`
						const cellContent = (
							<>
								<span className="font-medium">{MONTH_NAMES[month - 1]}</span>
								<span
									className={`mt-1 h-2.5 w-2.5 rounded-full ${badgeBg}`}
									title={mark === "null" ? "null" : mark === "quarter" ? "for quarter" : mark}
									aria-label={mark}
								/>
							</>
						)
						// A month holds more than one return once it is amended, so the cell asks which one
						// to open instead of guessing.
						if (state?.mark === "amended" && state.amendedRecordId) {
							const amendedId = state.amendedRecordId
							const filedId = state.filedRecordId
							return (
								<DropdownMenu key={key}>
									<DropdownMenuTrigger
										className={`${cellClass} border border-sky-500/30`}
										title={`${mark} — ${MONTH_NAMES[month - 1]} ${activeYear}`}
										aria-label={`${MONTH_NAMES[month - 1]} ${activeYear}, amended. Open the amended or previous return.`}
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
									onOpenMonth(key)
								}}
								aria-disabled={muted}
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
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-purple-400/30" /> For quarter
					</span>
					<span className="flex items-center gap-1">
						<span className="inline-block h-2.5 w-2.5 rounded-full bg-muted" /> Not yet
					</span>
				</div>
			</CardContent>
		</Card>
	)
}