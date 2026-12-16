"use client"

import { useState, type CSSProperties } from "react"
import { ArrowLeft01Icon, ArrowRight01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query"

import {
	BRANCH_DOCUMENT_LABELS,
	BRANCH_REQUIRED_DOCUMENTS,
	BranchDocumentKindSchema,
	type BranchDecision,
	type BranchRequest,
	type BranchRequestItem,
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
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { cn } from "@/core/lib/utils"
import { orpc } from "@/services/orpc/client"
import { CorrectionDialog } from "@/features/applicant-onboarding/components/correction-request-dialog"
import {
	reviewActionClass,
	reviewDetailClass,
	reviewFactsClass,
	reviewFooterClass,
	reviewListClass,
	reviewPanelClass,
	reviewSplitClass,
	useReviewDetail,
} from "@/features/applicant-onboarding/lib/review-panes"
import { DocumentFiles } from "@/features/landing/components/marketing-onboarding-documents"
import { StatusPill } from "@/features/system-admin/components/status-pill"

import { branchDetailKeys, branchItemLabels, branchRequestStatus } from "../lib/branch-requests"

const PAGE_SIZE = 10
/** The shared file cards read this marketing colour. */
const documentTheme = { "--marketing-border": "var(--border)" } as CSSProperties
const sentOn = new Intl.DateTimeFormat("en-PH", {
	dateStyle: "medium",
	timeStyle: "short",
	timeZone: "Asia/Manila",
})

export function BranchReview({ reviewerId }: { reviewerId: string }) {
	const [text, setText] = useState("")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [selection, setSelection] = useState<BranchRequest>()
	const detail = useReviewDetail("branch-request-queue")
	const queue = useQuery({
		...orpc.branchRequests.listReview.queryOptions({
			input: { page, search: search || undefined },
		}),
		queryKey: ["branch-review-queue", reviewerId, page, search],
		placeholderData: keepPreviousData,
		refetchInterval: 10_000,
		gcTime: 0,
		retry: false,
	})
	const requests = queue.data?.items ?? []
	const pages = Math.max(1, Math.ceil((queue.data?.total ?? 0) / PAGE_SIZE))
	// The one being read stays open even when the list moves on without it.
	const listed = requests.find(request => request.id === selection?.id)
	const selected =
		listed && listed.version >= (selection?.version ?? 0) ? listed : (selection ?? requests[0])

	function find(value: string) {
		setSearch(value.trim())
		setPage(1)
	}

	return (
		<PsmsModulePage
			title="Branch requests"
			description="Check the branch against its BIR documents, then approve it or ask for corrections."
		>
			<div data-detail={detail.open ? "open" : "closed"} className={reviewSplitClass(true)}>
				<section
					id="branch-request-queue"
					aria-label="Branch requests"
					className={cn("bg-card min-w-0 overflow-hidden rounded-2xl border", reviewListClass)}
				>
					<form
						role="search"
						className="flex gap-2 border-b p-4"
						onSubmit={event => {
							event.preventDefault()
							find(text)
						}}
					>
						<Input
							type="search"
							value={text}
							onChange={event => {
								setText(event.currentTarget.value)
								if (!event.currentTarget.value) find("")
							}}
							aria-label="Search branch requests"
							placeholder="Company or branch"
							maxLength={120}
							className="h-11 min-w-0 flex-1 sm:h-10"
						/>
						<Button type="submit" className="h-11 shrink-0 px-3 sm:h-10 lg:px-4">
							<HugeiconsIcon icon={Search01Icon} aria-hidden="true" />
							Search
						</Button>
					</form>
					{queue.isError ? (
						<div className="space-y-3 p-4 text-sm">
							<p role="alert" className="text-destructive">
								Could not load branch requests.
							</p>
							<Button variant="outline" onClick={() => void queue.refetch()}>
								Retry
							</Button>
						</div>
					) : requests.length ? (
						<ul className={cn("divide-border divide-y", queue.isPlaceholderData && "opacity-60")}>
							{requests.map(request => {
								const open = request.id === selected?.id
								return (
									<li key={request.id}>
										<button
											type="button"
											aria-current={open ? "true" : undefined}
											onClick={() => {
												setSelection(request)
												detail.show()
											}}
											className={cn(
												"hover:bg-muted/60 focus-visible:ring-ring flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset",
												open && "bg-muted shadow-[inset_3px_0_0_var(--primary)]"
											)}
										>
											<span className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
												<span className="block font-medium">
													{request.details.code} · {request.details.name}
												</span>
												<span className="text-muted-foreground block text-xs">
													{request.companyName}
												</span>
											</span>
											<StatusPill status={request.status} label={branchRequestStatus(request)} />
										</button>
									</li>
								)
							})}
						</ul>
					) : (
						<p className="text-muted-foreground px-4 py-10 text-center text-sm">
							{queue.isPending
								? "Loading branch requests…"
								: search
									? `Nothing matches “${search}”.`
									: "No branch requests yet. New ones appear here on their own."}
						</p>
					)}
					{pages > 1 ? (
						<nav
							aria-label="Branch request pages"
							className="flex items-center justify-between gap-2 border-t p-3"
						>
							<Button
								variant="outline"
								size="icon"
								className="max-sm:size-11"
								aria-label="Previous page"
								disabled={page <= 1}
								onClick={() => setPage(page - 1)}
							>
								<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
							</Button>
							<p role="status" className="text-muted-foreground text-sm tabular-nums">
								Page {page} of {pages}
							</p>
							<Button
								variant="outline"
								size="icon"
								className="max-sm:size-11"
								aria-label="Next page"
								disabled={page >= pages}
								onClick={() => setPage(page + 1)}
							>
								<HugeiconsIcon icon={ArrowRight01Icon} aria-hidden="true" />
							</Button>
						</nav>
					) : null}
				</section>
				<div className={reviewDetailClass}>
					<Button
						ref={detail.backRef}
						variant="outline"
						className="mb-3 h-11 w-fit max-w-full px-3 md:hidden"
						onClick={detail.hide}
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} aria-hidden="true" />
						Back to requests
					</Button>
					{selected ? (
						<BranchReviewPanel
							key={selected.id}
							request={selected}
							onDecided={request => {
								setSelection(request)
								void queue.refetch()
							}}
							onRefresh={() => {
								setSelection(undefined)
								void queue.refetch()
							}}
						/>
					) : (
						<p className="bg-card text-muted-foreground rounded-2xl border p-10 text-center text-sm">
							Choose a request to see its details.
						</p>
					)}
				</div>
			</div>
		</PsmsModulePage>
	)
}

function BranchReviewPanel({
	request,
	onDecided,
	onRefresh,
}: {
	request: BranchRequest
	onDecided: (request: BranchRequest) => void
	onRefresh: () => void
}) {
	const [asking, setAsking] = useState<BranchDecision["decision"]>()
	const decision = useMutation({
		...orpc.branchRequests.decide.mutationOptions(),
		networkMode: "always",
		retry: false,
		onSuccess: onDecided,
	})
	const { details, documents, current } = request
	const isNew = request.type === "new"
	const title = `${details.code} · ${details.name}`

	function decide(choice: Omit<BranchDecision, "id" | "version">) {
		setAsking(undefined)
		decision.mutate({ id: request.id, version: request.version, ...choice })
	}

	return (
		<section className={reviewPanelClass} aria-labelledby="branch-review-title">
			<header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b p-5 sm:p-6">
				<div className="min-w-0 [overflow-wrap:anywhere]">
					<h2 id="branch-review-title" className="text-xl font-semibold">
						{title}
					</h2>
					<p className="mt-1 text-sm">
						{isNew ? "New branch" : "Change to an approved branch"} of{" "}
						<span className="font-medium">{request.companyName}</span>
					</p>
					<p className="text-muted-foreground mt-1 text-sm">
						Sent by {request.requestedBy.name} ({request.requestedBy.email}),{" "}
						{sentOn.format(new Date(request.submittedAt))}
					</p>
				</div>
				<StatusPill status={request.status} label={branchRequestStatus(request)} />
			</header>

			<div className="min-h-0 overflow-y-auto overscroll-contain">
				<div className="space-y-8 p-5 text-sm sm:p-6">
					{decision.isSuccess && request.status !== "submitted" ? (
						<p
							role="status"
							className="rounded-xl border border-emerald-600/25 bg-emerald-600/10 p-4"
						>
							{request.status === "approved"
								? isNew
									? "Branch approved and added. The client will be emailed to set up its invoice numbers."
									: "Change approved and applied. The client will be emailed."
								: "Corrections requested. The client will be emailed."}
						</p>
					) : null}
					{request.status === "submitted" && request.updated ? (
						<div className="space-y-1 rounded-xl border border-emerald-600/25 bg-emerald-600/10 p-4">
							<h3 className="font-semibold">The client sent this again after your corrections</h3>
							<p>
								{request.updated.length
									? `Updated: ${request.updated.map(item => branchItemLabels[item]).join(", ")}.`
									: "No details or files were changed."}
							</p>
						</div>
					) : null}
					{request.corrections.length || request.reviewNote ? (
						<div className="bg-muted space-y-2 rounded-xl p-4 [overflow-wrap:anywhere]">
							<h3 className="font-medium">What you told the client</h3>
							{request.corrections.length ? (
								<ul className="list-disc space-y-1 pl-5">
									{request.corrections.map(({ item, remark }) => (
										<li key={item}>
											<span className="font-medium">{branchItemLabels[item]}</span>
											{remark ? `: ${remark}` : null}
											{request.updated && !request.updated.includes(item) ? (
												<span className="text-muted-foreground"> (not changed)</span>
											) : null}
										</li>
									))}
								</ul>
							) : null}
							{request.reviewNote ? (
								<p className="whitespace-pre-line">{request.reviewNote}</p>
							) : null}
						</div>
					) : null}

					<div className="space-y-4">
						<h3 className="text-base font-semibold">Registered details</h3>
						<dl className={reviewFactsClass}>
							{branchDetailKeys.map(key => {
								const before = current?.[key]
								return (
									<div
										key={key}
										className={cn("min-w-0", key === "address" && "@min-[36rem]/review:col-span-2")}
									>
										<dt className="text-muted-foreground text-xs">{branchItemLabels[key]}</dt>
										<dd className="mt-1 [overflow-wrap:anywhere]">
											<span className="font-medium">{details[key]}</span>
											{before !== undefined && before !== details[key] ? (
												<span className="text-muted-foreground block">
													Now: {before || "blank"}
												</span>
											) : null}
										</dd>
									</div>
								)
							})}
						</dl>
					</div>

					<div className="space-y-4 [&_ul]:justify-start!" style={documentTheme}>
						<h3 className="text-base font-semibold">Documents</h3>
						{BranchDocumentKindSchema.options.map(kind => {
							const files = documents.filter(document => document.kind === kind)
							return (
								<div key={kind} className="space-y-2">
									<p className="font-medium [overflow-wrap:anywhere]">
										{BRANCH_DOCUMENT_LABELS[kind]}
									</p>
									{files.length ? (
										<DocumentFiles
											title={BRANCH_DOCUMENT_LABELS[kind]}
											documents={files}
											urlOf={id =>
												`/api/v1/onboarding/branch-requests/${request.id}/documents/${id}`
											}
										/>
									) : (
										<p className="text-muted-foreground">
											Not provided
											{BRANCH_REQUIRED_DOCUMENTS.some(item => item === kind) ? "" : " (optional)"}
										</p>
									)}
								</div>
							)
						})}
					</div>

					{decision.isError ? (
						<div className="border-destructive/25 bg-destructive/10 space-y-3 rounded-xl border p-4">
							<p role="alert" className="text-destructive">
								{getApiErrorMessage(
									decision.error,
									"The decision could not be confirmed. Refresh before trying again."
								)}
							</p>
							<Button variant="outline" onClick={onRefresh}>
								Refresh
							</Button>
						</div>
					) : null}
				</div>
			</div>

			{request.status === "submitted" ? (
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
						{isNew ? "Approve branch" : "Approve change"}
					</Button>
				</footer>
			) : null}

			<AlertDialog
				open={asking === "approve"}
				onOpenChange={open => setAsking(open ? "approve" : undefined)}
			>
				<AlertDialogContent className="data-[size=default]:max-w-[min(20rem,calc(100%-2rem))] data-[size=default]:sm:max-w-md">
					<AlertDialogHeader>
						<AlertDialogTitle className="text-base font-semibold [overflow-wrap:anywhere]">
							Approve {title}?
						</AlertDialogTitle>
						<AlertDialogDescription className="[overflow-wrap:anywhere]">
							{isNew
								? `This adds the branch to ${request.companyName}. It can issue invoices once the client sets its number ranges.`
								: `This replaces the branch’s current details for ${request.companyName}. Invoices already issued don’t change.`}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter className="-mx-4 -mb-4">
						<AlertDialogCancel className="h-11 sm:h-8">Cancel</AlertDialogCancel>
						<AlertDialogAction
							className="h-11 sm:h-8"
							onClick={() => decide({ decision: "approve" })}
						>
							Approve
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>

			<CorrectionDialog<BranchRequestItem>
				// A new submission starts with nothing ticked.
				key={request.version}
				sender="client"
				groups={[
					{
						title: "Registered details",
						choices: branchDetailKeys
							// An approved branch keeps its code.
							.filter(key => isNew || key !== "code")
							.map(key => ({ item: key, label: branchItemLabels[key], current: details[key] })),
					},
					{
						title: "Documents",
						choices: BranchDocumentKindSchema.options.map(kind => ({
							item: kind,
							label: branchItemLabels[kind],
							current: documents.find(item => item.kind === kind)?.name ?? "Not provided",
						})),
					},
				]}
				open={asking === "request_changes"}
				onOpenChange={open => setAsking(open ? "request_changes" : undefined)}
				onSend={({ corrections, note }) =>
					decide({ decision: "request_changes", corrections, note })
				}
			/>
		</section>
	)
}
