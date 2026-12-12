"use client"

import { useState, type FormEvent, type ReactNode } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import {
	ppeCents,
	ppeDepreciationSchedule,
	ppeMoney,
	type PropertyEquipmentAsset,
	type PropertyEquipmentCommand,
	type PropertyEquipmentEvent,
	type PropertyEquipmentWorkspace as Workspace,
} from "@repo/contracts"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { downloadCsv } from "@/core/lib/download-csv"
import { getApiUrl } from "@/core/lib/utils"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"
import { useGlChartAccountsQuery } from "@/features/general-ledger/api/use-general-ledger"

const key = ["property-equipment-workspace"] as const
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const localDate = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim()
const cash = (value: string) => peso.format(Number(value))

async function request(command?: PropertyEquipmentCommand): Promise<Workspace> {
	const response = await fetch(`${getApiUrl()}/property-equipment`, {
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
		throw new Error(getApiErrorMessage(body, "Property transaction could not be loaded or saved."))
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

function ShortField({
	name,
	label,
	value,
	type = "text",
	required = true,
	list,
}: {
	name: string
	label: string
	value?: string
	type?: string
	required?: boolean
	list?: string
}) {
	return (
		<Field label={label}>
			<Input
				name={name}
				type={type}
				defaultValue={value}
				required={required}
				list={list}
				min={type === "number" ? 0 : undefined}
				step={type === "number" ? "any" : undefined}
			/>
		</Field>
	)
}

type Save = (command: PropertyEquipmentCommand) => void
type EditMode = "register" | "transfer" | "dispose"

function PropertyForm({
	mode,
	asset,
	pending,
	save,
	close,
}: {
	mode: EditMode
	asset?: PropertyEquipmentAsset
	pending: boolean
	save: Save
	close: () => void
}) {
	const [disposalMethod, setDisposalMethod] = useState<"Sale" | "Write-off" | "Donation">(
		"Write-off"
	)
	const [operationId] = useState(() => crypto.randomUUID())
	const title =
		mode === "register"
			? "Register asset"
			: mode === "transfer"
				? "Transfer custody"
				: "Post disposal"
	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		const form = new FormData(event.currentTarget)
		if (mode === "register") {
			const journal = text(form, "acquisitionJournalEntryId")
			save({
				action: "register",
				id: operationId,
				asset: {
					assetNo: text(form, "assetNo"),
					name: text(form, "name"),
					acquiredOn: text(form, "date"),
					acquisitionReference: text(form, "reference"),
					acquisitionJournalEntryId: journal ? Number(journal) : undefined,
					cost: text(form, "cost"),
					residual: text(form, "residual"),
					lifeMonths: Number(text(form, "lifeMonths")),
					location: text(form, "location"),
					custodian: text(form, "custodian"),
					assetAccount: text(form, "assetAccount"),
					accumulatedAccount: text(form, "accumulatedAccount"),
					expenseAccount: text(form, "expenseAccount"),
				},
			})
		} else if (asset && mode === "transfer") {
			save({
				action: "transfer",
				id: asset.id,
				operationId,
				date: text(form, "date"),
				reference: text(form, "reference"),
				location: text(form, "location"),
				custodian: text(form, "custodian"),
			})
		} else if (asset) {
			save({
				action: "dispose",
				id: asset.id,
				operationId,
				date: text(form, "date"),
				reference: text(form, "reference"),
				method: disposalMethod,
				proceeds: text(form, "proceeds") || "0",
				cashAccount: text(form, "cashAccount") || undefined,
				lossAccount: text(form, "lossAccount") || undefined,
				gainAccount: text(form, "gainAccount") || undefined,
			})
		}
	}
	return (
		<form onSubmit={submit} className="grid gap-4 rounded-lg border p-4 print:hidden">
			<h2 className="font-semibold">{title}</h2>
			<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
				{mode === "register" && (
					<>
						<ShortField name="assetNo" label="Property number" />
						<ShortField name="name" label="Description" />
						<ShortField
							name="acquisitionJournalEntryId"
							label="Posted acquisition journal ID (optional)"
							type="number"
							required={false}
						/>
					</>
				)}
				<ShortField
					name="date"
					label={mode === "register" ? "Acquisition date" : "Transaction date"}
					type="date"
					value={localDate()}
				/>
				<ShortField
					name="reference"
					label={mode === "register" ? "Acquisition reference" : "Approval or document reference"}
				/>
				{mode !== "dispose" && (
					<>
						<ShortField name="location" label="Office or location" />
						<ShortField name="custodian" label="Accountable officer" />
					</>
				)}
				{mode === "register" && (
					<>
						<ShortField name="cost" label="Acquisition cost" type="number" />
						<ShortField name="residual" label="Residual value" type="number" value="0" />
						<ShortField name="lifeMonths" label="Useful life (months)" type="number" />
						<ShortField name="assetAccount" label="Asset account code" list="ppe-accounts" />
						<ShortField
							name="accumulatedAccount"
							label="Accumulated depreciation account code"
							list="ppe-accounts"
						/>
						<ShortField
							name="expenseAccount"
							label="Depreciation expense account code"
							list="ppe-accounts"
						/>
					</>
				)}
				{mode === "dispose" && (
					<>
						<Field label="Disposal method">
							<select
								className="bg-background h-9 rounded-md border px-2"
								value={disposalMethod}
								onChange={event => setDisposalMethod(event.target.value as typeof disposalMethod)}
							>
								<option>Write-off</option>
								<option>Donation</option>
								<option>Sale</option>
							</select>
						</Field>
						{disposalMethod === "Sale" && (
							<>
								<ShortField name="proceeds" label="Sale proceeds" type="number" />
								<ShortField name="cashAccount" label="Cash account code" list="ppe-accounts" />
								<ShortField
									name="gainAccount"
									label="Gain account code (if proceeds exceed carrying amount)"
									list="ppe-accounts"
									required={false}
								/>
							</>
						)}
						<ShortField
							name="lossAccount"
							label="Loss account code (if carrying amount exceeds proceeds)"
							list="ppe-accounts"
							required={false}
						/>
					</>
				)}
			</div>
			<div className="flex flex-wrap gap-2">
				<Button type="submit" disabled={pending}>
					{title}
				</Button>
				<Button type="button" variant="outline" onClick={close}>
					Cancel
				</Button>
			</div>
		</form>
	)
}

function eventDetail(event: PropertyEquipmentEvent) {
	if (event.kind === "transfer")
		return `${event.fromLocation} → ${event.location} · ${event.custodian}`
	if (event.kind === "depreciation") return cash(event.amount)
	return `${event.method} · carrying amount ${cash(event.bookValue)} · proceeds ${cash(event.proceeds)}`
}

function csvCell(value: string | number) {
	const text = String(value)
	const safe = /^[=@+\-\t\r\n]/.test(text) ? `'${text}` : text
	return `"${safe.replaceAll('"', '""')}"`
}

function exportCard(asset: PropertyEquipmentAsset) {
	const events = asset.events.toSorted((a, b) => a.date.localeCompare(b.date))
	const rows: Array<Array<string | number>> = [
		[
			"Property Number",
			"Description",
			"Custodian",
			"Office",
			"Acquired",
			"Cost",
			"Residual Value",
			"Useful Life (Months)",
		],
		[
			asset.assetNo,
			asset.name,
			asset.custodian,
			asset.location,
			asset.acquiredOn,
			asset.cost,
			asset.residual,
			asset.lifeMonths,
		],
		[],
		["Date", "Transaction", "Reference", "Details", "General Journal ID"],
		[
			asset.acquiredOn,
			"Acquisition",
			asset.acquisitionReference,
			asset.cost,
			asset.acquisitionJournalEntryId ?? "",
		],
		...events.map(event => [
			event.date,
			event.kind,
			event.reference,
			eventDetail(event),
			"journalEntryId" in event ? event.journalEntryId : "",
		]),
		[],
		[
			"Depreciation Period",
			"Scheduled Amount",
			"Scheduled Accumulated Depreciation",
			"Scheduled Carrying Amount",
			"Posted Journal ID",
		],
		...ppeDepreciationSchedule(asset).map(row => [
			row.period,
			row.amount,
			row.accumulated,
			row.bookValue,
			row.posted?.journalEntryId ?? "",
		]),
	]
	downloadCsv(
		`${asset.assetNo.replace(/[^a-z0-9_-]/gi, "-")}-ppe-ledger.csv`,
		rows.map(row => row.map(csvCell).join(",")).join("\r\n")
	)
}

function LedgerCard({
	asset,
	pending,
	save,
}: {
	asset: PropertyEquipmentAsset
	pending: boolean
	save: Save
}) {
	const schedule = ppeDepreciationSchedule(asset)
	const next = schedule.find(row => !row.posted && ppeCents(row.amount) > 0n)
	const isDisposed = asset.events.some(event => event.kind === "disposal")
	const accumulated = asset.events.reduce(
		(sum, event) => sum + (event.kind === "depreciation" ? ppeCents(event.amount) : 0n),
		0n
	)
	const events = asset.events.toSorted((a, b) => a.date.localeCompare(b.date))
	return (
		<div id="ppe-ledger-card" className="grid gap-4 rounded-lg border p-4 print:border-0">
			<style>{`@media print { body * { visibility: hidden } #ppe-ledger-card, #ppe-ledger-card * { visibility: visible } #ppe-ledger-card { position: absolute; left: 0; top: 0; width: 100%; } }`}</style>
			<div className="flex flex-wrap justify-between gap-2">
				<div>
					<h2 className="text-lg font-semibold">PPE Ledger Card · {asset.assetNo}</h2>
					<p>{asset.name}</p>
				</div>
				<div className="flex gap-2 print:hidden">
					<Button variant="outline" onClick={() => exportCard(asset)}>
						Export CSV
					</Button>
					<Button variant="outline" onClick={() => window.print()}>
						Print ledger
					</Button>
				</div>
			</div>
			<dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
				{[
					["Location", asset.location],
					["Accountable officer", asset.custodian],
					["Status", isDisposed ? "Disposed" : "Active"],
					["Acquired", asset.acquiredOn],
					["Acquisition cost", cash(asset.cost)],
					["Residual value", cash(asset.residual)],
					["Useful life", `${asset.lifeMonths} months`],
					[
						"Carrying amount",
						isDisposed ? cash("0") : cash(ppeMoney(ppeCents(asset.cost) - accumulated)),
					],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground text-sm">{label}</dt>
						<dd className="font-medium">{value}</dd>
					</div>
				))}
			</dl>
			<section className="overflow-x-auto">
				<h3 className="mb-2 font-semibold">Property transactions</h3>
				<table className="w-full border-collapse text-left text-sm [&_td]:border-b [&_td]:py-2 [&_th]:py-2">
					<thead>
						<tr>
							<th>Date</th>
							<th>Transaction</th>
							<th>Reference</th>
							<th>Details</th>
							<th>Journal ID</th>
						</tr>
					</thead>
					<tbody>
						<tr>
							<td>{asset.acquiredOn}</td>
							<td>Acquisition</td>
							<td>{asset.acquisitionReference}</td>
							<td>{cash(asset.cost)}</td>
							<td>{asset.acquisitionJournalEntryId ?? "—"}</td>
						</tr>
						{events.map(event => (
							<tr key={event.operationId}>
								<td>{event.date}</td>
								<td className="capitalize">{event.kind}</td>
								<td>{event.reference}</td>
								<td>{eventDetail(event)}</td>
								<td>{"journalEntryId" in event ? event.journalEntryId : "—"}</td>
							</tr>
						))}
					</tbody>
				</table>
			</section>
			<section className="overflow-x-auto">
				<h3 className="mb-2 font-semibold">Straight-line depreciation schedule</h3>
				{schedule.length ? (
					<table className="w-full border-collapse text-left text-sm [&_td]:border-b [&_td]:py-2 [&_th]:py-2">
						<thead>
							<tr>
								<th>Period</th>
								<th>Scheduled depreciation</th>
								<th>Accumulated</th>
								<th>Carrying amount</th>
								<th>Status</th>
							</tr>
						</thead>
						<tbody>
							{schedule.map(row => (
								<tr key={row.period}>
									<td>{row.period}</td>
									<td>{cash(row.amount)}</td>
									<td>{cash(row.accumulated)}</td>
									<td>{cash(row.bookValue)}</td>
									<td>
										{row.posted ? (
											`Posted · Journal ${row.posted.journalEntryId}`
										) : !isDisposed && row === next && row.date <= localDate() ? (
											<Button
												size="sm"
												variant="outline"
												className="print:hidden"
												disabled={pending}
												onClick={() =>
													save({ action: "depreciate", id: asset.id, period: row.period })
												}
											>
												Post depreciation
											</Button>
										) : row.amount === "0.00" ? (
											"No charge"
										) : (
											"Scheduled"
										)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className="text-muted-foreground text-sm">
						No scheduled depreciation before disposal.
					</p>
				)}
			</section>
		</div>
	)
}

export function PropertyEquipmentWorkspace() {
	const cache = useQueryClient()
	const query = useQuery({ queryKey: key, queryFn: () => request(), retry: false })
	const accounts = useGlChartAccountsQuery({ isActive: true }, Boolean(query.data))
	const [search, setSearch] = useState("")
	const [selection, setSelection] = useState<string>()
	const [mode, setMode] = useState<EditMode>()
	const mutation = useMutation({
		mutationFn: request,
		onSuccess: (data, command) => {
			cache.setQueryData(key, data)
			if (command) setSelection(command.id)
			if (command && ["depreciate", "dispose"].includes(command.action))
				void invalidateAccountingPostingQueries(cache)
			setMode(undefined)
			toast.success("Property record saved.")
		},
		onError: error => toast.error(getApiErrorMessage(error, "Property operation failed.")),
	})
	const assets = query.data?.assets ?? []
	const matching = assets.filter(asset =>
		`${asset.assetNo} ${asset.name} ${asset.location}`
			.toLowerCase()
			.includes(search.trim().toLowerCase())
	)
	const selected = matching.find(asset => asset.id === selection) ?? matching[0]
	const active = selected && !selected.events.some(event => event.kind === "disposal")
	return (
		<PsmsModulePage
			title="Property, Plant and Equipment"
			description="Maintain property records, transfer custody, and post depreciation and disposals."
		>
			<div className="grid gap-4">
				{query.isPending && <p className="text-muted-foreground">Loading property records…</p>}
				{query.error && (
					<p role="alert">{getApiErrorMessage(query.error, "Property records unavailable.")}</p>
				)}
				{query.data && (
					<>
						<datalist id="ppe-accounts">
							{accounts.data?.map(account => (
								<option key={account.id} value={account.accountCode}>
									{account.title}
								</option>
							))}
						</datalist>
						<div className="flex flex-wrap gap-2 print:hidden">
							<Input
								className="max-w-sm"
								aria-label="Search property"
								placeholder="Search property number, description, or office"
								value={search}
								onChange={event => setSearch(event.target.value)}
							/>
							<Button onClick={() => setMode("register")}>Register asset</Button>
							<Button variant="outline" render={<Link href="/accounting/general-journal" />}>
								General Journal
							</Button>
						</div>
						<div className="flex flex-wrap gap-2 print:hidden" aria-label="Property masterfile">
							{matching.map(asset => (
								<Button
									key={asset.id}
									aria-pressed={asset.id === selected?.id}
									variant={asset.id === selected?.id ? "default" : "outline"}
									onClick={() => {
										setMode(undefined)
										setSelection(asset.id)
									}}
								>
									{asset.assetNo} · {asset.name}
								</Button>
							))}
							{matching.length === 0 && (
								<p className="text-muted-foreground text-sm">No property matches.</p>
							)}
						</div>
						{active && (
							<div className="flex flex-wrap gap-2 print:hidden">
								<Button variant="outline" onClick={() => setMode("transfer")}>
									Transfer custody
								</Button>
								<Button variant="outline" onClick={() => setMode("dispose")}>
									Record disposal
								</Button>
							</div>
						)}
						{(mode === "register" || (mode && active)) && (
							<PropertyForm
								key={`${mode}:${selected?.id ?? ""}`}
								mode={mode}
								asset={selected}
								pending={mutation.isPending}
								save={mutation.mutate}
								close={() => setMode(undefined)}
							/>
						)}
						{selected && (
							<LedgerCard asset={selected} pending={mutation.isPending} save={mutation.mutate} />
						)}
					</>
				)}
			</div>
		</PsmsModulePage>
	)
}
