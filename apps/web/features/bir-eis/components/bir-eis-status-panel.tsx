"use client"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	useBirEisHealthQuery,
	useBirEisSubmissionQuery,
	useBirEisSubmissionsQuery,
	useRetryBirEisSubmissionMutation,
	type BirEisSubmission,
} from "@/features/bir-eis/api/use-bir-eis"

export const birEisStatusLabels: Record<BirEisSubmission["status"], string> = {
	queued: "Queued",
	sending: "Sending",
	awaiting_result: "Awaiting BIR result",
	retry: "Retry scheduled",
	accepted: "Accepted by BIR (certification)",
	rejected: "Rejected by BIR (certification)",
	configuration_required: "Configuration required",
	needs_review: "Needs review",
}

export function birEisTimestamp(value: string | null) {
	if (!value) return "Not recorded"
	const date = new Date(value)
	return Number.isFinite(date.getTime())
		? `${date.toLocaleString("en-PH", { timeZone: "Asia/Manila" })} PHT`
		: "Not recorded"
}

export function BirEisSubmissionStatus({ submission }: { submission: BirEisSubmission }) {
	const detailQuery = useBirEisSubmissionQuery(submission.id)
	const retryMutation = useRetryBirEisSubmissionMutation()
	const detail = detailQuery.data
	const current = detail ?? submission
	async function retry() {
		if (!current.canRetry || retryMutation.isPending) return
		try {
			await retryMutation.mutateAsync({ id: current.id })
		} catch {
			// The mutation error is displayed below; an unsuccessful request never changes status locally.
		}
	}
	return (
		<div className="space-y-3 border-t pt-3" data-testid="bir-eis-submission">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Badge variant={current.status === "accepted" ? "secondary" : "outline"}>
					{birEisStatusLabels[current.status]}
				</Badge>
				{current.canRetry ? (
					<Button
						type="button"
						size="sm"
						variant="outline"
						disabled={retryMutation.isPending}
						onClick={() => void retry()}
					>
						{retryMutation.isPending ? "Requesting retry…" : "Retry certification submission"}
					</Button>
				) : null}
			</div>
			<dl className="grid gap-3 text-sm sm:grid-cols-2">
				{[
					["Invoice number", current.documentNo],
					["Attempts", String(current.attemptCount)],
					["BIR submit ID", current.submitId || "Not assigned"],
					["Next retry", birEisTimestamp(current.nextRetryAt)],
					["Submitted", birEisTimestamp(current.submittedAt)],
					["Accepted", birEisTimestamp(current.acceptedAt)],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground text-xs">{label}</dt>
						<dd className="break-words font-medium">{value}</dd>
					</div>
				))}
			</dl>
			{current.lastError ? (
				<p role="alert" className="text-destructive break-words text-sm">
					{current.lastError}
				</p>
			) : null}
			{retryMutation.isError ? (
				<p role="alert" className="text-destructive text-sm">
					The retry could not be requested. The recorded submission status is unchanged.
				</p>
			) : null}
			<details className="text-sm">
				<summary className="cursor-pointer font-medium">Attempt history</summary>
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
					<ol className="mt-2 space-y-3" aria-label="BIR EIS attempt history">
						{detail.attempts.map(attempt => (
							<li key={attempt.id} className="rounded-md border p-3">
								<p className="font-medium">
									Attempt {attempt.attemptNo} ·{" "}
									{attempt.action === "submit" ? "Submission" : "Result inquiry"} · {attempt.status}
								</p>
								<p className="text-muted-foreground text-xs">
									Started: {birEisTimestamp(attempt.startedAt)} · Completed:{" "}
									{birEisTimestamp(attempt.completedAt)}
									{attempt.httpStatus ? ` · HTTP ${attempt.httpStatus}` : ""}
								</p>
								{attempt.error ? (
									<p className="text-destructive mt-1 break-words">{attempt.error}</p>
								) : null}
								{attempt.documentResults?.length ? (
									<ul className="mt-2 space-y-1 text-xs" aria-label="BIR document results">
										{attempt.documentResults.map(result => (
											<li key={result.invoiceUid} className="break-words">
												{result.invoiceUid}:{" "}
												{result.status === "accepted" ? "Accepted" : "Rejected"} · {result.code}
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
	const eligible = !historical
	const healthQuery = useBirEisHealthQuery(eligible)
	const submissionsQuery = useBirEisSubmissionsQuery({ invoiceId }, eligible)
	const health = healthQuery.data
	return (
		<section
			className="mb-4 space-y-3 rounded-lg border p-4"
			data-testid="bir-eis-status-panel"
			aria-label="BIR EIS certification status"
		>
			<div>
				<h3 className="text-sm font-semibold">BIR EIS certification</h3>
				<p className="text-muted-foreground mt-1 text-xs">
					Certification environment only. Test submission status does not establish production
					reporting.
				</p>
			</div>
			{!eligible ? (
				<p className="text-muted-foreground text-sm">
					Historical source records are excluded from automatic EIS certification submissions.
				</p>
			) : (
				<>
					{health ? (
						<p className="text-sm">
							{!health.enabled
								? "Certification transmission is disabled."
								: health.ready
									? "Certification configuration is ready."
									: "Certification configuration is incomplete."}
						</p>
					) : null}
					{health?.missingConfig.length ? (
						<p className="text-muted-foreground break-words text-xs">
							Missing configuration: {health.missingConfig.join(", ")}
						</p>
					) : null}
					{healthQuery.isError ? (
						<p role="alert" className="text-destructive text-sm">
							Certification configuration status could not be checked.
						</p>
					) : null}
					{submissionsQuery.isLoading ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading certification submissions…
						</p>
					) : null}
					{submissionsQuery.isError ? (
						<p role="alert" className="text-destructive text-sm">
							Certification submissions could not be loaded. No acceptance status can be confirmed.
						</p>
					) : null}
					{!submissionsQuery.isLoading &&
					!submissionsQuery.isError &&
					submissionsQuery.data?.length === 0 ? (
						<p className="text-muted-foreground text-sm">
							{postingStatus === "posted"
								? "No certification submission is recorded for this invoice."
								: "Post the invoice to create a certification submission."}
						</p>
					) : null}
					{submissionsQuery.data?.map(submission => (
						<BirEisSubmissionStatus key={submission.id} submission={submission} />
					))}
				</>
			)}
		</section>
	)
}
