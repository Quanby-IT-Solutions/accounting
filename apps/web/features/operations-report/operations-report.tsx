"use client"

import { useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { WorkspacePageSkeleton } from "@/core/components/loading/workspace-page-skeleton"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { orpc } from "@/services/orpc/client"

import { ContinuityExerciseForm } from "./continuity-exercise-form"
import { OperationalFilings } from "./operational-filings"

const formatDateTime = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "medium",
	timeZone: "Asia/Manila",
})
const numbers = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 })
const unitLabels = {
	count: "",
	seconds: " s",
	milliseconds: " ms",
	mebibytes: " MiB",
	percent: "%",
}
const day = 24 * 60 * 60 * 1000

function manilaDate(daysBefore = 0) {
	return new Date(Date.now() + (8 * day) / 24 - daysBefore * day).toISOString().slice(0, 10)
}

export function OperationsReport({
	companyId,
	userId,
	canFile,
}: {
	companyId: string
	userId: string
	canFile: boolean
}) {
	const [period, setPeriod] = useState(() => ({ from: manilaDate(29), to: manilaDate() }))
	const [lastCapture, setLastCapture] = useState("")
	const requestId = useRef<string>(undefined)
	const queryKey = ["operations-report", userId, companyId] as const
	const queryClient = useQueryClient()
	const report = useQuery({
		...orpc.operationsReport.report.queryOptions({ input: { companyId, ...period } }),
		queryKey: [...queryKey, period.from, period.to],
		retry: false,
	})
	const capture = useMutation(orpc.operationsReport.capture.mutationOptions())

	function pickPeriod(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const fields = new FormData(event.currentTarget)
		setPeriod({ from: String(fields.get("from")), to: String(fields.get("to")) })
	}

	async function captureSample() {
		if (capture.isPending) return
		requestId.current ??= crypto.randomUUID()
		setLastCapture("")
		try {
			const recorded = await capture.mutateAsync({ companyId, requestId: requestId.current })
			requestId.current = undefined
			setLastCapture(`Probe saved at ${formatDateTime.format(new Date(recorded.observedAt))}.`)
			await queryClient.invalidateQueries({ queryKey })
		} catch {
			// A retry preserves the request ID so a lost acknowledgment cannot duplicate the sample.
		}
	}

	function downloadReport() {
		if (!report.data) return
		const bytes = new Blob([`${JSON.stringify(report.data, null, 2)}\n`], {
			type: "application/json",
		})
		const url = URL.createObjectURL(bytes)
		const link = document.createElement("a")
		link.href = url
		link.download = `operations-report-${report.data.from}-to-${report.data.to}.json`
		link.click()
		setTimeout(() => URL.revokeObjectURL(url), 0)
	}

	return (
		<main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
			<header className="space-y-1">
				<h1 className="text-2xl font-semibold">Operations Report</h1>
				<p className="text-muted-foreground text-sm">
					Review recorded workspace activity and on-demand measurements in Philippine time.
				</p>
			</header>
			<div className="flex flex-wrap items-end gap-4">
				<form onSubmit={pickPeriod} className="flex flex-wrap items-end gap-3">
					<div className="space-y-2">
						<Label htmlFor="operations-from">From</Label>
						<Input
							id="operations-from"
							type="date"
							name="from"
							defaultValue={period.from}
							required
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="operations-to">To</Label>
						<Input id="operations-to" type="date" name="to" defaultValue={period.to} required />
					</div>
					<Button type="submit">Apply dates</Button>
				</form>
				<Button
					variant="outline"
					type="button"
					onClick={() => void captureSample()}
					disabled={capture.isPending}
				>
					{capture.isPending ? "Measuring…" : "Record database probe"}
				</Button>
				<Button variant="outline" type="button" onClick={downloadReport} disabled={!report.data}>
					Download JSON
				</Button>
			</div>
			{lastCapture ? (
				<p role="status" className="text-sm">
					{lastCapture}
				</p>
			) : null}
			{capture.error ? (
				<p role="alert" className="text-destructive text-sm">
					The probe could not be recorded. Try again.
				</p>
			) : null}
			<ContinuityExerciseForm companyId={companyId} latestDate={manilaDate()} />
			{canFile ? (
				<OperationalFilings
					key={JSON.stringify([userId, companyId, period.from, period.to])}
					companyId={companyId}
					userId={userId}
					{...period}
					canPrepare={
						report.isSuccess &&
						report.data.companyId === companyId &&
						report.data.from === period.from &&
						report.data.to === period.to
					}
				/>
			) : null}
			{report.isPending ? (
				<WorkspacePageSkeleton pathname="/accounting/operations-report" contentOnly />
			) : null}
			{report.error ? (
				<p role="alert" className="text-destructive text-sm">
					{report.error.message}
				</p>
			) : null}
			{report.data ? (
				<section aria-labelledby="report-measurements" className="space-y-3">
					<h2 id="report-measurements" className="font-semibold">
						{report.data.from} to {report.data.to}
					</h2>
					<p className="text-muted-foreground text-sm">
						{report.data.lastProbeAt
							? `Latest sample in this period: ${formatDateTime.format(new Date(report.data.lastProbeAt))}.`
							: "No probe samples recorded in this period."}
					</p>
					<dl className="divide-y rounded-xl border">
						{report.data.metrics.map(metric => (
							<div key={metric.key} className="grid gap-1 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
								<dt className="text-sm font-medium">{metric.label}</dt>
								<dd className="text-sm font-semibold tabular-nums">
									{metric.value === null
										? "Unavailable"
										: numbers.format(metric.value) + unitLabels[metric.unit]}
								</dd>
								<dd className="text-muted-foreground text-sm sm:col-span-2">{metric.evidence}</dd>
							</div>
						))}
					</dl>
				</section>
			) : null}
		</main>
	)
}
