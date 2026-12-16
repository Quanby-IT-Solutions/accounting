"use client"

import { useState, type CSSProperties } from "react"
import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type {
	ApplicantApplication,
	ApplicantCorrection,
	ApplicantDetails,
	ApplicantDocumentKind,
	ApplicantStatus,
} from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/core/components/ui/alert-dialog"
import { Button } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import {
	ApplicationDocuments,
	documentTitle,
} from "@/features/landing/components/marketing-onboarding-documents"
import { StatusPill } from "@/features/system-admin/components/status-pill"

import { detailLabels, detailText, statusLabel } from "../lib/application-labels"
import {
	reviewActionClass,
	reviewDetailClass,
	reviewFactsClass,
	reviewFooterClass,
	reviewListClass,
	reviewPanelClass,
	reviewSplitClass,
	useReviewDetail,
} from "../lib/review-panes"
import { ApplicationQueue } from "./application-queue"
import { ApplicationRevision } from "./application-revision"
import { CorrectionRequestDialog } from "./correction-request-dialog"

/** The shared document cards read this marketing colour. */
const documentTheme = { "--marketing-border": "var(--border)" } as CSSProperties

function ApplicationFacts({ details }: { details: ApplicantDetails }) {
	return (
		<dl className={reviewFactsClass}>
			{(Object.keys(detailLabels) as (keyof ApplicantDetails)[]).map(key => {
				const display = detailText(details[key])
				return display ? (
					<div key={key} className="min-w-0 text-sm">
						<dt className="text-muted-foreground text-xs">{detailLabels[key]}</dt>
						<dd className="mt-1 font-medium [overflow-wrap:anywhere] whitespace-pre-line">
							{display}
						</dd>
					</div>
				) : null
			})}
		</dl>
	)
}

function ApplicationReviewPanel({ reviewerId, userId }: { reviewerId: string; userId: string }) {
	const [asking, setAsking] = useState<"approve" | "request_changes">()
	const [notice, setNotice] = useState<{ text: string; status: ApplicantStatus }>()
	const [error, setError] = useState("")
	const queryClient = useQueryClient()
	const queryKey = ["applicant-review-record", reviewerId, userId] as const
	const review = useQuery({
		...orpc.applicantOnboarding.getReview.queryOptions({ input: { userId } }),
		queryKey,
		gcTime: 0,
		retry: false,
		// Shows the updates on their own once the applicant resubmits.
		refetchInterval: query => (query.state.data?.status === "changes_requested" ? 10_000 : false),
	})
	const decision = useMutation({
		...orpc.applicantOnboarding.decide.mutationOptions(),
		gcTime: 0,
		networkMode: "always",
		retry: false,
	})

	async function decide(
		application: ApplicantApplication,
		action: "approve" | "request_changes",
		request: { corrections?: ApplicantCorrection[]; note?: string } = {}
	) {
		setAsking(undefined)
		setNotice(undefined)
		setError("")
		try {
			const result = await decision.mutateAsync({
				userId,
				version: application.version,
				decision: action,
				...request,
			})
			queryClient.setQueryData(queryKey, result)
			void queryClient.invalidateQueries({ queryKey: ["applicant-review-queue", reviewerId] })
			setNotice({
				status: result.status,
				text:
					action === "approve"
						? "Application approved and workspace created. The applicant will be emailed."
						: "Corrections requested. The applicant will be emailed.",
			})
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
			<p role="status" className="bg-card text-muted-foreground rounded-2xl border p-6 text-sm">
				Loading application…
			</p>
		)
	if (review.isError || !review.data) {
		return (
			<div className="bg-card space-y-3 rounded-2xl border p-6 text-sm">
				<p role="alert">Could not load this application.</p>
				<Button variant="outline" onClick={() => void review.refetch()}>
					Retry
				</Button>
			</div>
		)
	}

	const application = review.data
	const businessName = application.details.legalName || application.name
	return (
		<section className={reviewPanelClass} aria-labelledby="review-applicant-title">
			<header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b p-5 sm:p-6">
				<div className="min-w-0">
					<h2
						id="review-applicant-title"
						className="text-xl font-semibold [overflow-wrap:anywhere]"
					>
						{businessName}
					</h2>
					<p className="text-muted-foreground mt-1 text-sm break-all">{application.email}</p>
				</div>
				<StatusPill
					status={application.status}
					label={
						application.status === "submitted" && application.revision
							? "Resubmitted, pending review"
							: statusLabel[application.status]
					}
				/>
			</header>

			<div className="min-h-0 overflow-y-auto overscroll-contain">
				<div className="space-y-8 p-5 sm:p-6">
					{notice?.status === application.status ? (
						<p
							role="status"
							className="rounded-xl border border-emerald-600/25 bg-emerald-600/10 p-4 text-sm"
						>
							{notice.text}
						</p>
					) : null}
					{application.status === "submitted" && application.revision ? (
						<ApplicationRevision application={application} revision={application.revision} />
					) : null}
					{application.reviewNote || application.corrections?.length ? (
						<div className="bg-muted space-y-2 rounded-xl p-4 text-sm">
							<h3 className="font-medium">What you told the applicant</h3>
							{application.corrections?.length ? (
								<ul className="list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
									{application.corrections.map(({ item, remark }) => (
										<li key={item}>
											<span className="font-medium">
												{item in detailLabels
													? detailLabels[item as keyof ApplicantDetails]
													: documentTitle(item as ApplicantDocumentKind)}
											</span>
											{remark ? `: ${remark}` : null}
										</li>
									))}
								</ul>
							) : null}
							{application.reviewNote ? (
								<p className="text-muted-foreground [overflow-wrap:anywhere] whitespace-pre-line">
									{application.reviewNote}
								</p>
							) : null}
						</div>
					) : null}
					<div className="space-y-4">
						<h3 className="font-semibold">Business details</h3>
						<ApplicationFacts details={application.details} />
					</div>
					<div
						className="space-y-4 [&_ul]:justify-start! xl:[&>div]:grid-cols-2!"
						style={documentTheme}
					>
						<h3 className="font-semibold">Documents</h3>
						{application.status === "changes_requested" ? (
							<p className="text-muted-foreground text-sm">
								Documents will be available when the applicant resubmits.
							</p>
						) : (
							<ApplicationDocuments application={application} />
						)}
					</div>
					{error ? (
						<div className="border-destructive/25 bg-destructive/10 space-y-3 rounded-xl border p-4 text-sm">
							<p role="alert" className="text-destructive">
								{error}
							</p>
							<Button variant="outline" onClick={() => void review.refetch()}>
								Refresh application
							</Button>
						</div>
					) : null}
				</div>
			</div>

			{application.status === "submitted" ? (
				<footer className={reviewFooterClass}>
					{decision.isPending ? (
						<p role="status" className="text-muted-foreground text-sm sm:mr-auto">
							Recording decision…
						</p>
					) : null}
					<Button
						variant="outline"
						className={reviewActionClass}
						disabled={decision.isPending}
						onClick={() => setAsking("request_changes")}
					>
						Request corrections
					</Button>
					<Button
						className={reviewActionClass}
						disabled={decision.isPending}
						onClick={() => setAsking("approve")}
					>
						Approve and create workspace
					</Button>
				</footer>
			) : null}

			<AlertDialog
				open={asking === "approve"}
				onOpenChange={open => setAsking(open ? "approve" : undefined)}
			>
				<AlertDialogContent className="data-[size=default]:max-w-[min(20rem,calc(100%-2rem))] data-[size=default]:sm:max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-semibold">
							Approve {businessName}?
						</AlertDialogTitle>
						<AlertDialogDescription className="[overflow-wrap:anywhere]">
							This creates the company workspace and emails {application.email}. You can’t undo it
							here.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="-mx-4 -mb-4">
						<AlertDialogCancel className="h-11 sm:h-8">Cancel</AlertDialogCancel>
						<AlertDialogAction
							className="h-11 sm:h-8"
							onClick={() => void decide(application, "approve")}
						>
							Approve
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<CorrectionRequestDialog
				// A new submission starts with nothing ticked.
				key={application.version}
				application={application}
				open={asking === "request_changes"}
				onOpenChange={open => setAsking(open ? "request_changes" : undefined)}
				onSend={request => void decide(application, "request_changes", request)}
			/>
		</section>
	)
}

export function ApplicantReview({ reviewerId }: { reviewerId: string }) {
	const [selection, setSelection] = useState<string>()
	const [collapsed, setCollapsed] = useState(false)
	const detail = useReviewDetail("application-queue")

	return (
		<PsmsModulePage
			title="Onboarding applications"
			description="Check the details and documents, then approve the workspace or ask for corrections."
		>
			{collapsed ? (
				<Button
					variant="outline"
					className="mb-4 hidden h-10 px-4 md:inline-flex"
					aria-expanded={false}
					aria-controls="application-queue"
					onClick={() => setCollapsed(false)}
				>
					<HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" />
					Show applications
				</Button>
			) : null}
			<div data-detail={detail.open ? "open" : "closed"} className={reviewSplitClass(!collapsed)}>
				<ApplicationQueue
					reviewerId={reviewerId}
					selected={selection}
					onSelect={setSelection}
					onOpen={detail.show}
					collapsed={collapsed}
					onCollapse={() => setCollapsed(true)}
					className={reviewListClass}
				/>
				<div className={reviewDetailClass}>
					<Button
						ref={detail.backRef}
						variant="outline"
						className="mb-3 h-11 w-fit max-w-full px-3 md:hidden"
						onClick={detail.hide}
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
						Back to applications
					</Button>
					{selection ? (
						<ApplicationReviewPanel key={selection} reviewerId={reviewerId} userId={selection} />
					) : (
						<p className="bg-card text-muted-foreground rounded-2xl border p-10 text-center text-sm">
							Choose an application to see its details.
						</p>
					)}
				</div>
			</div>
		</PsmsModulePage>
	)
}
