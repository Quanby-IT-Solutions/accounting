"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Add01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
	payrollDeductions,
	type PayrollCommand,
	type PayrollDeduction,
	type PayrollRun,
	type PayrollWorkspace as Workspace,
} from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Alert } from "@/core/components/ui/alert"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { cn, getApiUrl } from "@/core/lib/utils"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import {
	useGlChartAccountsQuery,
	type GlChartAccount,
} from "@/features/general-ledger/api/use-general-ledger"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

const queryKey = ["payroll-workspace"] as const
const kinds = Object.keys(payrollDeductions) as PayrollDeduction[]
type Employee = Workspace["employees"][number]
type Item = Extract<PayrollCommand, { action: "prepare" }>["run"]["items"][number]
type SettlementKind = PayrollDeduction | "pay"
type PayrollTab = "runs" | "employees" | "remittances"
type PlannedPeriod = { start: string; end: string }
type RemittanceRow = { run: PayrollRun; kind: PayrollDeduction; total: string }
const nativeSelectClass =
	"bg-background border-input focus-visible:ring-ring/50 h-9 w-full rounded-md border px-2.5 text-sm shadow-xs outline-none focus-visible:ring-2"
const emptyEmployee = {
	employeeNo: "",
	name: "",
	position: "",
	defaultBasicPay: "0.00",
	active: true,
}

function payrollTab(value: unknown): PayrollTab {
	return value === "employees" || value === "remittances" ? value : "runs"
}

async function payrollRequest(command?: PayrollCommand): Promise<Workspace> {
	const response = await fetch(`${getApiUrl()}/payroll`, {
		credentials: "include",
		cache: "no-store",
		...(command
			? {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify(command),
				}
			: {}),
	})
	const body: unknown = await response.json().catch(() => null)
	if (!response.ok)
		throw new Error(getApiErrorMessage(body, "Payroll data could not be loaded or saved."))
	return body as Workspace
}

function Field({ label, children }: { label: string; children: ReactNode }) {
	return (
		<Label className="flex min-w-0 flex-col items-stretch gap-1.5">
			{label}
			{children}
		</Label>
	)
}

function AccountPicker({
	label,
	name,
	accounts,
	type,
}: {
	label: string
	name: string
	accounts: GlChartAccount[]
	type: "asset" | "expense" | "liability"
}) {
	return (
		<Field label={label}>
			<select className={nativeSelectClass} name={name} defaultValue="" required>
				<option value="">Select an account</option>
				{accounts
					.filter(account => account.classification?.toLowerCase() === type)
					.map(account => (
						<option key={account.id} value={account.accountCode}>
							{account.accountCode} {account.title}
						</option>
					))}
			</select>
		</Field>
	)
}

const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim()
const amount = (data: FormData, key: string) => text(data, key) || "0"
const peso = (value: string) =>
	new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value))

function EmployeeForm({
	employee,
	pending,
	save,
	close,
}: {
	employee: Employee | null
	pending: boolean
	save: (command: PayrollCommand) => void
	close: () => void
}) {
	const [id] = useState(() => employee?.id ?? crypto.randomUUID())
	const fields = employee ?? emptyEmployee
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		save({
			action: "employee",
			id,
			employee: {
				employeeNo: text(data, "employeeNo"),
				name: text(data, "name"),
				position: text(data, "position"),
				defaultBasicPay: amount(data, "defaultBasicPay"),
				active: data.has("active"),
			},
		})
	}
	return (
		<form onSubmit={submit} className="grid gap-4">
			<div className="grid gap-4 sm:grid-cols-2">
				<Field label="Employee number">
					<Input name="employeeNo" defaultValue={fields.employeeNo} maxLength={40} required />
				</Field>
				<Field label="Employee name">
					<Input name="name" defaultValue={fields.name} maxLength={160} required />
				</Field>
				<Field label="Position">
					<Input name="position" defaultValue={fields.position} maxLength={100} />
				</Field>
				<Field label="Default basic pay per payroll period">
					<Input
						name="defaultBasicPay"
						type="number"
						min="0"
						step="0.01"
						defaultValue={fields.defaultBasicPay}
						required
					/>
				</Field>
				<Label className="gap-2">
					<Checkbox name="active" defaultChecked={fields.active} />
					Active employee
				</Label>
			</div>
			<DialogFooter className="-mx-4 -mb-4">
				<Button type="button" variant="outline" disabled={pending} onClick={close}>
					Cancel
				</Button>
				<Button type="submit" disabled={pending}>
					Save employee
				</Button>
			</DialogFooter>
		</form>
	)
}

function PrepareForm({
	employees,
	accounts,
	plannedPeriod,
	pending,
	save,
	close,
}: {
	employees: Employee[]
	accounts: GlChartAccount[]
	plannedPeriod?: PlannedPeriod
	pending: boolean
	save: (command: PayrollCommand) => void
	close: () => void
}) {
	const [id] = useState(() => crypto.randomUUID())
	const [adding, setAdding] = useState("")
	const [items, setItems] = useState<Item[]>([])
	const active = employees.filter(
		employee => employee.active && !items.some(item => item.employeeId === employee.id)
	)
	const deductionKinds = kinds.filter(kind =>
		items.some(item =>
			item.deductions.some(entry => entry.kind === kind && Number(entry.amount) > 0)
		)
	)
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const data = new FormData(event.currentTarget)
		save({
			action: "prepare",
			id,
			run: {
				periodStart: text(data, "periodStart"),
				periodEnd: text(data, "periodEnd"),
				postingDate: text(data, "postingDate"),
				expenseAccount: text(data, "expenseAccount"),
				payableAccount: text(data, "payableAccount"),
				deductionAccounts: Object.fromEntries(deductionKinds.map(kind => [kind, text(data, kind)])),
				items: items.map(item => ({
					...item,
					basicPay: item.basicPay || "0",
					otherPay: item.otherPay || "0",
					deductions: item.deductions.filter(entry => Number(entry.amount) > 0),
				})),
			},
		})
	}
	function addEmployee() {
		const employee = active.find(row => row.id === adding)
		if (!employee) return
		setItems([
			...items,
			{
				employeeId: employee.id,
				basicPay: employee.defaultBasicPay,
				otherPay: "0",
				deductions: kinds.map(kind => ({ kind, amount: "0" })),
			},
		])
		setAdding("")
	}
	function updateItem(
		id: string,
		label: "basicPay" | "otherPay" | PayrollDeduction,
		value: string
	) {
		setItems(
			items.map(item => {
				if (item.employeeId !== id) return item
				return label === "basicPay" || label === "otherPay"
					? { ...item, [label]: value }
					: {
							...item,
							deductions: item.deductions.map(entry =>
								entry.kind === label ? { ...entry, amount: value } : entry
							),
						}
			})
		)
	}
	return (
		<form onSubmit={submit} className="grid gap-4">
			<div className="grid gap-3 sm:grid-cols-3">
				<Field label="Pay period start">
					<Input type="date" name="periodStart" defaultValue={plannedPeriod?.start} required />
				</Field>
				<Field label="Pay period end">
					<Input type="date" name="periodEnd" defaultValue={plannedPeriod?.end} required />
				</Field>
				<Field label="Posting date">
					<Input type="date" name="postingDate" defaultValue={plannedPeriod?.end} required />
				</Field>
			</div>
			<div className="flex flex-wrap items-end gap-2">
				<Field label="Add active employee">
					<select
						className={nativeSelectClass}
						value={adding}
						onChange={event => setAdding(event.target.value)}
					>
						<option value="">Select an employee</option>
						{active.map(employee => (
							<option key={employee.id} value={employee.id}>
								{employee.employeeNo} {employee.name}
							</option>
						))}
					</select>
				</Field>
				<Button type="button" variant="outline" size="lg" disabled={!adding} onClick={addEmployee}>
					Add to run
				</Button>
			</div>
			{items.map(item => (
				<fieldset
					key={item.employeeId}
					className="grid gap-2 rounded-md border p-3 sm:grid-cols-3 lg:grid-cols-4"
				>
					<legend className="px-1 text-sm font-semibold">
						{employees.find(employee => employee.id === item.employeeId)?.name}
					</legend>
					<Field label="Basic pay">
						<Input
							type="number"
							min="0"
							step="0.01"
							value={item.basicPay}
							onChange={event => updateItem(item.employeeId, "basicPay", event.target.value)}
						/>
					</Field>
					<Field label="Other compensation">
						<Input
							type="number"
							min="0"
							step="0.01"
							value={item.otherPay}
							onChange={event => updateItem(item.employeeId, "otherPay", event.target.value)}
						/>
					</Field>
					{item.deductions.map(entry => (
						<Field key={entry.kind} label={payrollDeductions[entry.kind]}>
							<Input
								type="number"
								min="0"
								step="0.01"
								value={entry.amount}
								onChange={event => updateItem(item.employeeId, entry.kind, event.target.value)}
							/>
						</Field>
					))}
					<Button
						className="self-end"
						type="button"
						variant="ghost"
						onClick={() => setItems(items.filter(row => row.employeeId !== item.employeeId))}
					>
						Remove employee
					</Button>
				</fieldset>
			))}
			<div className="grid gap-3 sm:grid-cols-2">
				<AccountPicker
					label="Salary expense"
					name="expenseAccount"
					type="expense"
					accounts={accounts}
				/>
				<AccountPicker
					label="Net payroll payable"
					name="payableAccount"
					type="liability"
					accounts={accounts}
				/>
				{deductionKinds.map(kind => (
					<AccountPicker
						key={kind}
						label={`${payrollDeductions[kind]} payable`}
						name={kind}
						type="liability"
						accounts={accounts}
					/>
				))}
			</div>
			<DialogFooter className="-mx-4 -mb-4">
				<Button variant="outline" type="button" disabled={pending} onClick={close}>
					Cancel
				</Button>
				<Button type="submit" disabled={pending || !items.length}>
					Save draft
				</Button>
			</DialogFooter>
		</form>
	)
}

function RunDetails({
	run,
	accounts,
	actorId,
	pending,
	save,
	close,
	initialSettlement,
}: {
	run: PayrollRun
	accounts: GlChartAccount[]
	actorId: string
	pending: boolean
	save: (command: PayrollCommand, onSaved?: () => void) => void
	close: () => void
	initialSettlement?: SettlementKind
}) {
	const [settling, setSettling] = useState<SettlementKind | null>(initialSettlement ?? null)
	const deductions = getRemittanceRows(run)
	const canApprove = run.createdBy !== actorId
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (!settling) return
		const data = new FormData(event.currentTarget)
		const settlement = {
			date: text(data, "settlementDate"),
			reference: text(data, "settlementReference"),
			cashAccount: text(data, "cashAccount"),
		}
		save(
			settling === "pay"
				? { action: "pay", id: run.id, settlement }
				: { action: "remit", id: run.id, kind: settling, settlement },
			() => setSettling(null)
		)
	}
	return (
		<>
			<DialogHeader>
				<DialogTitle className="text-lg">{run.reference}</DialogTitle>
				<DialogDescription>
					Payroll period {run.periodStart} to {run.periodEnd}
				</DialogDescription>
			</DialogHeader>
			<FinanceSummaryStrip
				variant="strip"
				items={[
					{ label: "Status", value: <RunStatus status={run.status} /> },
					{ label: "Posting date", value: run.postingDate },
					{ label: "Gross pay", value: peso(run.gross) },
					{ label: "Net pay", value: peso(run.net) },
				]}
			/>
			{settling ? (
				<form key={settling} onSubmit={submit} className="bg-card space-y-3 rounded-lg border p-4">
					<h3 className="font-semibold">
						{settling === "pay"
							? "Record net payroll payment"
							: `Record ${payrollDeductions[settling]} remittance`}
					</h3>
					<div className="grid gap-3 sm:grid-cols-2">
						<Field label="Settlement date">
							<Input
								name="settlementDate"
								type="date"
								min={run.postingDate}
								defaultValue={run.postingDate}
								required
							/>
						</Field>
						<Field label="Bank or remittance reference">
							<Input name="settlementReference" maxLength={100} required />
						</Field>
						<AccountPicker
							label="Cash or bank ledger account"
							name="cashAccount"
							type="asset"
							accounts={accounts}
						/>
					</div>
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={pending}
							onClick={() => setSettling(null)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={pending}>
							Record and post
						</Button>
					</div>
				</form>
			) : null}
			{run.status === "Posted" && (Number(run.net) > 0 || deductions.length > 0) ? (
				<section className="space-y-2">
					<h3 className="font-semibold">Payments and remittances</h3>
					<Table sizing="natural" className="min-w-[35rem]">
						<TableHeader className="bg-muted/60">
							<TableRow>
								<TableHead>Settlement</TableHead>
								<TableHead className="text-right">Amount</TableHead>
								<TableHead>Status</TableHead>
								<TableHead>Actions</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{Number(run.net) > 0 ? (
								<TableRow>
									<TableCell>Net payroll</TableCell>
									<TableCell className="text-right tabular-nums">{peso(run.net)}</TableCell>
									<TableCell>
										<Badge variant={run.payment ? "default" : "secondary"}>
											{run.payment ? "Paid" : "Outstanding"}
										</Badge>
										{run.payment ? (
											<p className="text-muted-foreground mt-1 text-xs">
												{run.payment.date} · {run.payment.reference}
											</p>
										) : null}
									</TableCell>
									<TableCell>
										{!run.payment ? (
											<Button
												type="button"
												size="sm"
												variant="outline"
												disabled={pending}
												onClick={() => setSettling("pay")}
											>
												Record payment
											</Button>
										) : null}
									</TableCell>
								</TableRow>
							) : null}
							{deductions.map(({ kind, total }) => {
								const remittance = run.remittances[kind]
								return (
									<TableRow key={kind}>
										<TableCell>{payrollDeductions[kind]}</TableCell>
										<TableCell className="text-right tabular-nums">{peso(total)}</TableCell>
										<TableCell>
											<Badge variant={remittance ? "default" : "secondary"}>
												{remittance ? "Remitted" : "Outstanding"}
											</Badge>
											{remittance ? (
												<p className="text-muted-foreground mt-1 text-xs">
													{remittance.date} · {remittance.reference}
												</p>
											) : null}
										</TableCell>
										<TableCell>
											{!remittance ? (
												<Button
													type="button"
													size="sm"
													variant="outline"
													disabled={pending}
													onClick={() => setSettling(kind)}
												>
													Record remittance
												</Button>
											) : null}
										</TableCell>
									</TableRow>
								)
							})}
						</TableBody>
					</Table>
				</section>
			) : null}
			<section className="space-y-2">
				<h3 className="font-semibold">Payroll employees</h3>
				<Table sizing="natural" className="min-w-[26rem]">
					<TableHeader className="bg-muted/60">
						<TableRow>
							<TableHead>Employee</TableHead>
							<TableHead className="text-right">Basic pay</TableHead>
							<TableHead className="text-right">Other compensation</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{run.items.map(item => (
							<TableRow key={item.employeeId}>
								<TableCell>{item.employeeName}</TableCell>
								<TableCell className="text-right tabular-nums">{peso(item.basicPay)}</TableCell>
								<TableCell className="text-right tabular-nums">{peso(item.otherPay)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</section>
			{run.status === "Draft" && !canApprove ? (
				<p className="text-muted-foreground">A different payroll user must approve this run.</p>
			) : null}
			<DialogFooter className="-mx-4 -mb-4">
				<Button type="button" variant="outline" disabled={pending} onClick={close}>
					Close
				</Button>
				{run.status === "Draft" ? (
					<Button
						type="button"
						disabled={pending || !canApprove}
						onClick={() => save({ action: "approve", id: run.id })}
					>
						Approve run
					</Button>
				) : null}
				{run.status === "Approved" ? (
					<Button
						type="button"
						disabled={pending}
						onClick={() => save({ action: "post", id: run.id })}
					>
						Post to General Ledger
					</Button>
				) : null}
				{run.status === "Posted" ? (
					<Button
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/general-ledger" />}
					>
						Open General Ledger {run.journalEntryId ? `· journal #${run.journalEntryId}` : ""}
					</Button>
				) : null}
			</DialogFooter>
		</>
	)
}

function RunStatus({ status }: { status: PayrollRun["status"] }) {
	return (
		<Badge
			variant={status === "Posted" ? "default" : status === "Approved" ? "secondary" : "outline"}
		>
			{status}
		</Badge>
	)
}

function getRemittanceRows(run: PayrollRun): RemittanceRow[] {
	return kinds.flatMap(kind => {
		const total = run.deductionTotals[kind]
		return total ? [{ run, kind, total }] : []
	})
}

function PayrollRecordTable<T>({
	id,
	columns,
	records,
	statusFor,
	statuses,
	searchFor,
	searchPlaceholder,
	itemLabel,
	row,
}: {
	id: string
	columns: Array<{ label: string; numeric?: boolean }>
	records: T[]
	statusFor: (record: T) => string
	statuses: readonly string[]
	searchFor: (record: T) => string
	searchPlaceholder: string
	itemLabel: string
	row: (record: T) => ReactNode
}) {
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("")
	const term = search.trim().toLowerCase()
	const filtered = records.filter(
		record =>
			(!status || statusFor(record) === status) &&
			(!term || searchFor(record).toLowerCase().includes(term))
	)
	const pagination = useRecordPagination(filtered, `${search}|${status}`)
	return (
		<div className="min-w-0 space-y-4">
			<SourceDocumentToolbar
				id={`${id}-search`}
				search={search}
				onSearchChange={setSearch}
				placeholder={searchPlaceholder}
				countLabel={`${filtered.length} ${itemLabel}`}
				filterGridClassName="xl:grid-cols-[minmax(0,1fr)_180px]"
				onReset={
					search || status
						? () => {
								setSearch("")
								setStatus("")
							}
						: undefined
				}
			>
				<div className="min-w-0 space-y-1.5">
					<Label htmlFor={`${id}-status`} className="text-muted-foreground text-xs">
						Status
					</Label>
					<select
						id={`${id}-status`}
						className={nativeSelectClass}
						value={status}
						onChange={event => setStatus(event.target.value)}
					>
						<option value="">All statuses</option>
						{statuses.map(value => (
							<option key={value}>{value}</option>
						))}
					</select>
				</div>
			</SourceDocumentToolbar>
			<Table
				appearance="source-document"
				sizing="natural"
				stackOnSmallScreens
				aria-label={itemLabel}
			>
				<TableHeader>
					<TableRow>
						{columns.map(({ label, numeric }) => (
							<TableHead key={label} scope="col" className={cn(numeric && "text-right")}>
								{label}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{pagination.pageItems.map(row)}
					{!filtered.length ? (
						<TableRow>
							<TableCell
								className="text-muted-foreground px-3 py-6 text-center"
								colSpan={columns.length}
							>
								{records.length ? `No ${itemLabel} match these filters.` : `No ${itemLabel} yet.`}
							</TableCell>
						</TableRow>
					) : null}
				</TableBody>
			</Table>
			<RecordPagination {...pagination} itemLabel={itemLabel} />
		</div>
	)
}

export function PayrollWorkspace({
	actorId,
	plannedPeriod,
}: {
	actorId: string
	plannedPeriod?: PlannedPeriod
}) {
	const searchParams = useSearchParams()
	const tab = payrollTab(searchParams.get("tab"))
	const queryClient = useQueryClient()
	const payroll = useQuery({ queryKey, queryFn: () => payrollRequest(), retry: false })
	const accountQuery = useGlChartAccountsQuery({ isActive: true }, Boolean(payroll.data))
	const accounts = accountQuery.data ?? []
	const employees = payroll.data?.employees ?? []
	const runs = payroll.data?.runs ?? []
	const activeEmployees = employees.filter(employee => employee.active).length
	const remittances = runs.filter(run => run.status === "Posted").flatMap(getRemittanceRows)
	const [employeeForm, setEmployeeForm] = useState<Employee | "new" | null>(null)
	const [preparing, setPreparing] = useState(Boolean(plannedPeriod))
	const [preparePeriod, setPreparePeriod] = useState(plannedPeriod)
	const [runSelection, setRunSelection] = useState<{
		id: string
		settlement?: PayrollDeduction
	} | null>(null)
	const selectedRun = runs.find(run => run.id === runSelection?.id)
	const mutation = useMutation({
		mutationFn: payrollRequest,
		onSuccess(data) {
			queryClient.setQueryData(queryKey, data)
			void invalidateAccountingPostingQueries(queryClient)
			toast.success("Payroll updated.")
		},
		onError(error) {
			toast.error(getApiErrorMessage(error, "Payroll update failed."))
		},
	})
	const save = (command: PayrollCommand, onSaved?: () => void) =>
		mutation.mutate(command, { onSuccess: onSaved })
	const closeEmployee = () => setEmployeeForm(null)
	const closePrepare = () => {
		setPreparing(false)
		if (!preparePeriod) return
		setPreparePeriod(undefined)
		const url = new URL(window.location.href)
		url.searchParams.delete("periodStart")
		url.searchParams.delete("periodEnd")
		window.history.replaceState(null, "", url)
	}
	const closeRun = () => setRunSelection(null)

	function changeTab(value: unknown) {
		const nextTab = payrollTab(value)
		if (nextTab === tab) return
		const url = new URL(window.location.href)
		url.searchParams.delete("periodStart")
		url.searchParams.delete("periodEnd")
		if (nextTab === "runs") url.searchParams.delete("tab")
		else url.searchParams.set("tab", nextTab)
		window.history.pushState(null, "", url)
	}

	return (
		<PsmsModulePage
			title="Payroll and Remittances"
			description="Maintain employees, review payroll, and post payments and statutory remittances."
			headerChildren={
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/payroll/planning" />}
					>
						Payroll planning
					</Button>
					<Button
						size="sm"
						variant="outline"
						nativeButton={false}
						render={<Link href={{ pathname: "/accounting/payroll", query: { view: "legacy" } }} />}
					>
						Payroll summary records
					</Button>
					{tab === "employees" ? (
						<Button
							type="button"
							size="sm"
							disabled={!payroll.data}
							onClick={() => setEmployeeForm("new")}
						>
							<HugeiconsIcon icon={Add01Icon} className="size-4" />
							New employee
						</Button>
					) : null}
					{tab === "runs" ? (
						<Button
							type="button"
							size="sm"
							disabled={!activeEmployees || !accountQuery.data}
							onClick={() => setPreparing(true)}
						>
							<HugeiconsIcon icon={Add01Icon} className="size-4" />
							Prepare payroll
						</Button>
					) : null}
				</div>
			}
		>
			<div className="min-w-0 space-y-4">
				{payroll.isPending ? <ModuleLoadingSkeleton /> : null}
				{payroll.isError ? (
					<Alert
						variant="destructive"
						className="flex flex-wrap items-center justify-between gap-3 p-4"
					>
						<p>{getApiErrorMessage(payroll.error, "Payroll unavailable.")}</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={payroll.isFetching}
							onClick={() => void payroll.refetch()}
						>
							Retry
						</Button>
					</Alert>
				) : null}
				{payroll.data ? (
					<>
						<FinanceSummaryStrip
							items={[
								{ label: "Active employees", value: activeEmployees },
								{ label: "Payroll runs", value: runs.length },
								{
									label: "Outstanding remittances",
									value: remittances.filter(({ run, kind }) => !run.remittances[kind]).length,
								},
							]}
						/>
						{accountQuery.isError && tab !== "employees" ? (
							<Alert
								variant="destructive"
								className="flex flex-wrap items-center justify-between gap-3 p-4"
							>
								<p>Chart of Accounts could not be loaded.</p>
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={accountQuery.isFetching}
									onClick={() => void accountQuery.refetch()}
								>
									Retry
								</Button>
							</Alert>
						) : null}
						<Tabs value={tab} onValueChange={changeTab} className="gap-4">
							<TabsList aria-label="Payroll views" className="max-w-full border-b">
								<TabsTrigger value="runs" className="px-3">
									Payroll Runs
								</TabsTrigger>
								<TabsTrigger value="employees" className="px-3">
									Employees
								</TabsTrigger>
								<TabsTrigger value="remittances" className="px-3">
									Remittances
								</TabsTrigger>
							</TabsList>
							<TabsContent value="runs">
								<PayrollRecordTable
									id="payroll-runs"
									itemLabel="payroll runs"
									records={runs}
									statusFor={run => run.status}
									statuses={["Draft", "Approved", "Posted"]}
									searchFor={run =>
										[
											run.reference,
											run.periodStart,
											run.periodEnd,
											run.postingDate,
											...run.items.map(item => item.employeeName),
										].join(" ")
									}
									searchPlaceholder="Payroll reference, date, or employee"
									columns={[
										{ label: "Reference" },
										{ label: "Pay period" },
										{ label: "Posting date" },
										{ label: "Employees", numeric: true },
										{ label: "Net pay", numeric: true },
										{ label: "Status" },
										{ label: "Actions" },
									]}
									row={run => (
										<TableRow key={run.id}>
											<TableCell data-label="Reference" className="font-medium">
												{run.reference}
											</TableCell>
											<TableCell data-label="Pay period">
												{run.periodStart} to {run.periodEnd}
											</TableCell>
											<TableCell data-label="Posting date">{run.postingDate}</TableCell>
											<TableCell data-label="Employees" className="text-right tabular-nums">
												{run.items.length}
											</TableCell>
											<TableCell data-label="Net pay" className="text-right tabular-nums">
												{peso(run.net)}
											</TableCell>
											<TableCell data-label="Status">
												<RunStatus status={run.status} />
											</TableCell>
											<TableCell data-label="Actions">
												<RowActionsMenu label={`Actions for ${run.reference}`}>
													<Button
														type="button"
														size="sm"
														variant="ghost"
														onClick={() => setRunSelection({ id: run.id })}
													>
														View payroll run
													</Button>
												</RowActionsMenu>
											</TableCell>
										</TableRow>
									)}
								/>
							</TabsContent>
							<TabsContent value="employees">
								<PayrollRecordTable
									id="payroll-employees"
									itemLabel="employees"
									records={employees}
									statusFor={employee => (employee.active ? "Active" : "Inactive")}
									statuses={["Active", "Inactive"]}
									searchFor={employee =>
										`${employee.employeeNo} ${employee.name} ${employee.position}`
									}
									searchPlaceholder="Employee number, name, or position"
									columns={[
										{ label: "Employee no." },
										{ label: "Name" },
										{ label: "Position" },
										{ label: "Default basic pay", numeric: true },
										{ label: "Status" },
										{ label: "Actions" },
									]}
									row={employee => (
										<TableRow key={employee.id}>
											<TableCell data-label="Employee no." className="font-medium">
												{employee.employeeNo}
											</TableCell>
											<TableCell data-label="Name">{employee.name}</TableCell>
											<TableCell data-label="Position">{employee.position || "—"}</TableCell>
											<TableCell data-label="Default basic pay" className="text-right tabular-nums">
												{peso(employee.defaultBasicPay)}
											</TableCell>
											<TableCell data-label="Status">
												<Badge variant={employee.active ? "default" : "secondary"}>
													{employee.active ? "Active" : "Inactive"}
												</Badge>
											</TableCell>
											<TableCell data-label="Actions">
												<RowActionsMenu label={`Actions for ${employee.name}`}>
													<Button
														type="button"
														size="sm"
														variant="ghost"
														onClick={() => setEmployeeForm(employee)}
													>
														Edit employee
													</Button>
												</RowActionsMenu>
											</TableCell>
										</TableRow>
									)}
								/>
							</TabsContent>
							<TabsContent value="remittances">
								<PayrollRecordTable
									id="payroll-remittances"
									itemLabel="remittances"
									records={remittances}
									statusFor={({ run, kind }) =>
										run.remittances[kind] ? "Remitted" : "Outstanding"
									}
									statuses={["Outstanding", "Remitted"]}
									searchFor={({ run, kind }) =>
										`${run.reference} ${payrollDeductions[kind]} ${run.remittances[kind]?.reference ?? ""}`
									}
									searchPlaceholder="Payroll reference, deduction, or remittance reference"
									columns={[
										{ label: "Payroll reference" },
										{ label: "Deduction" },
										{ label: "Amount", numeric: true },
										{ label: "Remittance reference" },
										{ label: "Status" },
										{ label: "Actions" },
									]}
									row={({ run, kind, total }) => {
										const remittance = run.remittances[kind]
										return (
											<TableRow key={`${run.id}-${kind}`}>
												<TableCell data-label="Payroll reference" className="font-medium">
													{run.reference}
												</TableCell>
												<TableCell data-label="Deduction">{payrollDeductions[kind]}</TableCell>
												<TableCell data-label="Amount" className="text-right tabular-nums">
													{peso(total)}
												</TableCell>
												<TableCell data-label="Remittance reference">
													<div>
														{remittance?.reference ?? "—"}
														{remittance ? (
															<p className="text-muted-foreground text-xs">{remittance.date}</p>
														) : null}
													</div>
												</TableCell>
												<TableCell data-label="Status">
													<Badge variant={remittance ? "default" : "secondary"}>
														{remittance ? "Remitted" : "Outstanding"}
													</Badge>
												</TableCell>
												<TableCell data-label="Actions">
													<RowActionsMenu
														label={`Actions for ${run.reference} ${payrollDeductions[kind]}`}
													>
														<Button
															type="button"
															size="sm"
															variant="ghost"
															onClick={() => setRunSelection({ id: run.id })}
														>
															View payroll run
														</Button>
														{!remittance ? (
															<Button
																type="button"
																size="sm"
																variant="ghost"
																onClick={() => setRunSelection({ id: run.id, settlement: kind })}
															>
																Record remittance
															</Button>
														) : null}
													</RowActionsMenu>
												</TableCell>
											</TableRow>
										)
									}}
								/>
							</TabsContent>
						</Tabs>
					</>
				) : null}
			</div>
			<Dialog
				open={Boolean(employeeForm)}
				onOpenChange={open => {
					if (!open && !mutation.isPending) closeEmployee()
				}}
			>
				<DialogContent className="sm:max-w-xl" showCloseButton={!mutation.isPending}>
					<DialogHeader>
						<DialogTitle className="text-lg">
							{employeeForm === "new" ? "New Employee" : "Edit Employee"}
						</DialogTitle>
					</DialogHeader>
					{employeeForm ? (
						<EmployeeForm
							key={employeeForm === "new" ? "new" : employeeForm.id}
							employee={employeeForm === "new" ? null : employeeForm}
							pending={mutation.isPending}
							save={command => save(command, closeEmployee)}
							close={closeEmployee}
						/>
					) : null}
				</DialogContent>
			</Dialog>
			<Dialog
				open={preparing && Boolean(payroll.data) && Boolean(accountQuery.data)}
				onOpenChange={open => {
					if (!open && !mutation.isPending) closePrepare()
				}}
			>
				<DialogContent className="sm:max-w-4xl" showCloseButton={!mutation.isPending}>
					<DialogHeader>
						<DialogTitle className="text-lg">Prepare Payroll</DialogTitle>
						<DialogDescription>
							Choose the employees, compensation, deductions, and posting accounts for the run.
						</DialogDescription>
					</DialogHeader>
					{preparing ? (
						<PrepareForm
							employees={employees}
							accounts={accounts}
							plannedPeriod={preparePeriod}
							pending={mutation.isPending}
							save={command => save(command, closePrepare)}
							close={closePrepare}
						/>
					) : null}
				</DialogContent>
			</Dialog>
			<Dialog
				open={Boolean(selectedRun)}
				onOpenChange={open => {
					if (!open && !mutation.isPending) closeRun()
				}}
			>
				<DialogContent className="sm:max-w-3xl" showCloseButton={!mutation.isPending}>
					{selectedRun ? (
						<RunDetails
							key={selectedRun.id}
							run={selectedRun}
							accounts={accounts}
							actorId={actorId}
							pending={mutation.isPending}
							save={save}
							close={closeRun}
							initialSettlement={runSelection?.settlement}
						/>
					) : null}
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
