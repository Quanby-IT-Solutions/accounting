"use client"

import { Suspense, useState, type FormEvent } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Add01Icon, Download01Icon, PrinterIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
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

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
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
import { downloadCsv } from "@/core/lib/download-csv"
import { getApiUrl } from "@/core/lib/utils"
import { authClient } from "@/services/better-auth/auth-client"
import { invalidateAccountingPostingQueries } from "@/features/accounting-engine/lib/invalidate-accounting-posting-queries"
import { FinanceSummaryStrip } from "@/features/accounting-fmis/components/finance-summary-strip"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { useGlChartAccountsQuery } from "@/features/general-ledger/api/use-general-ledger"
import { AccountingRecordLoadError } from "@/app/(site)/(workspace)/accounting/components/accounting-record-load-error"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

const key = ["property-equipment-workspace"] as const
const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const localDate = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim()
const cash = (value: string) => peso.format(Number(value))
const title = "Property, Plant and Equipment"
const description =
	"Maintain property records, transfer custody, and post depreciation and disposals."
const money = (value: bigint) => cash(ppeMoney(value))

function isDisposed(asset: PropertyEquipmentAsset) {
	return asset.events.some(event => event.kind === "disposal")
}

function carryingAmount(asset: PropertyEquipmentAsset) {
	if (isDisposed(asset)) return 0n
	return asset.events.reduce(
		(amount, event) => (event.kind === "depreciation" ? amount - ppeCents(event.amount) : amount),
		ppeCents(asset.cost)
	)
}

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

function ShortField({
	name,
	label,
	value,
	type = "text",
	required = true,
	list,
	min,
	step,
}: {
	name: string
	label: string
	value?: string
	type?: string
	required?: boolean
	list?: string
	min?: number
	step?: string
}) {
	const id = `ppe-${name}`
	return (
		<div className="min-w-0 space-y-2">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				name={name}
				type={type}
				defaultValue={value}
				required={required}
				list={list}
				min={min}
				step={step}
			/>
		</div>
	)
}

type Save = (command: PropertyEquipmentCommand) => void
type EditMode = "register" | "transfer" | "dispose"
type DisposalMethod = "Sale" | "Write-off" | "Donation"
const disposalMethods: DisposalMethod[] = ["Write-off", "Donation", "Sale"]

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
	const [disposalMethod, setDisposalMethod] = useState<DisposalMethod>("Write-off")
	const [operationId] = useState(() => crypto.randomUUID())
	const title =
		mode === "register"
			? "Register asset"
			: mode === "transfer"
				? "Transfer custody"
				: "Record disposal"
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
		<form onSubmit={submit} className="grid gap-5">
			<DialogHeader>
				<DialogTitle>{title}</DialogTitle>
				<DialogDescription>
					{asset && mode !== "register"
						? `${asset.assetNo} · ${asset.name}`
						: "Enter the acquisition details and depreciation accounts for the property record."}
				</DialogDescription>
			</DialogHeader>
			<div className="grid gap-4 sm:grid-cols-2">
				{mode === "register" && (
					<>
						<ShortField name="assetNo" label="Property number" />
						<ShortField name="name" label="Description" />
						<ShortField
							name="acquisitionJournalEntryId"
							label="Posted acquisition journal ID (optional)"
							type="number"
							min={1}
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
						<ShortField name="cost" label="Acquisition cost" type="number" min={0} step="0.01" />
						<ShortField
							name="residual"
							label="Residual value"
							type="number"
							value="0"
							min={0}
							step="0.01"
						/>
						<ShortField name="lifeMonths" label="Useful life (months)" type="number" min={1} />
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
						<div className="space-y-2">
							<Label htmlFor="ppe-disposal-method">Disposal method</Label>
							<Select
								value={disposalMethod}
								onValueChange={value => value && setDisposalMethod(value)}
							>
								<SelectTrigger id="ppe-disposal-method" className="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{disposalMethods.map(method => (
										<SelectItem key={method} value={method}>
											{method}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
						{disposalMethod === "Sale" && (
							<>
								<ShortField
									name="proceeds"
									label="Sale proceeds"
									type="number"
									min={0.01}
									step="0.01"
								/>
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
			<DialogFooter className="-mx-4 -mb-4">
				<Button type="button" variant="outline" onClick={close} disabled={pending}>
					Cancel
				</Button>
				<Button type="submit" disabled={pending}>
					{pending ? "Saving…" : mode === "dispose" ? "Post disposal" : title}
				</Button>
			</DialogFooter>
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

function DepreciationSchedule({
	asset,
	save,
	pending = false,
}: {
	asset: PropertyEquipmentAsset
	save?: Save
	pending?: boolean
}) {
	const schedule = ppeDepreciationSchedule(asset)
	const next = schedule.find(row => !row.posted && ppeCents(row.amount) > 0n)
	const canPost = Boolean(save && !isDisposed(asset))
	return (
		<section className="min-w-0 space-y-3">
			<h2 className="text-sm font-semibold">Straight-line depreciation schedule</h2>
			<Table
				appearance="source-document"
				className="min-w-[620px] print:min-w-0"
				containerClassName="rounded-lg print:overflow-visible"
			>
				<TableHeader>
					<TableRow className="bg-muted/40">
						<TableHead scope="col" className="pl-4">
							Period
						</TableHead>
						<TableHead scope="col" className="text-right">
							Scheduled depreciation
						</TableHead>
						<TableHead scope="col" className="text-right">
							Accumulated
						</TableHead>
						<TableHead scope="col" className="text-right">
							Carrying amount
						</TableHead>
						<TableHead scope="col" className="pr-4">
							Status
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{schedule.length === 0 ? (
						<TableRow>
							<TableCell colSpan={5} className="text-muted-foreground py-8 text-center">
								No scheduled depreciation before disposal.
							</TableCell>
						</TableRow>
					) : (
						schedule.map(row => (
							<TableRow key={row.period} className="print:break-inside-avoid">
								<TableCell className="pl-4 font-medium tabular-nums">{row.period}</TableCell>
								<TableCell className="text-right tabular-nums">{cash(row.amount)}</TableCell>
								<TableCell className="text-right tabular-nums">{cash(row.accumulated)}</TableCell>
								<TableCell className="text-right tabular-nums">{cash(row.bookValue)}</TableCell>
								<TableCell className="pr-4">
									<div className="flex flex-wrap items-center gap-2">
										<Badge variant={row.posted ? "secondary" : "outline"}>
											{row.posted ? "Posted" : row.amount === "0.00" ? "No charge" : "Scheduled"}
										</Badge>
										{row.posted && (
											<span className="text-muted-foreground text-xs">
												Journal {row.posted.journalEntryId}
											</span>
										)}
										{canPost && row === next && row.date <= localDate() && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="print:hidden"
												disabled={pending}
												onClick={() =>
													save?.({ action: "depreciate", id: asset.id, period: row.period })
												}
											>
												Post depreciation
											</Button>
										)}
									</div>
								</TableCell>
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
		</section>
	)
}

function LedgerCard({ asset }: { asset: PropertyEquipmentAsset }) {
	const events = asset.events.toSorted((a, b) => a.date.localeCompare(b.date))
	return (
		<div
			id="ppe-ledger-card"
			className="bg-card min-w-0 space-y-4 rounded-lg border p-4 print:border-0"
		>
			<style>{`@media print { body * { visibility: hidden } #ppe-ledger-card, #ppe-ledger-card * { visibility: visible } #ppe-ledger-card { position: absolute; left: 0; top: 0; width: 100%; } #ppe-ledger-card [data-slot="table-container"] { max-height: none !important; overflow: visible !important; } }`}</style>
			<div className="flex flex-wrap justify-between gap-3">
				<div>
					<h2 className="text-base font-semibold">PPE Ledger Card · {asset.assetNo}</h2>
					<p className="text-muted-foreground mt-1 text-sm">{asset.name}</p>
				</div>
				<div className="flex flex-wrap items-start gap-2 print:hidden">
					<Button type="button" variant="outline" size="sm" onClick={() => exportCard(asset)}>
						<HugeiconsIcon icon={Download01Icon} className="size-4" aria-hidden="true" />
						Export CSV
					</Button>
					<Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
						<HugeiconsIcon icon={PrinterIcon} className="size-4" aria-hidden="true" />
						Print ledger
					</Button>
				</div>
			</div>
			<dl className="bg-muted/30 grid gap-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
				{[
					["Location", asset.location],
					["Accountable officer", asset.custodian],
					["Status", isDisposed(asset) ? "Disposed" : "Active"],
					["Acquired", asset.acquiredOn],
					["Acquisition cost", cash(asset.cost)],
					["Residual value", cash(asset.residual)],
					["Useful life", `${asset.lifeMonths} months`],
					["Carrying amount", money(carryingAmount(asset))],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground text-sm">{label}</dt>
						<dd className="font-medium">{value}</dd>
					</div>
				))}
			</dl>
			<section className="min-w-0 space-y-3">
				<h3 className="text-sm font-semibold">Property transactions</h3>
				<Table
					appearance="source-document"
					sizing="natural"
					className="min-w-[640px] print:min-w-0"
					containerClassName="rounded-lg print:overflow-visible"
				>
					<TableHeader>
						<TableRow className="bg-muted/40">
							<TableHead scope="col" className="pl-4">
								Date
							</TableHead>
							<TableHead scope="col" className="print:whitespace-nowrap">
								Transaction
							</TableHead>
							<TableHead scope="col" className="print:min-w-32">
								Reference
							</TableHead>
							<TableHead scope="col">Details</TableHead>
							<TableHead scope="col" className="pr-4 print:whitespace-nowrap">
								Journal ID
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						<TableRow>
							<TableCell className="pl-4 tabular-nums">{asset.acquiredOn}</TableCell>
							<TableCell className="print:whitespace-nowrap">Acquisition</TableCell>
							<TableCell>{asset.acquisitionReference}</TableCell>
							<TableCell>{cash(asset.cost)}</TableCell>
							<TableCell className="pr-4">{asset.acquisitionJournalEntryId ?? "—"}</TableCell>
						</TableRow>
						{events.map(event => (
							<TableRow key={event.operationId} className="print:break-inside-avoid">
								<TableCell className="pl-4 tabular-nums">{event.date}</TableCell>
								<TableCell className="capitalize print:whitespace-nowrap">{event.kind}</TableCell>
								<TableCell>{event.reference}</TableCell>
								<TableCell>{eventDetail(event)}</TableCell>
								<TableCell className="pr-4">
									{"journalEntryId" in event ? event.journalEntryId : "—"}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</section>
			<DepreciationSchedule asset={asset} />
		</div>
	)
}

type PropertyTab = "assets" | "depreciation" | "ledger"
type PropertyEditor = { mode: "register" } | { mode: "transfer" | "dispose"; assetId: string }
const propertyStatuses = { all: "All statuses", active: "Active", disposed: "Disposed" } as const
type StatusFilter = keyof typeof propertyStatuses

function PropertyWorkspaceBody() {
	const searchParams = useSearchParams()
	const tabParam = searchParams.get("tab")
	const tab: PropertyTab =
		tabParam === "depreciation" || tabParam === "ledger" ? tabParam : "assets"
	const assetParam = searchParams.get("asset")
	const { data: session, isPending: isSessionPending } = authClient.useSession()
	const user = session?.user as
		| { isAdmin?: boolean; role?: string; workspaceRole?: string; isReadOnlyWorkspace?: boolean }
		| undefined
	const canWrite = Boolean(
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin || user.role === "accountant" || user.workspaceRole === "administrator")
	)
	const cache = useQueryClient()
	const query = useQuery({ queryKey: key, queryFn: () => request(), retry: false })
	const [editor, setEditor] = useState<PropertyEditor>()
	const accounts = useGlChartAccountsQuery(
		{ isActive: true },
		Boolean(query.data && editor && editor.mode !== "transfer")
	)
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
	const mutation = useMutation({
		mutationFn: request,
		onSuccess: (data, command) => {
			cache.setQueryData(key, data)
			if (command && ["depreciate", "dispose"].includes(command.action))
				void invalidateAccountingPostingQueries(cache)
			setEditor(undefined)
			toast.success("Property record saved.")
		},
		onError: error => toast.error(getApiErrorMessage(error, "Property operation failed.")),
	})
	const assets = query.data?.assets ?? []
	const searchText = search.trim().toLowerCase()
	const matching = assets.filter(
		asset =>
			(statusFilter === "all" || (statusFilter === "disposed") === isDisposed(asset)) &&
			`${asset.assetNo} ${asset.name} ${asset.location} ${asset.custodian}`
				.toLowerCase()
				.includes(searchText)
	)
	const pagination = useRecordPagination(matching, `${searchText}|${statusFilter}`)
	const selected = assets.find(asset => asset.id === assetParam) ?? assets[0]
	const editingAsset =
		editor && "assetId" in editor ? assets.find(asset => asset.id === editor.assetId) : undefined
	const disposedCount = assets.filter(isDisposed).length
	const totalCarrying = assets.reduce((total, asset) => total + carryingAmount(asset), 0n)

	function showTab(destination: PropertyTab, assetId?: string) {
		const params = new URLSearchParams(searchParams.toString())
		if (destination === "assets") params.delete("tab")
		else params.set("tab", destination)
		if (assetId) params.set("asset", assetId)
		else params.delete("asset")
		const queryString = params.toString()
		const next = `${window.location.pathname}${queryString ? `?${queryString}` : ""}`
		if (next !== `${window.location.pathname}${window.location.search}`)
			window.history.pushState(null, "", next)
	}

	const assetSelector = selected ? (
		<div className="space-y-2 print:hidden">
			<Label htmlFor="ppe-selected-asset">Property</Label>
			<Select
				value={selected.id}
				onValueChange={value => {
					if (value) showTab(tab, value)
				}}
			>
				<SelectTrigger id="ppe-selected-asset" className="w-full max-w-sm">
					<SelectValue>
						{selected.assetNo} · {selected.name}
					</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{assets.map(asset => (
						<SelectItem key={asset.id} value={asset.id}>
							{asset.assetNo} · {asset.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	) : (
		<p className="text-muted-foreground py-8 text-center text-sm">
			No property records are available.
		</p>
	)

	return (
		<PsmsModulePage
			title={title}
			description={description}
			headerChildren={
				<div className="flex flex-wrap gap-2 print:hidden">
					<Button
						size="sm"
						variant="outline"
						nativeButton={false}
						render={<Link href="/accounting/general-journal" />}
					>
						General Journal
					</Button>
					{canWrite && (
						<Button
							type="button"
							size="sm"
							disabled={!query.data || mutation.isPending}
							onClick={() => setEditor({ mode: "register" })}
						>
							<HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
							Register asset
						</Button>
					)}
				</div>
			}
		>
			<div className="min-w-0 space-y-4">
				{(query.isPending || isSessionPending) && <ModuleLoadingSkeleton />}
				{query.isError && (
					<AccountingRecordLoadError
						title="property records"
						error={query.error}
						isRetrying={query.isFetching}
						onRetry={query.refetch}
					/>
				)}
				{query.data && (
					<>
						<FinanceSummaryStrip
							className="print:hidden"
							items={[
								{ label: "Registered Assets", value: assets.length },
								{ label: "Active Assets", value: assets.length - disposedCount },
								{ label: "Disposed Assets", value: disposedCount },
								{ label: "Total Carrying Amount", value: money(totalCarrying) },
							]}
						/>
						<Tabs
							value={tab}
							onValueChange={value => {
								if (value === "assets") showTab(value, assetParam ?? undefined)
								if (value === "depreciation" || value === "ledger") showTab(value, selected?.id)
							}}
							className="min-w-0 gap-4"
						>
							<div className="min-w-0 overflow-x-auto border-b pb-1 print:hidden">
								<TabsList aria-label="Property and equipment views">
									<TabsTrigger value="assets" className="px-3">
										Asset masterfile
									</TabsTrigger>
									<TabsTrigger value="depreciation" className="px-3">
										Depreciation
									</TabsTrigger>
									<TabsTrigger value="ledger" className="px-3">
										PPE ledger cards
									</TabsTrigger>
								</TabsList>
							</div>
							<TabsContent value="assets" className="min-w-0">
								<section
									className="bg-card min-w-0 space-y-4 rounded-lg border p-4"
									aria-label="Asset masterfile"
								>
									<SourceDocumentToolbar
										id="ppe-search"
										search={search}
										onSearchChange={setSearch}
										placeholder="Search property number, description, office, or officer"
										countLabel={`${matching.length} ${matching.length === 1 ? "asset" : "assets"}`}
										onReset={
											search || statusFilter !== "all"
												? () => {
														setSearch("")
														setStatusFilter("all")
													}
												: undefined
										}
										filterGridClassName="xl:grid-cols-[minmax(0,1fr)_180px]"
									>
										<div className="space-y-1.5">
											<Label htmlFor="ppe-status" className="text-muted-foreground text-xs">
												Status
											</Label>
											<Select
												value={statusFilter}
												onValueChange={value => setStatusFilter(value ?? "all")}
											>
												<SelectTrigger id="ppe-status" className="h-9 w-full">
													<SelectValue>{propertyStatuses[statusFilter]}</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="all">{propertyStatuses.all}</SelectItem>
													<SelectItem value="active">{propertyStatuses.active}</SelectItem>
													<SelectItem value="disposed">{propertyStatuses.disposed}</SelectItem>
												</SelectContent>
											</Select>
										</div>
									</SourceDocumentToolbar>
									<Table
										appearance="source-document"
										sizing="natural"
										stackOnSmallScreens
										aria-label="Registered property"
									>
										<TableHeader>
											<TableRow className="bg-muted/40">
												<TableHead scope="col" className="pl-4">
													Property number
												</TableHead>
												<TableHead scope="col">Description</TableHead>
												<TableHead scope="col">Office</TableHead>
												<TableHead scope="col">Accountable officer</TableHead>
												<TableHead scope="col" className="text-right">
													Carrying amount
												</TableHead>
												<TableHead scope="col">Status</TableHead>
												<TableHead scope="col" className="w-16 text-right">
													<span className="sr-only">Actions</span>
												</TableHead>
											</TableRow>
										</TableHeader>
										<TableBody>
											{pagination.pageItems.length ? (
												pagination.pageItems.map(asset => {
													const disposed = isDisposed(asset)
													return (
														<TableRow key={asset.id}>
															<TableCell data-label="Property number" className="font-medium">
																{asset.assetNo}
															</TableCell>
															<TableCell data-label="Description">{asset.name}</TableCell>
															<TableCell data-label="Office">{asset.location}</TableCell>
															<TableCell data-label="Accountable officer">
																{asset.custodian}
															</TableCell>
															<TableCell
																data-label="Carrying amount"
																className="text-right tabular-nums"
															>
																{money(carryingAmount(asset))}
															</TableCell>
															<TableCell data-label="Status">
																<Badge variant={disposed ? "outline" : "secondary"}>
																	{disposed ? "Disposed" : "Active"}
																</Badge>
															</TableCell>
															<TableCell data-label="Actions" className="text-right">
																<DataTableRowActions
																	row={asset}
																	label={`Actions for ${asset.assetNo}`}
																	onView={row => showTab("ledger", row.id)}
																	customActions={[
																		{
																			label: "Depreciation schedule",
																			onClick: row => showTab("depreciation", row.id),
																		},
																		{ label: "Export ledger CSV", onClick: exportCard },
																		...(canWrite && !disposed
																			? [
																					{
																						label: "Transfer custody",
																						onClick: (row: PropertyEquipmentAsset) =>
																							setEditor({ mode: "transfer", assetId: row.id }),
																					},
																					{
																						label: "Record disposal",
																						onClick: (row: PropertyEquipmentAsset) =>
																							setEditor({ mode: "dispose", assetId: row.id }),
																					},
																				]
																			: []),
																	]}
																/>
															</TableCell>
														</TableRow>
													)
												})
											) : (
												<TableRow>
													<TableCell colSpan={7} className="text-muted-foreground py-8 text-center">
														{assets.length
															? "No properties match the current filters."
															: "No property records are available."}
													</TableCell>
												</TableRow>
											)}
										</TableBody>
									</Table>
									<RecordPagination {...pagination} itemLabel="assets" />
								</section>
							</TabsContent>
							<TabsContent value="depreciation" className="min-w-0">
								<div className="bg-card min-w-0 space-y-4 rounded-lg border p-4">
									{assetSelector}
									{selected && (
										<DepreciationSchedule
											asset={selected}
											pending={mutation.isPending}
											save={canWrite ? mutation.mutate : undefined}
										/>
									)}
								</div>
							</TabsContent>
							<TabsContent value="ledger" className="min-w-0 space-y-4">
								<div className="bg-card rounded-lg border p-4 print:hidden">{assetSelector}</div>
								{selected && <LedgerCard asset={selected} />}
							</TabsContent>
						</Tabs>
						<Dialog
							open={Boolean(editor && canWrite)}
							onOpenChange={open => {
								if (!open && !mutation.isPending) setEditor(undefined)
							}}
						>
							{editor && (
								<DialogContent className="sm:max-w-2xl">
									<datalist id="ppe-accounts">
										{accounts.data?.map(account => (
											<option key={account.id} value={account.accountCode}>
												{account.title}
											</option>
										))}
									</datalist>
									<PropertyForm
										key={`${editor.mode}:${editingAsset?.id ?? ""}`}
										mode={editor.mode}
										asset={editingAsset}
										pending={mutation.isPending}
										save={mutation.mutate}
										close={() => setEditor(undefined)}
									/>
								</DialogContent>
							)}
						</Dialog>
					</>
				)}
			</div>
		</PsmsModulePage>
	)
}

export function PropertyEquipmentWorkspace() {
	return (
		<Suspense
			fallback={
				<PsmsModulePage title={title} description={description}>
					<ModuleLoadingSkeleton />
				</PsmsModulePage>
			}
		>
			<PropertyWorkspaceBody />
		</Suspense>
	)
}
