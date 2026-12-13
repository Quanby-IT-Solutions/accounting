"use client"

import { useMemo, useState, type FormEvent } from "react"
import type { Route } from "next"
import Link from "next/link"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"

import { usePersistedAccountingRecords, type PayrollRunRecord } from "./payroll-api"

const base = "/accounting/payroll"

const sections = [
	{
		slug: "my-payslips",
		title: "My Payslips",
		description: "Review released payslips and understand your earnings and deductions.",
	},
	{
		slug: "runs",
		title: "Payroll Runs",
		description: "Create draft payroll periods and review existing runs.",
	},
	{
		slug: "imports",
		title: "Payroll Imports",
		description: "Validate and review opening balance workbooks before they are saved.",
	},
	{
		slug: "absence-disputes",
		title: "Absence Disputes",
		description: "Review eligible absence deductions and follow dispute decisions.",
	},
	{
		slug: "dispute-review",
		title: "Dispute Review Inbox",
		description: "Review employee evidence and record supported dispute decisions.",
	},
	{
		slug: "employee-pay-records",
		title: "Employee Pay Records",
		description: "Review loan schedules, step increments, and final-pay cases.",
	},
	{
		slug: "service-records",
		title: "Service Records",
		description: "Prepare service history records and follow signature workflows.",
	},
	{
		slug: "reports-settings",
		title: "Reports & Settings",
		description: "Review payroll configuration, annual tax, exports, and audit records.",
	},
] as const

type Section = (typeof sections)[number]
type DraftInput = {
	payrollPeriod: string
	payFrequency: string
	year: string
	month: string
	payPeriod: string
	payrollType: string
}

function formatCurrency(value: string | undefined) {
	const amount = Number(value)
	if (!Number.isFinite(amount)) return "—"
	return `PHP ${amount.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function StatusLabel({ status }: { status: string }) {
	return (
		<span className="bg-muted text-muted-foreground inline-flex rounded-full px-2.5 py-1 text-xs font-medium">
			{status}
		</span>
	)
}

function ApiUnavailable({ title, services }: { title: string; services: string[] }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
				<CardDescription>No sample employee or payroll data is shown.</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<Alert>
					<AlertTitle>Payroll service not connected</AlertTitle>
					<AlertDescription>
						The current backend supports payroll run summaries only. This workflow stays read-only
						until authenticated, company-scoped payroll services are available.
					</AlertDescription>
				</Alert>
				<div>
					<h3 className="text-sm font-medium">Required services</h3>
					<ul className="text-muted-foreground mt-2 grid gap-2 text-sm sm:grid-cols-2">
						{services.map(item => (
							<li key={item} className="border-border rounded-md border px-3 py-2">
								{item}
							</li>
						))}
					</ul>
				</div>
			</CardContent>
		</Card>
	)
}

function PayrollSettings() {
	return (
		<div className="grid gap-4 xl:grid-cols-2">
			{[
				{
					title: "Payroll rules",
					rows: ["General rules", "Salary schedules", "Pay components", "Statutory tables"],
				},
				{
					title: "Payments & approvals",
					rows: ["Bank and export configuration", "Signatories", "Approval status"],
				},
			].map(group => (
				<Card key={group.title}>
					<CardHeader>
						<CardTitle>{group.title}</CardTitle>
						<CardDescription>
							Values are supplied by the payroll configuration service.
						</CardDescription>
					</CardHeader>
					<CardContent>
						{group.rows.map(row => (
							<div
								key={row}
								className="flex items-center justify-between gap-3 border-b py-2 last:border-0"
							>
								<span>{row}</span>
								<StatusLabel status="Not connected" />
							</div>
						))}
					</CardContent>
				</Card>
			))}
			<div className="xl:col-span-2">
				<ApiUnavailable
					title="Payroll settings"
					services={["Settings read and save", "Approval metadata", "Change audit history"]}
				/>
			</div>
		</div>
	)
}

function PayrollImports() {
	return (
		<div className="space-y-4">
			<Card>
				<CardHeader>
					<CardTitle>Opening balance imports</CardTitle>
					<CardDescription>
						Validate a workbook and inspect row-level results before saving.
					</CardDescription>
				</CardHeader>
				<CardContent className="grid gap-3 sm:grid-cols-3">
					{["Leave balances", "Year-to-date tax", "Loan balances"].map(item => (
						<div key={item} className="border-border rounded-lg border p-4">
							<p className="font-medium">{item}</p>
							<p className="text-muted-foreground mt-1 text-xs">
								Template and validation service not connected.
							</p>
						</div>
					))}
				</CardContent>
				<CardContent className="flex flex-wrap gap-2 pt-0">
					<Button type="button" disabled variant="outline">
						Download template
					</Button>
					<Button type="button" disabled variant="outline">
						Choose workbook
					</Button>
					<Button type="button" disabled>
						Validate import
					</Button>
				</CardContent>
			</Card>
			<ApiUnavailable
				title="Import review"
				services={["Template download", "Read-only validation", "Commit and batch history"]}
			/>
		</div>
	)
}

function PayrollEmployeeRecords() {
	return (
		<div className="grid gap-4 xl:grid-cols-3">
			<ApiUnavailable
				title="Loans"
				services={["Employee loan schedules", "Balances and installments"]}
			/>
			<ApiUnavailable
				title="Step increments"
				services={["Due employee lookup", "Approved increment policy"]}
			/>
			<ApiUnavailable
				title="Final pay"
				services={["Clearance status", "Final-pay calculation and release"]}
			/>
		</div>
	)
}

function ServiceRecords() {
	return (
		<div className="space-y-4">
			<div className="grid gap-4 md:grid-cols-3">
				{["Build a service record", "To Sign", "Sent"].map(item => (
					<Card key={item}>
						<CardHeader>
							<CardTitle>{item}</CardTitle>
							<CardDescription>
								Employee history and signing status come from the HR service.
							</CardDescription>
						</CardHeader>
					</Card>
				))}
			</div>
			<ApiUnavailable
				title="Service record workflow"
				services={[
					"Employee service history",
					"Signer eligibility",
					"Signature and document records",
				]}
			/>
		</div>
	)
}

function PayrollReports() {
	return (
		<div className="grid gap-4 xl:grid-cols-2">
			<ApiUnavailable
				title="Annual tax and payroll exports"
				services={[
					"Annual employee forms",
					"Payroll register and remittance exports",
					"Verified bank layouts",
				]}
			/>
			<ApiUnavailable
				title="Payroll audit"
				services={["Date, actor, action, and record filters", "Permission-scoped audit history"]}
			/>
		</div>
	)
}

function CreateRunDialog({
	open,
	onOpenChange,
	onCreate,
	busy,
}: {
	open: boolean
	onOpenChange: (open: boolean) => void
	onCreate: (input: DraftInput) => Promise<void>
	busy: boolean
}) {
	const now = new Date()
	const [frequency, setFrequency] = useState("Semi-monthly")
	const [year, setYear] = useState(String(now.getFullYear()))
	const [month, setMonth] = useState(String(now.getMonth() + 1).padStart(2, "0"))
	const [period, setPeriod] = useState("First half")
	const [start, setStart] = useState("")
	const [end, setEnd] = useState("")
	const [type, setType] = useState("Regular")
	const [error, setError] = useState<string | null>(null)
	const dateRange = frequency === "Weekly" || frequency === "Bi-weekly"
	const periodOptions = frequency === "Monthly" ? ["Full month"] : ["First half", "Second half"]

	function changeFrequency(value: string) {
		setFrequency(value)
		setPeriod(value === "Monthly" ? "Full month" : "First half")
		setError(null)
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		setError(null)
		if (!/^\d{4}$/.test(year) || Number(year) < 1990 || Number(year) > 2100) {
			setError("Enter a year from 1990 to 2100.")
			return
		}
		if (dateRange && (!start || !end || start > end)) {
			setError("Enter a valid start date and an end date on or after it.")
			return
		}
		if (dateRange) {
			const startDate = new Date(`${start}T00:00:00`)
			if (startDate.getFullYear() !== Number(year) || startDate.getMonth() + 1 !== Number(month)) {
				setError("The selected month and year must match the pay period start date.")
				return
			}
		}
		const monthName = new Intl.DateTimeFormat("en", { month: "long" }).format(
			new Date(Number(year), Number(month) - 1, 1)
		)
		const payPeriod = dateRange ? `${start} to ${end}` : period
		await onCreate({
			payrollPeriod: dateRange ? payPeriod : `${monthName} ${year} · ${period}`,
			payFrequency: frequency,
			year,
			month,
			payPeriod,
			payrollType: type,
		})
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-xl">
				<form onSubmit={event => void submit(event)} className="space-y-5">
					<DialogHeader>
						<DialogTitle>Create payroll run</DialogTitle>
						<DialogDescription>
							This creates a draft period only. It does not calculate employee pay or approve the
							run.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-4 sm:grid-cols-2">
						<label className="space-y-1.5">
							<span className="text-sm font-medium">Pay frequency</span>
							<select
								className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
								value={frequency}
								onChange={event => changeFrequency(event.target.value)}
							>
								{["Monthly", "Semi-monthly", "Bi-weekly", "Weekly"].map(item => (
									<option key={item}>{item}</option>
								))}
							</select>
						</label>
						<label className="space-y-1.5">
							<span className="text-sm font-medium">Payroll type</span>
							<select
								className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
								value={type}
								onChange={event => setType(event.target.value)}
							>
								{["Regular", "Supplemental", "Final Pay", "Other"].map(item => (
									<option key={item}>{item}</option>
								))}
							</select>
						</label>
						<label className="space-y-1.5">
							<span className="text-sm font-medium">Year</span>
							<Input
								inputMode="numeric"
								pattern="[0-9]{4}"
								required
								value={year}
								onChange={event => setYear(event.target.value)}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="text-sm font-medium">Month</span>
							<select
								className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
								required
								value={month}
								onChange={event => setMonth(event.target.value)}
							>
								{Array.from({ length: 12 }, (_, index) => {
									const value = String(index + 1).padStart(2, "0")
									return (
										<option key={value} value={value}>
											{new Intl.DateTimeFormat("en", { month: "long" }).format(
												new Date(2026, index, 1)
											)}
										</option>
									)
								})}
							</select>
						</label>
						{dateRange ? (
							<>
								<label className="space-y-1.5">
									<span className="text-sm font-medium">Period start</span>
									<Input
										type="date"
										required
										value={start}
										onChange={event => setStart(event.target.value)}
									/>
								</label>
								<label className="space-y-1.5">
									<span className="text-sm font-medium">Period end</span>
									<Input
										type="date"
										required
										value={end}
										onChange={event => setEnd(event.target.value)}
									/>
								</label>
							</>
						) : (
							<label className="space-y-1.5 sm:col-span-2">
								<span className="text-sm font-medium">Pay period</span>
								<select
									className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
									value={period}
									onChange={event => setPeriod(event.target.value)}
								>
									{periodOptions.map(item => (
										<option key={item}>{item}</option>
									))}
								</select>
							</label>
						)}
					</div>
					{error ? (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={busy}>
							{busy ? "Creating…" : "Create draft"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	)
}

function PayrollRuns({ userId }: { userId: string }) {
	const payroll = usePersistedAccountingRecords("payroll", userId)
	const [dialogOpen, setDialogOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("All")
	const records = payroll.records as PayrollRunRecord[]
	const visible = useMemo(
		() =>
			records.filter(record => {
				const query = search.trim().toLowerCase()
				return (
					(!query ||
						[record.referenceNo, record.payrollPeriod, record.payrollType, record.status]
							.join(" ")
							.toLowerCase()
							.includes(query)) &&
					(status === "All" || record.status === status)
				)
			}),
		[records, search, status]
	)

	async function createRun(input: DraftInput) {
		try {
			await payroll.save.mutateAsync({
				...input,
				status: "Draft",
				employees: "0",
				grossPayroll: "0",
				deductions: "0",
				netPayroll: "0",
				notes: "Draft period only; payroll calculation has not been run.",
			})
			setDialogOpen(false)
			toast.success("Draft payroll run created.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Unable to create the payroll run.")
		}
	}

	if (payroll.query.isPending) return <ModuleLoadingSkeleton />
	return (
		<div className="space-y-4">
			<Alert>
				<AlertTitle>Draft creation only</AlertTitle>
				<AlertDescription>
					This system can save a payroll period summary. It does not calculate employee pay, create
					payslips, or validate payroll policy. Drafts show no pay totals until a calculation
					service is connected.
				</AlertDescription>
			</Alert>
			{payroll.query.isError ? (
				<Alert variant="destructive">
					<AlertTitle>Payroll runs could not be loaded</AlertTitle>
					<AlertDescription className="flex flex-wrap items-center justify-between gap-2">
						<span>{payroll.query.error.message}</span>
						<Button variant="outline" size="sm" onClick={() => void payroll.query.refetch()}>
							Retry
						</Button>
					</AlertDescription>
				</Alert>
			) : (
				<Card>
					<CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
						<div>
							<CardTitle>Payroll runs</CardTitle>
							<CardDescription>Company-scoped draft and summary records.</CardDescription>
						</div>
						<Button type="button" onClick={() => setDialogOpen(true)}>
							Create run
						</Button>
					</CardHeader>
					<CardContent className="space-y-3">
						<div className="flex flex-col gap-2 sm:flex-row">
							<Label htmlFor="payroll-search" className="sr-only">
								Search payroll runs
							</Label>
							<Input
								id="payroll-search"
								className="sm:max-w-sm"
								placeholder="Search runs"
								value={search}
								onChange={event => setSearch(event.target.value)}
							/>
							<Label htmlFor="payroll-status" className="sr-only">
								Filter by status
							</Label>
							<select
								id="payroll-status"
								className="border-input bg-background h-9 rounded-md border px-3 text-sm sm:w-48"
								value={status}
								onChange={event => setStatus(event.target.value)}
							>
								{["All", "Draft", "For Review", "Approved", "Posted"].map(item => (
									<option key={item}>{item}</option>
								))}
							</select>
						</div>
						<div className="border-border overflow-x-auto rounded-lg border">
							<table className="w-full min-w-[760px] text-sm">
								<thead className="bg-muted/50 text-muted-foreground text-left">
									<tr>
										{["Run", "Period", "Type", "Employees", "Gross", "Net", "Status", ""].map(
											(item, index) => (
												<th key={`${item}-${index}`} className="px-3 py-2.5 font-medium">
													{item}
												</th>
											)
										)}
									</tr>
								</thead>
								<tbody>
									{visible.map(record => (
										<tr key={record.id} className="border-border border-t">
											<td className="px-3 py-3 font-medium">{record.referenceNo}</td>
											<td className="px-3 py-3">
												{record.payrollPeriod || "—"}
												<span className="text-muted-foreground mt-0.5 block text-xs">
													{record.payFrequency}
												</span>
											</td>
											<td className="px-3 py-3">{record.payrollType || "—"}</td>
											<td className="px-3 py-3 tabular-nums">
												{record.status === "Draft" ? "Not calculated" : record.employees || "—"}
											</td>
											<td className="px-3 py-3 tabular-nums">
												{record.status === "Draft"
													? "Not calculated"
													: formatCurrency(record.grossPayroll)}
											</td>
											<td className="px-3 py-3 tabular-nums">
												{record.status === "Draft"
													? "Not calculated"
													: formatCurrency(record.netPayroll)}
											</td>
											<td className="px-3 py-3">
												<StatusLabel status={record.status} />
											</td>
											<td className="px-3 py-3 text-right">
												<Link
													className="text-primary text-sm font-medium hover:underline"
													href={`${base}/runs/${record.id}` as Route}
												>
													Open
												</Link>
											</td>
										</tr>
									))}
									{visible.length === 0 ? (
										<tr>
											<td colSpan={8} className="text-muted-foreground px-3 py-10 text-center">
												{records.length
													? "No runs match these filters."
													: "No payroll runs are available yet."}
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			)}
			<CreateRunDialog
				open={dialogOpen}
				onOpenChange={setDialogOpen}
				onCreate={createRun}
				busy={payroll.busy}
			/>
		</div>
	)
}

function RunDetail({ id, userId }: { id: string; userId: string }) {
	const payroll = usePersistedAccountingRecords("payroll", userId)
	if (payroll.query.isPending) return <ModuleLoadingSkeleton />
	if (payroll.query.isError)
		return (
			<Alert variant="destructive">
				<AlertTitle>Payroll run could not be loaded</AlertTitle>
				<AlertDescription>{payroll.query.error.message}</AlertDescription>
			</Alert>
		)
	const record = (payroll.records as PayrollRunRecord[]).find(item => item.id === id)
	if (!record)
		return (
			<Alert>
				<AlertTitle>Payroll run not found</AlertTitle>
				<AlertDescription>
					It may have been removed or you may not have access to this company record.
				</AlertDescription>
			</Alert>
		)
	const value = (label: string, content: string) => (
		<div className="border-border rounded-md border p-3">
			<p className="text-muted-foreground text-xs">{label}</p>
			<p className="mt-1 font-medium tabular-nums">{content}</p>
		</div>
	)
	const notCalculated = record.status === "Draft"
	return (
		<div className="space-y-4">
			<div>
				<Link className="text-primary text-sm hover:underline" href={`${base}/runs` as Route}>
					← Back to payroll runs
				</Link>
			</div>
			<Card>
				<CardHeader>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<CardTitle>{record.referenceNo}</CardTitle>
							<CardDescription className="mt-1">{record.payrollPeriod}</CardDescription>
						</div>
						<StatusLabel status={record.status} />
					</div>
				</CardHeader>
				<CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
					{value("Frequency", record.payFrequency || "—")}
					{value("Payroll type", record.payrollType || "—")}
					{value("Employees", notCalculated ? "Not calculated" : record.employees || "—")}
					{value(
						"Gross pay",
						notCalculated ? "Not calculated" : formatCurrency(record.grossPayroll)
					)}
					{value(
						"Deductions",
						notCalculated ? "Not calculated" : formatCurrency(record.deductions)
					)}
					{value("Net pay", notCalculated ? "Not calculated" : formatCurrency(record.netPayroll))}
					{value("Pay date", record.payDate || "Not set")}
					{value(
						"Last updated",
						record.updatedAt ? new Date(record.updatedAt).toLocaleString() : "—"
					)}
				</CardContent>
			</Card>
			<Card>
				<CardContent className="flex flex-col justify-between gap-3 pt-4 sm:flex-row sm:items-center">
					<div>
						<p className="font-medium">Run workflow</p>
						<p className="text-muted-foreground mt-1 text-xs">
							Calculation, review, approval, and lock services are not connected.
						</p>
					</div>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							variant="outline"
							disabled
							title="Requires the payroll calculation and review API"
						>
							Review
						</Button>
						<Button type="button" disabled title="Requires a server-authorized approval API">
							Approve
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled
							title="Requires a server-authorized lock API"
						>
							Lock
						</Button>
					</div>
				</CardContent>
			</Card>
			<div
				className="border-border flex gap-2 overflow-x-auto border-b pb-2"
				aria-label="Payroll run sections"
			>
				<Button type="button" size="sm" aria-current="page">
					Register
				</Button>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					disabled
					title="Employee payslips are not provided by the current API"
				>
					Payslips
				</Button>
				<Button
					type="button"
					size="sm"
					variant="ghost"
					disabled
					title="Payroll exports are not provided by the current API"
				>
					Exports
				</Button>
			</div>
			<ApiUnavailable
				title="Calculation and approval workflow"
				services={[
					"Employee pay breakdown and exceptions",
					"Blocking disputes and validation",
					"Server-authorized review, approval, and lock actions",
				]}
			/>
		</div>
	)
}

export function PayrollWorkspace({ section }: { section?: string[] }) {
	const { data: session, isPending } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const requested = section?.[0] ?? "runs"
	const detailId = requested === "runs" ? section?.[1] : undefined
	const selected: Section | undefined = sections.find(item => item.slug === requested)

	if (isPending)
		return (
			<div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
				<ModuleLoadingSkeleton />
			</div>
		)
	if (!session?.user?.id)
		return (
			<div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
				<Alert>
					<AlertTitle>Sign in required</AlertTitle>
					<AlertDescription>Sign in to access payroll records.</AlertDescription>
				</Alert>
			</div>
		)
	if (!canAccessAnyCapability(currentRole, ["module.accounting.treasury"]))
		return (
			<div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
				<Alert>
					<AlertTitle>Access restricted</AlertTitle>
					<AlertDescription>
						You do not have permission to access payroll information.
					</AlertDescription>
				</Alert>
			</div>
		)
	if (!selected)
		return (
			<div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
				<Alert>
					<AlertTitle>Payroll page not found</AlertTitle>
					<AlertDescription>
						<Link className="text-primary underline" href={`${base}/runs` as Route}>
							Open payroll runs
						</Link>
					</AlertDescription>
				</Alert>
			</div>
		)

	return (
		<div className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
			<div>
				<div className="text-muted-foreground mb-1 text-sm">
					<Link href="/accounting" className="hover:text-foreground">
						QAccounting
					</Link>
					<span className="px-2">/</span>Payroll
				</div>
				<h1 className="text-foreground text-2xl font-semibold tracking-tight">
					{detailId ? "Payroll run" : selected.title}
				</h1>
				<p className="text-muted-foreground mt-1 max-w-3xl text-sm leading-relaxed">
					{detailId ? "Run summary and current workflow availability." : selected.description}
				</p>
			</div>
			<nav
				aria-label="Payroll navigation"
				className="border-border flex max-w-full gap-1 overflow-x-auto border-b pb-2"
			>
				{sections.map(item => (
					<Link
						key={item.slug}
						href={`${base}/${item.slug}` as Route}
						aria-current={selected.slug === item.slug ? "page" : undefined}
						className={`focus-visible:outline-ring shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 ${selected.slug === item.slug ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
					>
						{item.title}
					</Link>
				))}
			</nav>
			<main className="min-w-0 space-y-4">
				{detailId ? <RunDetail id={detailId} userId={session.user.id} /> : null}
				{!detailId && selected.slug === "runs" ? <PayrollRuns userId={session.user.id} /> : null}
				{!detailId && selected.slug === "my-payslips" ? (
					<ApiUnavailable
						title="My payslips"
						services={[
							"Employee-scoped payslip list",
							"Payslip detail and approved print/download",
						]}
					/>
				) : null}
				{!detailId && selected.slug === "imports" ? <PayrollImports /> : null}
				{!detailId && selected.slug === "absence-disputes" ? (
					<ApiUnavailable
						title="Absence disputes"
						services={[
							"Eligible absences",
							"Dispute history and evidence",
							"Authenticated dispute submission",
						]}
					/>
				) : null}
				{!detailId && selected.slug === "dispute-review" ? (
					<ApiUnavailable
						title="Dispute review inbox"
						services={["Reviewer inbox and evidence", "Approve/reject decisions with server audit"]}
					/>
				) : null}
				{!detailId && selected.slug === "employee-pay-records" ? <PayrollEmployeeRecords /> : null}
				{!detailId && selected.slug === "service-records" ? <ServiceRecords /> : null}
				{!detailId && selected.slug === "reports-settings" ? (
					<div className="space-y-4">
						<PayrollSettings />
						<PayrollReports />
					</div>
				) : null}
			</main>
		</div>
	)
}
