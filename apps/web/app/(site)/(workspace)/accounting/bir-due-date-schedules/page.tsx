"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Calendar } from "@/core/components/ui/calendar"
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { getApiErrorMessage as getErrorMessage } from "@/core/lib/api-error"
import {
	useBirFormDueDateSchedulesQuery,
	useCreateScheduleMutation,
	useDeleteScheduleMutation,
	type BirFormDueDateSchedule,
} from "@/features/bir-compliance/api/use-bir-form-due-date-schedules"

const FORM_TYPES = ["0619-E", "1601-EQ", "1604-E"] as const
type FormType = (typeof FORM_TYPES)[number]

function todayIso() {
	return new Date().toISOString().slice(0, 10)
}

function periodRange(formType: FormType, periodKey: string) {
	if (formType === "0619-E") {
		const m = periodKey.match(/^(\d{4})-(\d{2})$/)
		if (!m) return null
		const y = Number(m[1])
		const mo = Number(m[2])
		if (mo < 1 || mo > 12) return null
		const start = `${m[1]}-${m[2]}-01`
		const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
		return { periodStart: start, periodEnd: last }
	}
	if (formType === "1601-EQ") {
		const m = periodKey.match(/^(\d{4})-Q([1-4])$/)
		if (!m) return null
		const y = Number(m[1])
		const q = Number(m[2])
		const startMonth = (q - 1) * 3 + 1
		const endMonth = q * 3
		const start = `${m[1]}-${String(startMonth).padStart(2, "0")}-01`
		const last = new Date(Date.UTC(y, endMonth, 0)).toISOString().slice(0, 10)
		return { periodStart: start, periodEnd: last }
	}
	if (formType === "1604-E") {
		const m = periodKey.match(/^(\d{4})$/)
		if (!m) return null
		return { periodStart: `${m[1]}-01-01`, periodEnd: `${m[1]}-12-31` }
	}
	return null
}

function upcomingPeriodKeys(formType: FormType): string[] {
	const now = new Date()
	const year = now.getFullYear()
	const month = now.getMonth()
	if (formType === "0619-E") {
		const keys: string[] = []
		for (let i = 0; i < 12; i++) {
			const d = new Date(year, month + i, 1)
			keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`)
		}
		return keys
	}
	if (formType === "1601-EQ") {
		const keys: string[] = []
		let quarter = Math.floor(month / 3) + 1
		let y = year
		for (let i = 0; i < 4; i++) {
			keys.push(`${y}-Q${quarter}`)
			quarter += 1
			if (quarter > 4) {
				quarter = 1
				y += 1
			}
		}
		return keys
	}
	const keys: string[] = []
	for (let i = 0; i < 3; i++) keys.push(String(year + i))
	return keys
}

function periodKeyPlaceholder(formType: FormType) {
	if (formType === "0619-E") return "2026-05"
	if (formType === "1601-EQ") return "2026-Q2"
	return "2026"
}

function formatDate(value: string) {
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) return value
	return parsed.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "2-digit" })
}

export default function BirDueDateSchedulesPage() {
	const query = useBirFormDueDateSchedulesQuery()
	const createMutation = useCreateScheduleMutation()
	const deleteMutation = useDeleteScheduleMutation()

	const [month, setMonth] = useState<Date>(new Date())
	const [isAddOpen, setIsAddOpen] = useState(false)
	const [formType, setFormType] = useState<FormType>("0619-E")
	const [periodKey, setPeriodKey] = useState("")

	const [scheduledDueDate, setScheduledDueDate] = useState("")
	const [error, setError] = useState<string | null>(null)

	const schedules = useMemo(() => query.data ?? [], [query.data])

	const periodOptions = useMemo(
		() =>
			upcomingPeriodKeys(formType).map(key => ({
				key,
				disabled: schedules.some(s => s.formType === formType && s.periodKey === key),
			})),
		[formType, schedules]
	)

	const scheduledDates = useMemo(
		() => schedules.map(s => new Date(`${s.scheduledDueDate}T00:00:00Z`)),
		[schedules]
	)

	const resetDraft = () => {
		setFormType("0619-E")
		setPeriodKey("")
		setScheduledDueDate("")
		setError(null)
	}

	const handleCreate = async () => {
		setError(null)
		const range = periodRange(formType, periodKey.trim())
		if (!range) {
			setError("Enter a valid period key for the selected form.")
			return
		}
		if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDueDate)) {
			setError("Choose a valid scheduled due date.")
			return
		}
		if (scheduledDueDate < todayIso()) {
			setError("Scheduled due date must be today or a future date.")
			return
		}
		try {
			await createMutation.mutateAsync({
				formType,
				periodKey: periodKey.trim(),
				periodStart: range.periodStart,
				periodEnd: range.periodEnd,
				scheduledDueDate,
			})
			toast.success("Due-date schedule saved.")
			setIsAddOpen(false)
			resetDraft()
		} catch (err) {
			setError(getErrorMessage(err, "Unable to save schedule."))
		}
	}

	const handleDelete = async (schedule: BirFormDueDateSchedule) => {
		try {
			await deleteMutation.mutateAsync(schedule.id)
			toast.success("Schedule removed.")
		} catch (err) {
			toast.error(getErrorMessage(err, "Unable to remove schedule."))
		}
	}

	return (
		<PsmsModulePage
			title="BIR Due-Date Schedules"
			description="Override the statutory due date for a future EWT form (0619-E, 1601-EQ, 1604-E). The override applies only when that form is created."
			headerChildren={
				<Dialog
					open={isAddOpen}
					onOpenChange={open => {
						setIsAddOpen(open)
						if (!open) resetDraft()
					}}
				>
					<DialogTrigger render={<Button />}>Add schedule</DialogTrigger>
					<DialogContent className="sm:max-w-md">
						<DialogHeader>
							<DialogTitle>Add due-date schedule</DialogTitle>
						</DialogHeader>
						<div className="space-y-4">
							<div className="space-y-1.5">
								<Label>Form type</Label>
								<select
									value={formType}
									onChange={e => {
										setFormType(e.target.value as FormType)
										setPeriodKey("")
									}}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								>
									{FORM_TYPES.map(t => (
										<option key={t} value={t}>
											{t}
										</option>
									))}
								</select>
							</div>
							<div className="space-y-1.5">
								<Label>Period</Label>
								<select
									value={periodKey}
									onChange={e => setPeriodKey(e.target.value)}
									className="bg-background h-9 w-full rounded-md border px-2 text-sm"
								>
									<option value="">Select period…</option>
									{periodOptions.map(option => (
										<option key={option.key} value={option.key} disabled={option.disabled}>
											{option.key}
											{option.disabled ? " (already scheduled)" : ""}
										</option>
									))}
								</select>
								<p className="text-muted-foreground text-xs">
									Upcoming periods only. Already-scheduled periods are disabled.
								</p>
							</div>
							<div className="space-y-1.5">
								<Label>Scheduled due date</Label>
								<Input
									type="date"
									value={scheduledDueDate}
									onChange={e => setScheduledDueDate(e.target.value)}
									min={todayIso()}
								/>
							</div>
							{error && <p className="text-destructive text-sm">{error}</p>}
							<div className="flex justify-end gap-2">
								<Button variant="outline" onClick={() => setIsAddOpen(false)}>
									Cancel
								</Button>
								<Button onClick={handleCreate} disabled={createMutation.isPending}>
									{createMutation.isPending ? "Saving…" : "Save"}
								</Button>
							</div>
						</div>
					</DialogContent>
				</Dialog>
			}
		>
			<div className="grid gap-6 lg:grid-cols-[auto_1fr]">
				<div className="bg-background rounded-lg border p-3">
					<Calendar
						mode="single"
						month={month}
						onMonthChange={setMonth}
						modifiers={{ scheduled: scheduledDates }}
						modifiersClassNames={{
							scheduled: "bg-amber-200 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200",
						}}
					/>
				</div>
				<div className="bg-background rounded-lg border p-4">
					<h3 className="mb-3 text-sm font-semibold">Upcoming scheduled due dates</h3>
					<RecordTableViewport className="">
						<table className="min-w-full text-xs">
							<thead>
								<tr className="border-b bg-green-700 text-white">
									<th className="px-3 py-2 text-left font-semibold">Form</th>
									<th className="px-3 py-2 text-left font-semibold">Period</th>
									<th className="px-3 py-2 text-left font-semibold">Scheduled Due Date</th>
									<th className="px-3 py-2 text-left font-semibold">Period Range</th>
									<th className="px-3 py-2 text-right font-semibold">Actions</th>
								</tr>
							</thead>
							<tbody>
								{schedules.length === 0 ? (
									<tr>
										<td colSpan={5} className="text-muted-foreground px-3 py-6 text-center">
											No schedules yet.
										</td>
									</tr>
								) : (
									schedules
										.slice()
										.sort((a, b) => a.scheduledDueDate.localeCompare(b.scheduledDueDate))
										.map(s => (
											<tr key={s.id} className="hover:bg-muted border-b last:border-0">
												<td className="px-3 py-2 font-medium">{s.formType}</td>
												<td className="px-3 py-2">{s.periodKey}</td>
												<td className="px-3 py-2">{formatDate(s.scheduledDueDate)}</td>
												<td className="px-3 py-2 text-slate-500 dark:text-slate-400">
													{formatDate(s.periodStart)} – {formatDate(s.periodEnd)}
												</td>
												<td className="px-3 py-2 text-right">
													<RowActionsMenu label={`Actions for ${s.formType} ${s.periodKey}`}>
														<Button
															size="sm"
															variant="ghost"
															onClick={() => handleDelete(s)}
															disabled={deleteMutation.isPending}
														>
															Remove
														</Button>
													</RowActionsMenu>
												</td>
											</tr>
										))
								)}
							</tbody>
						</table>
					</RecordTableViewport>
				</div>
			</div>
		</PsmsModulePage>
	)
}
