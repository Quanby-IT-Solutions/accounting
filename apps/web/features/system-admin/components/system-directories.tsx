"use client"

import { useState } from "react"
import type { Route } from "next"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { keepPreviousData, useQuery } from "@tanstack/react-query"

import { APP_ROLE_LABELS, SUPERADMIN_LABEL } from "@repo/contracts"

import { Button, buttonVariants } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"
import type { V1Inputs, V1Outputs } from "@/services/orpc/contract-types"

import {
	formatActivity,
	formatBusinessDate,
	formatInstant,
	formatLabel,
	formatPeso,
} from "../lib/format"
import { Facts, RecordDirectory, useDirectoryInput } from "./record-directory"
import { StatusPill } from "./status-pill"

type Outputs = V1Outputs["systemAdmin"]
type InvoiceRow = Outputs["invoices"]["items"][number]
type AuditRow = Outputs["auditTrail"]["items"][number]
type InvoiceStatus = NonNullable<V1Inputs["systemAdmin"]["invoices"]["status"]>

const invoiceStatuses: InvoiceStatus[] = [
	"draft",
	"posted",
	"partially_paid",
	"paid",
	"refunded",
	"voided",
	"cancelled",
]
const listOptions = { placeholderData: keepPreviousData, retry: false, staleTime: 10_000 } as const

const ACCESS_LABELS: Record<Outputs["users"]["items"][number]["access"], string> = {
	system_administrator: SUPERADMIN_LABEL,
	administrator: APP_ROLE_LABELS.super_administrator,
	staff: APP_ROLE_LABELS.accountant,
	applicant: "Applicant",
}

/** Set by the links in a company's details. */
function useCompanyFilter() {
	const companyId = useSearchParams().get("company") ?? undefined
	const router = useRouter()
	return {
		companyId,
		chip: companyId ? (
			<Button
				variant="outline"
				className="h-10"
				onClick={() => router.replace(window.location.pathname as Route)}
			>
				One company only · Show all
			</Button>
		) : null,
	}
}

export function CompanyDirectory() {
	const input = useDirectoryInput()
	const result = useQuery({
		...orpc.systemAdmin.companies.queryOptions({ input: input.query }),
		...listOptions,
	})
	return (
		<RecordDirectory
			title="Companies"
			description="Every company workspace on the system."
			searchLabel="Search by name or TIN"
			input={input}
			result={result}
			emptyText="No companies yet."
			columns={[
				{ header: "Company", cell: item => item.legalName },
				{ header: "TIN", short: true, cell: item => item.tin, wideOnly: true },
				{ header: "Status", cell: item => <StatusPill status={item.workspaceStatus} /> },
				{ header: "Users", cell: item => item.userCount, align: "right", wideOnly: true },
				{
					header: "Issued invoices",
					cell: item => `${item.invoiceCount} issued`,
					align: "right",
				},
				{
					header: "Created",
					short: true,
					cell: item => formatInstant(item.createdAt),
					wideOnly: true,
				},
			]}
			detailTitle={item => item.legalName}
			detailDescription={item => item.tradeName}
			detail={item => (
				<>
					<Facts
						items={[
							["Workspace", <StatusPill key="status" status={item.workspaceStatus} />],
							["Setup", formatLabel(item.setupStatus)],
							["TIN", item.tin],
							["Branch code", item.branchCode],
							["Revenue District Office", item.rdoCode],
							["Registered address", item.businessAddress],
							["Email", item.registeredEmail],
							["Phone", item.registeredPhone],
							["Created", formatInstant(item.createdAt)],
						]}
					/>
					<div className="flex flex-wrap gap-2 border-t pt-5">
						{(
							[
								["invoices", `Invoices (${item.invoiceCount} issued)`],
								["users", `Users (${item.userCount})`],
								["customers", "Customers"],
								["audit-trail", "Audit trail"],
							] as const
						).map(([page, label]) => (
							<Link
								key={page}
								href={`/system-admin/${page}?company=${encodeURIComponent(item.id)}` as Route}
								className={buttonVariants({ variant: "outline", className: "h-10" })}
							>
								{label}
							</Link>
						))}
					</div>
				</>
			)}
		/>
	)
}

export function InvoiceDirectory() {
	const input = useDirectoryInput()
	const company = useCompanyFilter()
	const [status, setStatus] = useState<InvoiceStatus | "">("")
	const result = useQuery({
		...orpc.systemAdmin.invoices.queryOptions({
			input: { ...input.query, companyId: company.companyId, status: status || undefined },
		}),
		...listOptions,
	})
	return (
		<RecordDirectory
			title="Invoices"
			description="Invoices from every company, newest first."
			searchLabel="Search by number, company or customer"
			input={input}
			result={result}
			emptyText="No invoices here yet."
			filters={
				<>
					<select
						aria-label="Invoice status"
						value={status}
						onChange={event => {
							setStatus(event.currentTarget.value as InvoiceStatus | "")
							input.setPage(1)
						}}
						className="border-input bg-background focus-visible:ring-ring h-10 rounded-lg border px-3 text-sm outline-none focus-visible:ring-2"
					>
						<option value="">All statuses</option>
						{invoiceStatuses.map(option => (
							<option key={option} value={option}>
								{formatLabel(option)}
							</option>
						))}
					</select>
					{company.chip}
				</>
			}
			columns={[
				{ header: "Invoice", cell: item => item.number },
				{ header: "Company", cell: item => item.companyName },
				{ header: "Customer", cell: item => item.customerName ?? "—", wideOnly: true },
				{
					header: "Date",
					short: true,
					cell: item => formatBusinessDate(item.issueDate),
					wideOnly: true,
				},
				{ header: "Status", cell: item => <StatusPill status={item.status} /> },
				{ header: "Amount", cell: item => formatPeso(item.netAmount), align: "right" },
			]}
			detailTitle={item => `Invoice ${item.number}`}
			detailDescription={item => item.companyName}
			detail={item => <InvoiceDetail key={item.id} invoice={item} />}
		/>
	)
}

function InvoiceDetail({ invoice }: { invoice: InvoiceRow }) {
	const result = useQuery({
		...orpc.systemAdmin.invoice.queryOptions({ input: { id: invoice.id } }),
		retry: false,
	})
	const detail = result.data
	return (
		<>
			<Facts
				items={[
					["Status", <StatusPill key="status" status={invoice.status} />],
					["Invoice date", formatBusinessDate(invoice.issueDate)],
					["Customer", invoice.customerName],
					["Customer TIN", detail?.customerTin],
					["Branch", invoice.branchName],
					["Type", `${formatLabel(invoice.salesType)} sale`],
				]}
			/>
			{result.isPending ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading items…
				</p>
			) : null}
			{result.isError ? (
				<div role="alert" className="space-y-3 text-sm">
					<p>We couldn’t load the items on this invoice.</p>
					<Button variant="outline" onClick={() => void result.refetch()}>
						Try again
					</Button>
				</div>
			) : null}
			{detail ? (
				<>
					<section aria-labelledby="invoice-items" className="space-y-2">
						<h3 id="invoice-items" className="text-sm font-semibold">
							Items
						</h3>
						<ul className="divide-border divide-y rounded-xl border">
							{detail.lines.map(line => (
								<li key={line.lineNo} className="flex justify-between gap-4 p-3 text-sm">
									<span className="min-w-0 [overflow-wrap:anywhere]">
										<span className="block font-medium">{line.description}</span>
										<span className="text-muted-foreground text-xs tabular-nums">
											{line.quantity.replace(/\.?0+$/, "")} {line.unit} ×{" "}
											{formatPeso(line.unitPrice)}
										</span>
									</span>
									<span className="tabular-nums">{formatPeso(line.netAmount)}</span>
								</li>
							))}
							{detail.lines.length === 0 ? (
								<li className="text-muted-foreground p-3 text-sm">No items on this invoice.</li>
							) : null}
						</ul>
					</section>
					<dl className="space-y-2 text-sm">
						{(
							[
								["VATable sales", detail.vatableAmount],
								["VAT-exempt sales", detail.vatExemptAmount],
								["Zero-rated sales", detail.zeroRatedAmount],
								["VAT", detail.outputVatAmount],
								["Discount", detail.discountAmount],
								["Withholding tax", detail.withholdingTax],
								["Invoice total", detail.netAmount],
								["Paid", detail.amountPaid],
								["Balance due", detail.balanceDue],
							] as const
						).map(([label, value]) => (
							<div
								key={label}
								className={
									label === "Invoice total"
										? "flex justify-between gap-4 border-t pt-2 text-base font-semibold"
										: "flex justify-between gap-4"
								}
							>
								<dt className={label === "Invoice total" ? "" : "text-muted-foreground"}>
									{label}
								</dt>
								<dd className="tabular-nums">{formatPeso(value)}</dd>
							</div>
						))}
					</dl>
				</>
			) : null}
		</>
	)
}

export function CustomerDirectory() {
	const input = useDirectoryInput()
	const company = useCompanyFilter()
	const result = useQuery({
		...orpc.systemAdmin.customers.queryOptions({
			input: { ...input.query, companyId: company.companyId },
		}),
		...listOptions,
	})
	return (
		<RecordDirectory
			title="Customers"
			description="Customers saved by every company."
			searchLabel="Search by name, TIN, email or company"
			input={input}
			result={result}
			emptyText="No customers here yet."
			filters={company.chip}
			columns={[
				{ header: "Customer", cell: item => item.name },
				{ header: "Company", cell: item => item.companyName },
				{ header: "Customer no.", cell: item => item.customerNo, wideOnly: true },
				{ header: "TIN", short: true, cell: item => item.tin || "—", wideOnly: true },
				{
					header: "Status",
					cell: item => <StatusPill status={item.isActive ? "active" : "inactive"} />,
				},
			]}
			detailTitle={item => item.name}
			detailDescription={item => item.companyName}
			detail={item => (
				<Facts
					items={[
						["Customer number", item.customerNo],
						["Type", formatLabel(item.type)],
						["TIN", item.tin],
						["Email", item.email],
						["Phone", item.phone],
						["Address", item.address],
						["Added", formatInstant(item.createdAt)],
					]}
				/>
			)}
		/>
	)
}

export function UserDirectory() {
	const input = useDirectoryInput()
	const company = useCompanyFilter()
	const result = useQuery({
		...orpc.systemAdmin.users.queryOptions({
			input: { ...input.query, companyId: company.companyId },
		}),
		...listOptions,
	})
	return (
		<RecordDirectory
			title="Users"
			description="Everyone with an account, including applicants."
			searchLabel="Search by name, email or company"
			input={input}
			result={result}
			emptyText="No users here yet."
			filters={company.chip}
			columns={[
				{ header: "Name", cell: item => item.name },
				{ header: "Email", cell: item => item.email, wideOnly: true },
				{ header: "Company", cell: item => item.companyName ?? "—" },
				{ header: "Role", short: true, cell: item => ACCESS_LABELS[item.access], wideOnly: true },
				{ header: "Status", cell: item => <StatusPill status={item.status} /> },
				{
					header: "Last sign-in",
					short: true,
					cell: item => formatInstant(item.lastLoginAt),
					wideOnly: true,
				},
			]}
			detailTitle={item => item.name}
			detailDescription={item => item.email}
			detail={item => (
				<Facts
					items={[
						["Status", <StatusPill key="status" status={item.status} />],
						["Role", ACCESS_LABELS[item.access]],
						["Company", item.companyName],
						["Branch", item.branchName],
						["Email verified", item.emailVerified ? "Yes" : "No"],
						["Two-factor sign-in", item.twoFactorEnabled ? "On" : "Off"],
						["Last sign-in", formatInstant(item.lastLoginAt)],
						["Account created", formatInstant(item.createdAt)],
					]}
				/>
			)}
		/>
	)
}

function auditValue(value: unknown) {
	if (value === undefined || value === null || value === "") return "—"
	return typeof value === "string" ? value : JSON.stringify(value)
}

function AuditChanges({ event }: { event: AuditRow }) {
	const before = event.oldValues ?? {}
	const after = event.newValues ?? {}
	const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()
	if (fields.length === 0) return null
	return (
		<section aria-labelledby="audit-changes" className="space-y-2">
			<h3 id="audit-changes" className="text-sm font-semibold">
				Recorded values
			</h3>
			<ul className="divide-border divide-y rounded-xl border">
				{fields.map(field => (
					<li key={field} className="space-y-1 p-3 text-sm [overflow-wrap:anywhere]">
						<p className="text-muted-foreground text-xs">{field}</p>
						{event.oldValues ? (
							<p>
								<span className="text-muted-foreground">Before: </span>
								{auditValue(before[field])}
							</p>
						) : null}
						<p>
							{event.oldValues ? <span className="text-muted-foreground">After: </span> : null}
							{auditValue(after[field])}
						</p>
					</li>
				))}
			</ul>
		</section>
	)
}

export function AuditDirectory() {
	const input = useDirectoryInput()
	const company = useCompanyFilter()
	const result = useQuery({
		...orpc.systemAdmin.auditTrail.queryOptions({
			input: { ...input.query, companyId: company.companyId },
		}),
		...listOptions,
	})
	return (
		<RecordDirectory
			title="Audit trail"
			description="Who did what across every company, newest first. Entries can’t be edited."
			searchLabel="Search by activity, person or company"
			input={input}
			result={result}
			emptyText="No activity here yet."
			filters={company.chip}
			columns={[
				{ header: "Activity", cell: item => formatActivity(item.activity) },
				{ header: "Person", cell: item => item.userName ?? "System" },
				{ header: "Company", cell: item => item.companyName ?? "—", wideOnly: true },
				{ header: "Action", cell: item => formatLabel(item.action), wideOnly: true },
				{ header: "When", short: true, cell: item => formatInstant(item.createdAt) },
			]}
			detailTitle={item => formatActivity(item.activity)}
			detailDescription={item => formatInstant(item.createdAt)}
			detail={item => (
				<>
					<Facts
						items={[
							["Person", item.userName ?? "System"],
							["Company", item.companyName],
							["Branch", item.branchName],
							["Action", formatLabel(item.action)],
							["Module", formatLabel(item.module)],
							["Record", [item.entityName, item.entityId].filter(Boolean).join(" · ")],
							["IP address", item.ipAddress],
						]}
					/>
					<AuditChanges event={item} />
				</>
			)}
		/>
	)
}
