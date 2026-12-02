"use client"

import { Badge } from "@/core/components/ui/badge"
import {
	useBirEisHealthQuery,
	useBirEisSubmissionQuery,
	useBirEisSubmissionsQuery,
	type BirEisSubmission,
} from "@/features/bir-eis/api/use-bir-eis"

const statusLabels: Record<BirEisSubmission["status"], string> = {
	queued: "Recorded queue state",
	sending: "Recorded sending state",
	awaiting_result: "Recorded: awaiting sandbox result",
	retry: "Recorded retry state",
	accepted: "Accepted in sandbox (recorded)",
	rejected: "Rejected in sandbox (recorded)",
	configuration_required: "Configuration required (recorded)",
	needs_review: "Needs review",
}

function timestamp(value: string | null) {
	if (!value) return "Not recorded"
	const date = new Date(value)
	return Number.isFinite(date.getTime())
		? `${date.toLocaleString("en-PH", { timeZone: "Asia/Manila" })} PHT`
		: "Not recorded"
}

function SubmissionStatus({ submission }: { submission: BirEisSubmission }) {
	const detailQuery = useBirEisSubmissionQuery(submission.id)
	const detail = detailQuery.data
	const current = detail ?? submission
	return (
		<div className="space-y-3 border-t pt-3" data-testid="bir-eis-submission">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Badge variant="outline">{statusLabels[current.status]}</Badge>
			</div>
			<dl className="grid gap-3 text-sm sm:grid-cols-2">
				{[
					["Invoice number", current.documentNo],
					["Attempts", String(current.attemptCount)],
					["Sandbox submit ID", current.submitId || "Not assigned"],
					["Recorded next retry", timestamp(current.nextRetryAt)],
					["Recorded submission", timestamp(current.submittedAt)],
					["Recorded sandbox acceptance", timestamp(current.acceptedAt)],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground text-xs">{label}</dt>
						<dd className="font-medium break-words">{value}</dd>
					</div>
				))}
			</dl>
			{current.lastError ? (
				<p role="alert" className="text-destructive text-sm break-words">
					{current.lastError}
				</p>
			) : null}
			<details className="text-sm">
				<summary className="cursor-pointer font-medium">Recorded sandbox attempt history</summary>
				{detailQuery.isLoading ? (
					<p className="text-muted-foreground mt-2">Loading attempt history…</p>
				) : null}
				{detailQuery.isError ? (
					<p role="alert" className="text-destructive mt-2">
						Attempt history could not be loaded. The status above is the last recorded state.
					</p>
				) : null}
				{detail?.attempts.length === 0 ? (
					<p className="text-muted-foreground mt-2">No transmission attempts recorded.</p>
				) : null}
				{detail?.attempts.length ? (
					<ol className="mt-2 space-y-3" aria-label="Recorded BIR sandbox attempt history">
						{detail.attempts.map(attempt => (
							<li key={attempt.id} className="rounded-md border p-3">
								<p className="font-medium">
									Attempt {attempt.attemptNo} ·{" "}
									{attempt.action === "submit" ? "Sandbox submission" : "Sandbox result inquiry"} ·{" "}
									{attempt.status}
								</p>
								<p className="text-muted-foreground text-xs">
									Started: {timestamp(attempt.startedAt)} · Completed:{" "}
									{timestamp(attempt.completedAt)}
									{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""}
								</p>
								{attempt.error ? (
									<p className="text-destructive mt-1 break-words">{attempt.error}</p>
								) : null}
								{attempt.documentResults?.length ? (
									<ul
										className="mt-2 space-y-1 text-xs"
										aria-label="Recorded sandbox document results"
									>
										{attempt.documentResults.map(result => (
											<li key={result.invoiceUid} className="break-words">
												{result.invoiceUid}:{" "}
												{result.status === "accepted"
													? "Accepted in sandbox"
													: "Rejected in sandbox"}{" "}
												· {result.code}
											</li>
										))}
									</ul>
								) : null}
							</li>
						))}
					</ol>
				) : null}
			</details>
		</div>
	)
}

export function BirEisStatusPanel({
	invoiceId,
	postingStatus,
	recordOrigin,
}: {
	invoiceId: number
	postingStatus?: string | null
	recordOrigin?: string | null
}) {
	const historical = recordOrigin === "historical"
	const eligible = postingStatus === "posted" && !historical
	const healthQuery = useBirEisHealthQuery(eligible)
	const submissionsQuery = useBirEisSubmissionsQuery({ invoiceId }, eligible)
	const health = healthQuery.data
	const gateReasons = health?.gateReasons?.length
		? health.gateReasons
		: ["An approved standalone invoice schema is pending.", "An authorized sandbox is pending."]
	return (
		<section
			className="mb-4 space-y-3 rounded-lg border p-4"
			data-testid="bir-eis-status-panel"
			aria-label="BIR sandbox reporting gate and recorded history"
		>
			<div>
				<h3 className="text-sm font-semibold">BIR sandbox reporting</h3>
				<p className="text-muted-foreground mt-1 text-xs">
					Recorded legacy CAS sandbox results do not validate the standalone invoice schema or
					establish production acceptance or BIR approval.
				</p>
			</div>
			<div className="space-y-2 rounded-md border p-3" data-testid="bir-transmission-gate">
				<p className="text-sm font-medium">
					Transmission is gated pending an approved standalone invoice schema and an authorized
					sandbox.
				</p>
				<ul className="text-muted-foreground list-inside list-disc space-y-1 text-xs">
					{gateReasons.map(reason => (
						<li key={reason}>{reason}</li>
					))}
				</ul>
				<p className="text-muted-foreground text-xs">
					Configuration settings and earlier sandbox results cannot unlock transmission. Recorded
					history remains available for review.
				</p>
			</div>
			{!eligible ? (
				<p className="text-muted-foreground text-sm">
					{historical
						? "Historical source records are not automatically submitted to BIR."
						: "Draft invoices cannot be submitted. Posting an invoice does not unlock BIR transmission."}
				</p>
			) : (
				<>
					{healthQuery.isError || !health ? (
						<p role="alert" className="text-destructive text-sm">
							BIR gate status is unavailable. Transmission remains gated.
						</p>
					) : null}
					{submissionsQuery.isLoading ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading recorded sandbox submissions…
						</p>
					) : null}
					{submissionsQuery.isError ? (
						<p role="alert" className="text-destructive text-sm">
							Recorded sandbox submissions could not be loaded. No sandbox outcome can be confirmed.
						</p>
					) : null}
					{!submissionsQuery.isLoading &&
					!submissionsQuery.isError &&
					submissionsQuery.data?.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							No sandbox submission is recorded for this invoice.
						</p>
					) : null}
					{submissionsQuery.data?.map(submission => (
						<SubmissionStatus key={submission.id} submission={submission} />
					))}
				</>
			)}
		</section>
	)
}
