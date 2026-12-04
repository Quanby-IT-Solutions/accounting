"use client"

import { useEffect } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { Button, buttonVariants } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { useOptionalBranchWorkspaces } from "@/features/branch-workspaces/components/branch-workspaces-provider"

type InvoiceSetupOverviewProps = {
	companyId: string
	companyName: string
	documentType?: "sales_invoice" | "service_invoice" | "commercial_invoice"
	invoiceNumberDigits?: number
	readOnly?: boolean
	onWriteAccessChange: (canWrite: boolean) => void
}

const SETUP_STEPS = [
	{
		title: "Company details",
		description: "Registered name, TIN, address, business tax registration and e-invoice permit.",
		href: "/accounting/company-profile",
		action: "Edit company profile",
	},
	{
		title: "Tax settings",
		description: "The VAT, Non-VAT and exempt treatments available when creating invoices.",
		href: "/accounting/tax-configuration",
		action: "Manage tax settings",
	},
	{
		title: "Branch and numbering",
		description: "Branch registration, invoice prefix, approved range and next unused number.",
		href: "/settings/branches",
		action: "Manage branch numbering",
	},
] as const

export function InvoiceSetupOverview({
	companyId,
	companyName,
	documentType = "sales_invoice",
	invoiceNumberDigits = 6,
	readOnly = false,
	onWriteAccessChange,
}: InvoiceSetupOverviewProps) {
	const workspace = useOptionalBranchWorkspaces()
	const matchesWorkspace = Boolean(companyId) && workspace?.identity.companyId === companyId
	const directory = useQuery({
		...orpc.einvoiceFunctional.branchDirectory.queryOptions(),
		enabled: matchesWorkspace,
		staleTime: 0,
	})
	const data = matchesWorkspace ? directory.data : undefined
	const canNavigateSettings = Boolean(
		matchesWorkspace && !readOnly && !directory.isError && data?.canWrite
	)
	const canWrite = canNavigateSettings && !directory.isFetching
	useEffect(() => {
		onWriteAccessChange(canWrite)
		return () => onWriteAccessChange(false)
	}, [canWrite, onWriteAccessChange])

	const branch = data?.branches.find(item => item.id === workspace?.branchId)
	const series = branch
		? data?.series.find(row => row.branchCode === branch.code && row.documentType === documentType)
		: undefined
	const digits = Number.isInteger(invoiceNumberDigits)
		? Math.max(6, Math.min(12, invoiceNumberDigits))
		: 6
	const serial = (value: number) => String(value).padStart(digits, "0")
	const documentLabel =
		documentType === "service_invoice"
			? "Service Invoice"
			: documentType === "commercial_invoice"
				? "Commercial Invoice"
				: "Sales Invoice"
	const canStartCompany = !companyId && !workspace?.identity.companyId && !readOnly
	const accessMessage = !companyId
		? "Complete the company profile first."
		: readOnly
			? "This workspace is read-only."
			: !matchesWorkspace
				? "Checking workspace access…"
				: directory.isError
					? "Setup access could not be verified. Try again above."
					: directory.isLoading || directory.isFetching || !data
						? "Checking setup access…"
						: "Administrator access required to change settings."

	return (
		<section className="mb-6 space-y-5" aria-labelledby="invoice-setup-workspace-title">
			<div className="bg-muted/30 rounded-xl border p-4 sm:p-5">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 id="invoice-setup-workspace-title" className="text-base font-semibold">
							Current workspace
						</h2>
						<p className="text-muted-foreground mt-1 text-sm">
							Company settings apply to this seller. Branch numbering follows Branch workspace.
						</p>
					</div>
					{canNavigateSettings ? (
						<Link
							href="/accounting/sales-invoice"
							className={buttonVariants({ variant: "outline" })}
						>
							Open invoices
						</Link>
					) : null}
				</div>
				<dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
					<div className="min-w-0">
						<dt className="text-muted-foreground text-xs">Company</dt>
						<dd className="mt-1 font-medium break-words">
							{companyName || "Company profile not saved"}
						</dd>
					</div>
					<div className="min-w-0">
						<dt className="text-muted-foreground text-xs">Branch workspace</dt>
						<dd className="mt-1 font-medium break-words">
							{!companyId
								? "Set up the company profile first"
								: !matchesWorkspace
									? "Verifying workspace…"
									: workspace?.branchId === null
										? "All branches · reporting"
										: branch
											? `${branch.code} · ${branch.name}`
											: "Loading branch…"}
						</dd>
					</div>
				</dl>
				{matchesWorkspace && directory.isFetching && !directory.isLoading ? (
					<p role="status" className="text-muted-foreground mt-4 text-sm">
						Refreshing saved branch settings…
					</p>
				) : null}

				{matchesWorkspace && directory.isLoading ? (
					<p role="status" className="text-muted-foreground mt-4 text-sm">
						Loading saved branch settings…
					</p>
				) : matchesWorkspace && directory.isError ? (
					<div role="alert" className="mt-4 space-y-2 text-sm">
						<p>{getApiErrorMessage(directory.error, "Unable to verify invoice setup access.")}</p>
						<Button type="button" variant="outline" onClick={() => void directory.refetch()}>
							Try again
						</Button>
					</div>
				) : data ? (
					<div className="mt-4 border-t pt-4">
						<h3 className="text-sm font-medium">{documentLabel} series</h3>
						{!data.ready ? (
							<p className="text-muted-foreground mt-2 text-sm">
								Branch numbering setup is not available yet.
							</p>
						) : workspace?.branchId === null ? (
							<p className="text-muted-foreground mt-2 text-sm">
								Choose a branch in Branch workspace to review its numbering.
							</p>
						) : !series ? (
							<p className="text-muted-foreground mt-2 text-sm">
								This branch has no saved {documentLabel.toLowerCase()} series yet.
							</p>
						) : (
							<dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
								<div>
									<dt className="text-muted-foreground text-xs">Prefix</dt>
									<dd className="mt-1 font-medium">{series.prefix || "None"}</dd>
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Next unused number</dt>
									<dd className="mt-1 font-medium break-all tabular-nums">
										{series.nextNo > series.endNo ? "Range exhausted" : serial(series.nextNo)}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Approved range</dt>
									<dd className="mt-1 font-medium break-all tabular-nums">
										{serial(series.startNo)}–{serial(series.endNo)}
									</dd>
								</div>
								<div>
									<dt className="text-muted-foreground text-xs">Last issued</dt>
									<dd className="mt-1 font-medium tabular-nums">
										{series.lastIssued === null ? "Not issued" : serial(series.lastIssued)}
									</dd>
								</div>
							</dl>
						)}
						<p className="text-muted-foreground mt-3 text-xs">
							The final invoice number is assigned when the invoice is issued.
						</p>
					</div>
				) : null}
			</div>

			<div>
				<h2 className="text-base font-semibold">Set up your invoices</h2>
				<p className="text-muted-foreground mt-1 text-sm">
					Review these settings, then customize the template and preview below.
				</p>
				<div className="mt-3 grid gap-3 lg:grid-cols-3">
					{SETUP_STEPS.map((step, index) => (
						<section key={step.href} className="flex min-w-0 flex-col rounded-xl border p-4">
							<p className="text-primary text-xs font-semibold">
								{String(index + 1).padStart(2, "0")}
							</p>
							<h3 className="mt-2 text-sm font-semibold">{step.title}</h3>
							<p className="text-muted-foreground mt-1 flex-1 text-sm leading-relaxed">
								{step.description}
							</p>
							{canNavigateSettings || (index === 0 && canStartCompany) ? (
								<Link
									href={step.href}
									className={`${buttonVariants({ variant: "outline" })} mt-4 self-start`}
								>
									{step.action}
								</Link>
							) : (
								<p className="text-muted-foreground mt-4 text-xs">{accessMessage}</p>
							)}
						</section>
					))}
				</div>
			</div>
			<p className="text-muted-foreground text-xs leading-relaxed">
				The preview uses example data. Saved changes apply to new invoices; issued invoices keep
				their saved copies.
			</p>
		</section>
	)
}
