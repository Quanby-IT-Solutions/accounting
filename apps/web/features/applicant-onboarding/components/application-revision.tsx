import type {
	ApplicantApplication,
	ApplicantDetails,
	ApplicantDocumentKind,
	ApplicantRevision,
} from "@repo/contracts"

import { documentTitle } from "@/features/landing/components/marketing-onboarding-documents"
import { StatusPill } from "@/features/system-admin/components/status-pill"

import { applicantStoreSelection, detailLabels, detailText } from "../lib/application-labels"

const submittedOn = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

function isDetail(item: string): item is keyof ApplicantDetails {
	return item in detailLabels
}

function Change({
	change,
	details,
}: {
	change: ApplicantRevision["changes"][number]
	details: ApplicantDetails
}) {
	const { item, remark, requested, changed, before } = change
	const reviewDetails = { ...details, ...applicantStoreSelection(details) }
	return (
		<li className="bg-card space-y-2 rounded-xl border p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h4 className="font-medium">
					{isDetail(item) ? detailLabels[item] : documentTitle(item as ApplicantDocumentKind)}
				</h4>
				<StatusPill
					status={changed === false ? "submitted" : "approved"}
					label={changed === false ? "Not changed" : changed ? "Updated" : "Resubmitted"}
				/>
			</div>
			{requested && remark ? (
				<p className="text-muted-foreground whitespace-pre-line">You asked: {remark}</p>
			) : null}
			{isDetail(item) ? (
				<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
					{changed ? (
						<>
							<dt className="text-muted-foreground">Before</dt>
							<dd className="text-muted-foreground whitespace-pre-line line-through">
								{before || "Blank"}
							</dd>
						</>
					) : null}
					<dt className="text-muted-foreground">Now</dt>
					<dd className="font-medium whitespace-pre-line">
						{detailText(reviewDetails[item]) || "Blank"}
					</dd>
				</dl>
			) : changed ? (
				<p>The applicant changed the files. Check them under Documents.</p>
			) : null}
		</li>
	)
}

/** Shows the reviewer what the applicant did about the last correction request. */
export function ApplicationRevision({
	application,
	revision,
}: {
	application: ApplicantApplication
	revision: ApplicantRevision
}) {
	const requested = revision.changes.filter(change => change.requested)
	const others = revision.changes.filter(change => !change.requested)
	const updated = revision.changes.some(change => change.changed !== false)
	const untouched = requested.filter(change => change.changed === false).length

	return (
		<section
			aria-labelledby="application-revision-title"
			className="space-y-4 rounded-xl border border-emerald-600/25 bg-emerald-600/10 p-4 text-sm [overflow-wrap:anywhere] sm:p-5"
		>
			<div className="space-y-1">
				<h3 id="application-revision-title" className="text-base font-semibold">
					{updated
						? "The applicant updated this application"
						: "The applicant resubmitted this application"}
				</h3>
				<p>
					{application.submittedAt
						? `Resubmitted ${submittedOn.format(new Date(application.submittedAt))}. `
						: null}
					{untouched
						? `Not changed: ${untouched} of ${requested.length} requested ${requested.length === 1 ? "item" : "items"}.`
						: updated
							? "Check the updates below."
							: "No details or files were changed."}
				</p>
			</div>
			{revision.note ? (
				<p className="whitespace-pre-line">
					<span className="font-medium">Your note:</span> {revision.note}
				</p>
			) : null}
			{requested.length ? (
				<ul className="space-y-2">
					{requested.map(change => (
						<Change key={change.item} change={change} details={application.details} />
					))}
				</ul>
			) : null}
			{others.length ? (
				<div className="space-y-2">
					<p className="font-medium">
						{requested.length ? "Also changed, though you didn’t ask" : "What changed"}
					</p>
					<ul className="space-y-2">
						{others.map(change => (
							<Change key={change.item} change={change} details={application.details} />
						))}
					</ul>
				</div>
			) : null}
		</section>
	)
}
