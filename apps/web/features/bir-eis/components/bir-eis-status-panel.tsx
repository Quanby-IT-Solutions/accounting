"use client"

import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Skeleton } from "@/core/components/ui/skeleton"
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
					["Acknowledgment ID", detail?.acknowledgmentId ?? "Not assigned"],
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
				<Alert variant="destructive">
					<AlertDescription className="break-words">{current.lastError}</AlertDescription>
				</Alert>
			) : null}
			{retryMutation.isError ? (
				<Alert variant="destructive">
					<AlertTitle>The retry could not be requested.</AlertTitle>
				</Alert>
			) : null}
			<details className="bg-background rounded-lg border p-3 text-sm">
				<summary className="cursor-pointer font-medium">Attempt history</summary>
				{detailQuery.isLoading ? (
					<div className="mt-3 space-y-2" role="status" aria-label="Loading attempt history">
						<Skeleton className="h-4 w-40" />
						<Skeleton className="h-4 w-64 max-w-full" />
					</div>
				) : null}
				{detailQuery.isError ? (
					<Alert
						variant="destructive"
						className="mt-3 flex flex-wrap items-center justify-between gap-2"
					>
						<AlertTitle>Attempt history could not be loaded.</AlertTitle>
						<Button
							variant="outline"
							size="sm"
							type="button"
							disabled={detailQuery.isFetching}
							onClick={() => void detailQuery.refetch()}
						>
							Retry history
						</Button>
					</Alert>
				) : null}
				{detail?.attempts.length === 0 ? (
					<p className="text-muted-foreground mt-2">No transmission attempts recorded.</p>
				) : null}
				{detail?.attempts.length ? (
					<ol className="mt-2 space-y-3" aria-label="BIR EIS attempt history">
						{detail.attempts.map(attempt => (
							<li key={attempt.id} className="bg-muted/30 rounded-md border p-3">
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
					This panel shows test submissions to the BIR certification environment.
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
						<Alert variant="destructive">
							<AlertTitle>Certification configuration status could not be checked.</AlertTitle>
						</Alert>
					) : null}
					{submissionsQuery.isLoading ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading certification submissions…
						</p>
					) : null}
					{submissionsQuery.isError ? (
						<Alert variant="destructive">
							<AlertTitle>Certification submissions could not be loaded.</AlertTitle>
						</Alert>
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
