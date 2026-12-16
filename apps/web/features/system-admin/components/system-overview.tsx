"use client"

import type { Route } from "next"
import Link from "next/link"
import {
	Building03Icon,
	Invoice01Icon,
	Store01Icon,
	TaskDone01Icon,
	UserGroupIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useQuery } from "@tanstack/react-query"

import { BRANCH_REQUESTS_ROUTE, ONBOARDING_APPLICATIONS_ROUTE } from "@repo/contracts"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"

import { formatActivity, formatBusinessDate, formatInstant, formatPeso } from "../lib/format"
import { StatusPill } from "./status-pill"

export function SystemOverview() {
	const result = useQuery({
		...orpc.systemAdmin.overview.queryOptions(),
		refetchInterval: 30_000,
		retry: false,
	})
	const branchRequests = useQuery({
		...orpc.branchRequests.listReview.queryOptions({ input: {} }),
		refetchInterval: 30_000,
		retry: false,
	})
	const data = result.data
	const cards = [
		{
			label: "Applications to review",
			value: data?.pendingApplications,
			href: ONBOARDING_APPLICATIONS_ROUTE,
			icon: TaskDone01Icon,
		},
		{
			label: "Branch requests to review",
			value: branchRequests.data?.pending,
			href: BRANCH_REQUESTS_ROUTE,
			icon: Store01Icon,
		},
		{
			label: "Active companies",
			value: data?.companies,
			href: "/system-admin/companies",
			icon: Building03Icon,
		},
		{
			label: "Issued invoices",
			value: data?.issuedInvoices,
			href: "/system-admin/invoices",
			icon: Invoice01Icon,
		},
		{ label: "Users", value: data?.users, href: "/system-admin/users", icon: UserGroupIcon },
	]

	return (
		<PsmsModulePage title="Overview" description="What’s happening across every company.">
			<div className="space-y-6">
				{result.isError ? (
					<div role="alert" className="space-y-3 rounded-xl border p-6 text-sm">
						<p>We couldn’t load the overview.</p>
						<Button variant="outline" onClick={() => void result.refetch()}>
							Try again
						</Button>
					</div>
				) : null}
				<div className="grid grid-cols-2 gap-4 xl:grid-cols-5 [&>a:last-child]:col-span-2 xl:[&>a:last-child]:col-span-1">
					{cards.map(card => (
						<Link
							key={card.label}
							href={card.href as Route}
							className="focus-visible:ring-ring rounded-2xl outline-none focus-visible:ring-2 [&>dl]:h-full [&>dl]:transition-colors hover:[&>dl]:border-emerald-600/50"
						>
							<DirectorySummaryCard
								label={card.label}
								value={card.value?.toLocaleString("en-PH") ?? "—"}
								icon={<HugeiconsIcon icon={card.icon} aria-hidden="true" />}
							/>
						</Link>
					))}
				</div>

				<div className="grid items-start gap-4 xl:grid-cols-2">
					<section aria-labelledby="recent-invoices" className="bg-card min-w-0 rounded-2xl border">
						<div className="flex items-center justify-between gap-3 border-b px-5 py-3">
							<h2 id="recent-invoices" className="font-semibold">
								Latest invoices
							</h2>
							<Link
								href={"/system-admin/invoices" as Route}
								className={buttonVariants({ variant: "ghost" })}
							>
								View all
							</Link>
						</div>
						<ul className="divide-border divide-y">
							{data?.recentInvoices.map(invoice => (
								<li
									key={invoice.id}
									className="flex items-center justify-between gap-4 px-5 py-3 text-sm"
								>
									<span className="min-w-0">
										<span className="block truncate font-medium">{invoice.companyName}</span>
										<span className="text-muted-foreground block truncate text-xs">
											{invoice.number} · {formatBusinessDate(invoice.issueDate)}
										</span>
									</span>
									<span className="flex shrink-0 flex-col items-end gap-1">
										<span className="font-medium tabular-nums">
											{formatPeso(invoice.netAmount)}
										</span>
										<StatusPill status={invoice.status} />
									</span>
								</li>
							))}
							<EmptyRow show={data?.recentInvoices.length === 0} loading={result.isPending}>
								No invoices yet.
							</EmptyRow>
						</ul>
					</section>

					<section aria-labelledby="recent-activity" className="bg-card min-w-0 rounded-2xl border">
						<div className="flex items-center justify-between gap-3 border-b px-5 py-3">
							<h2 id="recent-activity" className="font-semibold">
								Latest activity
							</h2>
							<Link
								href={"/system-admin/audit-trail" as Route}
								className={buttonVariants({ variant: "ghost" })}
							>
								View all
							</Link>
						</div>
						<ul className="divide-border divide-y">
							{data?.recentActivity.map(event => (
								<li key={event.id} className="px-5 py-3 text-sm">
									<p className="line-clamp-1 font-medium [overflow-wrap:anywhere]">
										{formatActivity(event.activity)}
									</p>
									<p className="text-muted-foreground mt-0.5 truncate text-xs">
										{[event.userName ?? "System", event.companyName, formatInstant(event.createdAt)]
											.filter(Boolean)
											.join(" · ")}
									</p>
								</li>
							))}
							<EmptyRow show={data?.recentActivity.length === 0} loading={result.isPending}>
								No activity yet.
							</EmptyRow>
						</ul>
					</section>
				</div>
			</div>
		</PsmsModulePage>
	)
}

function EmptyRow({
	show,
	loading,
	children,
}: {
	show: boolean
	loading: boolean
	children: string
}) {
	if (!show && !loading) return null
	return (
		<li className="text-muted-foreground px-5 py-10 text-center text-sm">
			{loading ? "Loading…" : children}
		</li>
	)
}
