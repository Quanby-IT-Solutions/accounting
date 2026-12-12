"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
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
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { getApiUrl } from "@/core/lib/utils"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"
import {
	useGlChartAccountsQuery,
	type GlChartAccount,
} from "@/features/general-ledger/api/use-general-ledger"

const queryKey = ["payroll-workspace"] as const
const kinds = Object.keys(payrollDeductions) as PayrollDeduction[]
type Employee = Workspace["employees"][number]
type Item = Extract<PayrollCommand, { action: "prepare" }>["run"]["items"][number]
type SettlementKind = PayrollDeduction | "pay"
const emptyEmployee = {
	employeeNo: "",
	name: "",
	position: "",
	defaultBasicPay: "0.00",
	active: true,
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
		<label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
			{label}
			{children}
		</label>
	)
}

function AccountPicker({
	label,
	name,
	accounts,
	selected,
	type,
}: {
	label: string
	name: string
	accounts: GlChartAccount[]
	selected?: string
	type: "asset" | "expense" | "liability"
}) {
	return (
		<Field label={label}>
			<select
				className="bg-background h-9 rounded-md border px-2 text-sm"
				name={name}
				defaultValue={selected ?? ""}
				required
			>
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
		<form onSubmit={submit} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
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
			<label className="flex items-center gap-2 text-sm">
				<input name="active" type="checkbox" defaultChecked={fields.active} />
				Active employee
			</label>
			<div className="flex justify-end gap-2">
				<Button type="button" variant="outline" onClick={close}>
					Cancel
				</Button>
				<Button disabled={pending}>Save employee</Button>
			</div>
		</form>
	)
}

function PrepareForm({
	employees,
	accounts,
	pending,
	save,
	close,
}: {
	employees: Employee[]
	accounts: GlChartAccount[]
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
		<form onSubmit={submit} className="grid gap-4 rounded-lg border p-4">
			<div className="grid gap-3 sm:grid-cols-3">
				<Field label="Pay period start">
					<Input type="date" name="periodStart" required />
				</Field>
				<Field label="Pay period end">
					<Input type="date" name="periodEnd" required />
				</Field>
				<Field label="Posting date">
					<Input type="date" name="postingDate" required />
				</Field>
			</div>
			<div className="flex items-end gap-2">
				<Field label="Add active employee">
					<select
						className="bg-background h-9 rounded-md border px-2"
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
				<Button type="button" variant="outline" disabled={!adding} onClick={addEmployee}>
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
			<div className="flex justify-end gap-2">
				<Button variant="outline" type="button" onClick={close}>
					Cancel
				</Button>
				<Button disabled={pending || !items.length}>Save draft</Button>
			</div>
		</form>
	)
}

function RunDetails({
	run,
	accounts,
	actorId,
	pending,
	save,
}: {
	run: PayrollRun
	accounts: GlChartAccount[]
	actorId: string
	pending: boolean
	save: (command: PayrollCommand, onSaved?: () => void) => void
}) {
	const [settling, setSettling] = useState<SettlementKind | null>(null)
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
		<details className="rounded-lg border p-4">
			<summary className="cursor-pointer font-medium">
				{run.reference} · {run.periodStart} to {run.periodEnd} · {run.status} · {peso(run.net)} net
			</summary>
			<div className="mt-3 grid gap-3 text-sm">
				<p>
					Gross {peso(run.gross)} · {run.items.length} employee(s) · Posting date {run.postingDate}
				</p>
				<ul className="list-disc pl-5">
					{run.items.map(item => (
						<li key={item.employeeId}>
							{item.employeeName} · Basic {peso(item.basicPay)} · Other {peso(item.otherPay)}
						</li>
					))}
				</ul>
				{run.status === "Draft" ? (
					<div>
						<Button
							disabled={pending || run.createdBy === actorId}
							onClick={() => save({ action: "approve", id: run.id })}
						>
							Approve run
						</Button>
						{run.createdBy === actorId ? (
							<p className="text-muted-foreground mt-2">
								A different payroll user must approve this run.
							</p>
						) : null}
					</div>
				) : null}
				{run.status === "Approved" ? (
					<div>
						<Button disabled={pending} onClick={() => save({ action: "post", id: run.id })}>
							Post to General Ledger
						</Button>
					</div>
				) : null}
				{run.status === "Posted" ? (
					<div className="grid gap-3">
						<Link className="text-primary w-fit underline" href="/accounting/general-ledger">
							Open General Ledger {run.journalEntryId ? `· journal #${run.journalEntryId}` : ""}
						</Link>
						{Number(run.net) > 0 ? (
							<div className="flex items-center justify-between gap-2 border-b pb-2">
								<span>
									Net payroll · {peso(run.net)}{" "}
									{run.payment
										? `· Paid ${run.payment.date} (${run.payment.reference})`
										: "· Outstanding"}
								</span>
								{!run.payment ? (
									<Button size="sm" variant="outline" onClick={() => setSettling("pay")}>
										Record payment
									</Button>
								) : null}
							</div>
						) : null}
						{kinds
							.filter(kind => run.deductionTotals[kind])
							.map(kind => {
								const remittance = run.remittances[kind]
								return (
									<div key={kind} className="flex items-center justify-between gap-2 border-b pb-2">
										<span>
											{payrollDeductions[kind]} · {peso(run.deductionTotals[kind]!)}{" "}
											{remittance
												? `· Remitted ${remittance.date} (${remittance.reference})`
												: "· Outstanding"}
										</span>
										{!remittance ? (
											<Button size="sm" variant="outline" onClick={() => setSettling(kind)}>
												Record remittance
											</Button>
										) : null}
									</div>
								)
							})}
						{settling ? (
							<form
								key={settling}
								onSubmit={submit}
								className="grid gap-3 rounded-md border p-3 sm:grid-cols-2"
							>
								<p className="font-medium sm:col-span-2">
									{settling === "pay"
										? "Record net payroll payment"
										: `Record ${payrollDeductions[settling]} remittance`}
								</p>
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
								<div className="flex justify-end gap-2 self-end">
									<Button type="button" variant="outline" onClick={() => setSettling(null)}>
										Cancel
									</Button>
									<Button disabled={pending}>Record and post</Button>
								</div>
							</form>
						) : null}
					</div>
				) : null}
			</div>
		</details>
	)
}

export function PayrollWorkspace({ actorId }: { actorId: string }) {
	const queryClient = useQueryClient()
	const payroll = useQuery({ queryKey, queryFn: () => payrollRequest(), retry: false })
	const accountQuery = useGlChartAccountsQuery({ isActive: true }, Boolean(payroll.data))
	const accounts = accountQuery.data ?? []
	const [employeeForm, setEmployeeForm] = useState<Employee | "new" | null>(null)
	const [preparing, setPreparing] = useState(false)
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
	return (
		<PsmsModulePage
			title="Payroll and Remittances"
			description="Maintain employees, review payroll, and post payments and statutory remittances."
			headerChildren={
				<Button
					variant="outline"
					nativeButton={false}
					render={<Link href="/accounting/payroll?view=legacy" />}
				>
					Payroll summary records
				</Button>
			}
		>
			<div className="grid gap-6 p-4 md:p-6">
				{payroll.isPending ? <p>Loading payroll…</p> : null}
				{payroll.error ? (
					<p role="alert">{getApiErrorMessage(payroll.error, "Payroll unavailable.")}</p>
				) : null}
				{payroll.data ? (
					<>
						<section className="grid gap-3">
							<div className="flex items-center justify-between gap-2">
								<h2 className="font-semibold">Employee masterfile</h2>
								<Button size="sm" variant="outline" onClick={() => setEmployeeForm("new")}>
									New employee
								</Button>
							</div>
							{employeeForm ? (
								<EmployeeForm
									key={employeeForm === "new" ? "new" : employeeForm.id}
									employee={employeeForm === "new" ? null : employeeForm}
									pending={mutation.isPending}
									save={command => save(command, () => setEmployeeForm(null))}
									close={() => setEmployeeForm(null)}
								/>
							) : null}
							{payroll.data.employees.length ? (
								<div className="divide-y rounded-lg border">
									{payroll.data.employees.map(employee => (
										<div
											key={employee.id}
											className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm"
										>
											<span>
												{employee.employeeNo} · {employee.name} ·{" "}
												{employee.position || "No position set"} ·{" "}
												{employee.active ? "Active" : "Inactive"}
											</span>
											<Button size="sm" variant="ghost" onClick={() => setEmployeeForm(employee)}>
												Edit employee
											</Button>
										</div>
									))}
								</div>
							) : (
								<p className="text-muted-foreground text-sm">No employee records.</p>
							)}
						</section>
						<section className="grid gap-3">
							<div className="flex items-center justify-between gap-2">
								<h2 className="font-semibold">Payroll runs</h2>
								<Button
									size="sm"
									disabled={
										accountQuery.isPending ||
										!payroll.data.employees.some(employee => employee.active)
									}
									onClick={() => setPreparing(true)}
								>
									Prepare payroll
								</Button>
							</div>
							{accountQuery.isError ? (
								<p role="alert">Chart of Accounts could not be loaded.</p>
							) : null}
							{preparing ? (
								<PrepareForm
									employees={payroll.data.employees}
									accounts={accounts}
									pending={mutation.isPending}
									save={command => save(command, () => setPreparing(false))}
									close={() => setPreparing(false)}
								/>
							) : null}
							{payroll.data.runs.length ? (
								payroll.data.runs.map(run => (
									<RunDetails
										key={run.id}
										run={run}
										accounts={accounts}
										actorId={actorId}
										pending={mutation.isPending}
										save={save}
									/>
								))
							) : (
								<p className="text-muted-foreground text-sm">No payroll runs.</p>
							)}
						</section>
					</>
				) : null}
			</div>
		</PsmsModulePage>
	)
}
