"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	ApplicantApplication,
	ApplicantDetails,
	ApplicantDocumentKind,
	ApplicantStatus,
} from "@repo/contracts"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"

const statusLabel: Record<ApplicantStatus, string> = {
	draft: "Draft",
	submitted: "Pending review",
	changes_requested: "Corrections requested",
	approved: "Approved",
}

const detailLabels: Record<keyof ApplicantDetails, string> = {
	legalName: "Registered business name",
	tradeName: "Trade name",
	tin: "TIN",
	branchCode: "Branch code",
	rdo: "Revenue District Office",
	address: "Registered address",
	contactName: "Contact person",
	position: "Position",
	phone: "Phone",
	taxpayerSize: "Taxpayer size",
	branchCount: "Number of branches",
	system: "Invoicing system",
	systemVersion: "System name and version",
	notes: "Applicant notes",
	categories: "Business activities",
}

const documentLabels: Record<ApplicantDocumentKind, string> = {
	"bir-registration": "BIR Certificate of Registration",
	"representative-id": "Representative’s government ID",
	"system-details": "Invoicing system details and branch list",
	"cas-permit": "CAS/CBA acknowledgement or permit",
	"representative-authority": "Proof of representative’s authority",
	"business-registration": "SEC, DTI or CDA registration",
	"business-permit": "Mayor’s or business permit",
	"provider-certification": "Provider or developer certification",
	"sample-invoice": "Sample invoice",
}

const dateFormat = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

function ApplicationDetails({ application }: { application: ApplicantApplication }) {
	return (
		<>
			<p className="text-muted-foreground text-sm break-all">{application.email}</p>
			<dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
				{(Object.keys(detailLabels) as (keyof ApplicantDetails)[]).map(key => {
					const value = application.details[key]
					const display = Array.isArray(value) ? value.join(", ") : value
					return display ? (
						<div key={key} className="min-w-0 text-sm">
							<dt className="text-muted-foreground">{detailLabels[key]}</dt>
							<dd className="mt-0.5 [overflow-wrap:anywhere] whitespace-pre-line">{display}</dd>
						</div>
					) : null
				})}
			</dl>
			<div className="space-y-2">
				<h3 className="text-sm font-semibold">Private documents</h3>
				{application.status === "changes_requested" ? (
					<p className="text-muted-foreground text-sm">
						Documents will be available when the applicant resubmits.
					</p>
				) : (
					<ul className="divide-border divide-y rounded-md border">
						{application.documents.map(document => (
							<li
								key={document.id}
								className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3 text-sm"
							>
								<span className="min-w-0 [overflow-wrap:anywhere]">
									<span className="block font-medium">{documentLabels[document.kind]}</span>
									<span className="text-muted-foreground">{document.name}</span>
								</span>
								<a
									className="text-primary underline underline-offset-4"
									href={`/api/v1/onboarding/applications/${application.userId}/documents/${document.id}`}
								>
									Download <span className="sr-only">{document.name}</span>
								</a>
							</li>
						))}
					</ul>
				)}
			</div>
		</>
	)
}

function ApplicationReviewPanel({ reviewerId, userId }: { reviewerId: string; userId: string }) {
	const [note, setNote] = useState("")
	const [notice, setNotice] = useState("")
	const [error, setError] = useState("")
	const queryClient = useQueryClient()
	const queryKey = ["applicant-review-record", reviewerId, userId] as const
	const review = useQuery({
		...orpc.applicantOnboarding.getReview.queryOptions({ input: { userId } }),
		queryKey,
		gcTime: 0,
		retry: false,
	})
	const decision = useMutation({
		...orpc.applicantOnboarding.decide.mutationOptions(),
		gcTime: 0,
		networkMode: "always",
		retry: false,
	})

	async function decide(application: ApplicantApplication, action: "approve" | "request_changes") {
		setNotice("")
		setError("")
		try {
			const result = await decision.mutateAsync({
				userId,
				version: application.version,
				decision: action,
				note: note.trim() || undefined,
			})
			queryClient.setQueryData(queryKey, result)
			void queryClient.invalidateQueries({ queryKey: ["applicant-review-queue", reviewerId] })
			setNote("")
			setNotice(
				action === "approve"
					? "Application approved and workspace created."
					: "Corrections requested."
			)
		} catch (failure) {
			setError(
				getApiErrorMessage(
					failure,
					"The decision could not be confirmed. Refresh the application before trying again."
				)
			)
		}
	}

	if (review.isPending)
		return (
			<p role="status" className="p-4 text-sm">
				Loading application…
			</p>
		)
	if (review.isError || !review.data) {
		return (
			<div className="space-y-2 p-4 text-sm">
				<p role="alert">Could not load this application.</p>
				<Button variant="outline" size="sm" onClick={() => void review.refetch()}>
					Retry
				</Button>
			</div>
		)
	}

	const application = review.data
	return (
		<section className="space-y-5 rounded-lg border p-5" aria-labelledby="review-applicant-title">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2
					id="review-applicant-title"
					className="min-w-0 text-lg font-semibold [overflow-wrap:anywhere]"
				>
					{application.details.legalName || application.name}
				</h2>
				<Badge variant="secondary">{statusLabel[application.status]}</Badge>
			</div>
			<ApplicationDetails application={application} />
			{application.reviewNote && (
				<div className="text-sm">
					<h3 className="font-medium">Previous review note</h3>
					<p className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-line">
						{application.reviewNote}
					</p>
				</div>
			)}
			{application.status === "submitted" && (
				<div className="border-border space-y-3 border-t pt-4">
					<label className="block space-y-1.5 text-sm">
						<span className="font-medium">Note to the applicant</span>
						<Textarea
							value={note}
							onChange={event => setNote(event.currentTarget.value)}
							maxLength={1000}
							placeholder="Describe the corrections needed"
							disabled={decision.isPending}
						/>
					</label>
					<div className="flex flex-wrap gap-2">
						<Button
							variant="outline"
							disabled={decision.isPending || !note.trim()}
							onClick={() => void decide(application, "request_changes")}
						>
							Request corrections
						</Button>
						<Button
							disabled={decision.isPending}
							onClick={() => void decide(application, "approve")}
						>
							Approve and create workspace
						</Button>
					</div>
				</div>
			)}
			{decision.isPending && (
				<p role="status" className="text-sm">
					Recording decision…
				</p>
			)}
			{notice && (
				<p role="status" className="text-sm">
					{notice}
				</p>
			)}
			{error && (
				<div className="space-y-2 text-sm">
					<p role="alert" className="text-destructive">
						{error}
					</p>
					<Button size="sm" variant="outline" onClick={() => void review.refetch()}>
						Refresh application
					</Button>
				</div>
			)}
		</section>
	)
}

export function ApplicantReview({ reviewerId }: { reviewerId: string }) {
	const [selection, setSelection] = useState<string>()
	const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
	const cursor = cursors.at(-1)
	const queue = useQuery({
		...orpc.applicantOnboarding.listReview.queryOptions({ input: { cursor } }),
		queryKey: ["applicant-review-queue", reviewerId, cursor],
		gcTime: 0,
		retry: false,
	})
	const nextCursor = queue.data?.nextCursor

	return (
		<main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
			<header className="space-y-2">
				<h1 className="text-2xl font-semibold">Onboarding applications</h1>
				<p className="text-muted-foreground text-sm">
					Review submitted documents, request corrections, or approve access to an accounting
					workspace.
				</p>
			</header>
			<div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
				<section
					className="min-w-0 space-y-3 rounded-lg border p-4"
					aria-labelledby="onboarding-queue-title"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h2 id="onboarding-queue-title" className="font-semibold">
							Applications
						</h2>
						<Button
							size="sm"
							variant="outline"
							disabled={queue.isFetching}
							onClick={() => void queue.refetch()}
						>
							Refresh
						</Button>
					</div>
					{queue.isPending && (
						<p role="status" className="text-sm">
							Loading applications…
						</p>
					)}
					{queue.isError && (
						<p role="alert" className="text-destructive text-sm">
							Could not load applications.
						</p>
					)}
					{queue.data?.items.length === 0 && (
						<p className="text-muted-foreground text-sm">No applications to review yet.</p>
					)}
					<ul className="space-y-2">
						{queue.data?.items.map(entry => (
							<li key={entry.userId}>
								<button
									type="button"
									className="hover:bg-muted aria-pressed:bg-muted flex w-full min-w-0 flex-col items-start gap-1 rounded-md border p-3 text-left text-sm"
									aria-pressed={selection === entry.userId}
									onClick={() => setSelection(entry.userId)}
								>
									<span className="font-medium [overflow-wrap:anywhere]">
										{entry.legalName || entry.name}
									</span>
									<span className="text-muted-foreground break-all">{entry.email}</span>
									<span className="text-muted-foreground text-xs">{statusLabel[entry.status]}</span>
									{entry.submittedAt && (
										<time className="text-muted-foreground text-xs" dateTime={entry.submittedAt}>
											{dateFormat.format(new Date(entry.submittedAt))}
										</time>
									)}
								</button>
							</li>
						))}
					</ul>
					{(cursors.length > 1 || nextCursor) && (
						<div className="flex flex-wrap gap-2">
							<Button
								size="sm"
								variant="outline"
								disabled={cursors.length === 1}
								onClick={() => setCursors(current => current.slice(0, -1))}
							>
								Previous
							</Button>
							<Button
								size="sm"
								variant="outline"
								disabled={!nextCursor}
								onClick={() => nextCursor && setCursors(current => [...current, nextCursor])}
							>
								Next
							</Button>
						</div>
					)}
				</section>
				{selection ? (
					<ApplicationReviewPanel key={selection} reviewerId={reviewerId} userId={selection} />
				) : (
					<p className="text-muted-foreground rounded-lg border p-5 text-sm">
						Select an application to review its details and documents.
					</p>
				)}
			</div>
		</main>
	)
}
