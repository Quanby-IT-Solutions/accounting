"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Download01Icon, RefreshIcon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { Skeleton } from "@/core/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { TableSkeletonRows } from "@/app/(site)/(workspace)/accounting/components/table-skeleton-rows"

import {
	downloadInventoryCsv,
	downloadInventoryWorkbook,
	filterInventoryItems,
	INVENTORY_RECONCILIATION_LABELS,
	type InventoryListingItem,
	type InventoryListingReport,
	type InventoryReconciliationRow,
} from "../lib/inventory-listing"

function manilaToday() {
	return new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).format(new Date())
}

function formatDate(value: string | null) {
	if (!value) return "Not counted"
	return new Intl.DateTimeFormat("en-PH", {
		day: "2-digit",
		month: "short",
		year: "numeric",
		timeZone: "Asia/Manila",
	}).format(new Date(`${value.slice(0, 10)}T00:00:00+08:00`))
}

const quantityFormat = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 4 })

function money(value: number | null, currency = "PHP") {
	if (value === null) return "Unavailable"
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency,
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(value)
}

function ReconciliationBadge({ status }: { status: InventoryReconciliationRow["status"] }) {
	return (
		<Badge
			variant="outline"
			className={
				status === "reconciled"
					? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
					: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
			}
		>
			{INVENTORY_RECONCILIATION_LABELS[status]}
		</Badge>
	)
}

function InventoryCountDialog({
	item,
	asOf,
	onClose,
	onSaved,
}: {
	item: InventoryListingItem
	asOf: string
	onClose: () => void
	onSaved: (countedOn: string) => void
}) {
	const [countedOn, setCountedOn] = useState(asOf)
	const unitChanged = item.unit !== item.catalogUnit
	const [quantity, setQuantity] = useState(
		item.quantity === null || unitChanged ? "" : String(item.quantity)
	)
	const [unitCost, setUnitCost] = useState(
		String(unitChanged ? item.catalogUnitCost : (item.unitCost ?? item.catalogUnitCost))
	)
	const [location, setLocation] = useState(item.location)
	const [notes, setNotes] = useState(item.countedOn === asOf ? item.notes : "")
	const [saving, setSaving] = useState(false)
	const [error, setError] = useState<string | null>(null)

	async function saveCount(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault()
		if (saving) return
		setError(null)
		setSaving(true)
		try {
			const response = await fetch("/api/v1/products-services/inventory-counts", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					productServiceId: Number(item.id),
					expectedUnit: item.catalogUnit,
					expectedInventoryAccountId: item.currentInventoryAccountId,
					countedOn,
					quantity,
					unitCost,
					location,
					notes,
				}),
			})
			const result = (await response.json()) as { message?: string }
			if (!response.ok)
				throw new Error(getApiErrorMessage(result, "Unable to save inventory count."))
			toast.success(`Inventory count saved for ${item.name}.`)
			onSaved(countedOn)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to save inventory count.")
		} finally {
			setSaving(false)
		}
	}

	return (
		<Dialog open onOpenChange={open => !open && !saving && onClose()}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl" showCloseButton={!saving}>
				<form onSubmit={saveCount} className="space-y-5">
					<DialogHeader>
						<DialogTitle>Record inventory count</DialogTitle>
						<DialogDescription>
							{item.sku} · {item.name}. Enter the total quantity on hand and its unit cost for the
							count date.
						</DialogDescription>
					</DialogHeader>
					<p className="text-muted-foreground text-sm">
						One total per product and date. Saving an existing date updates that count; ledger
						adjustments are separate.
					</p>
					<dl className="grid gap-3 border-b pb-4 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground text-xs">Current count unit</dt>
							<dd className="mt-1 font-medium">{item.catalogUnit || "Not specified"}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Inventory account for this count</dt>
							<dd className="mt-1 font-medium">
								{item.currentInventoryAccountId === null
									? "Unmapped"
									: [item.currentInventoryAccountCode, item.currentInventoryAccountName]
											.filter(Boolean)
											.join(" - ")}
							</dd>
						</div>
					</dl>
					{unitChanged && (
						<p className="text-sm text-amber-800 dark:text-amber-300">
							The catalog unit changed from {item.unit || "unspecified"} to{" "}
							{item.catalogUnit || "unspecified"}. Enter a fresh quantity and verify the cost for
							the current unit.
						</p>
					)}
					<div className="grid gap-4 sm:grid-cols-2">
						<div className="space-y-2">
							<Label htmlFor="inventory-count-date">Count date</Label>
							<Input
								id="inventory-count-date"
								type="date"
								value={countedOn}
								min="1900-01-01"
								max={manilaToday()}
								onChange={event => setCountedOn(event.target.value)}
								required
								disabled={saving}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="inventory-count-quantity">
								Quantity on hand{item.catalogUnit ? ` (${item.catalogUnit})` : ""}
							</Label>
							<Input
								id="inventory-count-quantity"
								type="number"
								inputMode="decimal"
								min="0"
								step="0.0001"
								placeholder="Enter counted quantity"
								value={quantity}
								onChange={event => setQuantity(event.target.value)}
								required
								disabled={saving}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="inventory-count-cost">Unit cost (PHP)</Label>
							<Input
								id="inventory-count-cost"
								type="number"
								inputMode="decimal"
								min="0"
								step="0.01"
								value={unitCost}
								onChange={event => setUnitCost(event.target.value)}
								required
								disabled={saving}
							/>
							<p className="text-muted-foreground text-xs">
								{item.unitCost === null || unitChanged
									? "Starts from the catalog cost."
									: "Starts from the last count cost."}{" "}
								The saved count retains this cost.
							</p>
						</div>
						<div className="space-y-2">
							<Label htmlFor="inventory-count-location">Location (optional)</Label>
							<Input
								id="inventory-count-location"
								value={location}
								maxLength={200}
								placeholder="e.g. Main warehouse"
								onChange={event => setLocation(event.target.value)}
								disabled={saving}
							/>
						</div>
					</div>
					<div className="space-y-2">
						<Label htmlFor="inventory-count-notes">Count notes (optional)</Label>
						<Textarea
							id="inventory-count-notes"
							value={notes}
							maxLength={2000}
							placeholder="Count reference, supporting documents, or adjustments to review"
							onChange={event => setNotes(event.target.value)}
							disabled={saving}
						/>
					</div>
					{quantity !== "" && unitCost !== "" && (
						<div className="flex items-center justify-between rounded-lg border px-4 py-3 text-sm">
							<span className="text-muted-foreground">Count value</span>
							<strong className="tabular-nums">{money(Number(quantity) * Number(unitCost))}</strong>
						</div>
					)}
					{error && (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={onClose} disabled={saving}>
							Cancel
						</Button>
						<Button type="submit" disabled={saving}>
							{saving ? "Saving count…" : "Save inventory count"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	)
}

export function InventoryListing() {
	const [asOf, setAsOf] = useState(manilaToday)
	const [dateInput, setDateInput] = useState(asOf)
	const [revision, setRevision] = useState(0)
	const [report, setReport] = useState<InventoryListingReport | null>(null)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)
	const [exporting, setExporting] = useState(false)
	const [countItem, setCountItem] = useState<InventoryListingItem | null>(null)
	useRealtimeRefresh(() => setRevision(value => value + 1), { enabled: !countItem })

	useEffect(() => {
		const controller = new AbortController()
		setLoading(true)
		setError(null)
		setReport(null)
		fetch(`/api/v1/products-services/inventory-listing?asOf=${encodeURIComponent(asOf)}`, {
			cache: "no-store",
			signal: controller.signal,
		})
			.then(async response => {
				const result = (await response.json()) as InventoryListingReport & { message?: string }
				if (!response.ok)
					throw new Error(getApiErrorMessage(result, "Unable to load inventory listing."))
				if (!controller.signal.aborted) setReport(result)
			})
			.catch(cause => {
				if (!controller.signal.aborted) {
					setError(cause instanceof Error ? cause.message : "Unable to load inventory listing.")
				}
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false)
			})
		return () => controller.abort()
	}, [asOf, revision])

	const items = useMemo(() => filterInventoryItems(report?.items ?? [], search), [report, search])
	const totalPages = Math.max(1, Math.ceil(items.length / pageSize))
	const currentPage = Math.min(page, totalPages)
	const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize)
	const hasReviewIssues = report
		? report.summary.productCount === 0 ||
			report.summary.variance === null ||
			report.summary.incompleteValuationCount > 0 ||
			report.summary.unmappedProductCount > 0 ||
			report.summary.staleCount > 0 ||
			report.reconciliation.some(row => row.status !== "reconciled")
		: false

	async function exportWorkbook() {
		if (!report || exporting) return
		setExporting(true)
		try {
			await downloadInventoryWorkbook(report)
			toast.success("Inventory listing and reconciliation downloaded.")
		} catch (error) {
			toast.error(
				getApiErrorMessage(error, "Unable to download the inventory workbook. Please try again.")
			)
		} finally {
			setExporting(false)
		}
	}

	return (
		<section aria-label="Inventory Listing" className="min-w-0 space-y-5">
			<div className="flex flex-wrap items-end justify-between gap-3">
				<form
					className="flex flex-wrap items-end gap-2"
					onSubmit={event => {
						event.preventDefault()
						setAsOf(dateInput)
						setPage(1)
					}}
				>
					<div className="space-y-1.5">
						<Label htmlFor="inventory-report-date" className="text-xs">
							Inventory as of
						</Label>
						<Input
							id="inventory-report-date"
							type="date"
							value={dateInput}
							min="1900-01-01"
							max={manilaToday()}
							required
							onChange={event => setDateInput(event.target.value)}
							className="h-9 w-44"
						/>
					</div>
					<Button
						type="submit"
						variant="outline"
						size="sm"
						disabled={loading || !dateInput || dateInput === asOf}
					>
						Apply date
					</Button>
				</form>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setRevision(value => value + 1)}
						disabled={loading}
						aria-label="Refresh inventory listing"
					>
						<HugeiconsIcon icon={RefreshIcon} className="size-4" />
						Refresh
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={!report || exporting || loading}
						onClick={() => report && downloadInventoryCsv(report)}
					>
						Download CSV
					</Button>
					<Button
						type="button"
						size="sm"
						disabled={!report || exporting || loading}
						onClick={exportWorkbook}
					>
						<HugeiconsIcon icon={Download01Icon} className="size-4" />
						{exporting ? "Preparing…" : "Download Excel"}
					</Button>
				</div>
			</div>
			{loading ? (
				<div
					role="status"
					aria-label="Loading inventory counts and accounting balances"
					className="min-w-0 space-y-5"
				>
					<div className="grid grid-cols-2 gap-4 border-y py-4 xl:grid-cols-4">
						{Array.from({ length: 4 }, (_, index) => (
							<div key={index} className="space-y-3">
								<Skeleton className="h-3 w-28 max-w-full" />
								<Skeleton className="h-7 w-36 max-w-full" />
							</div>
						))}
					</div>
					<div className="flex gap-2">
						<Skeleton className="h-9 w-36" />
						<Skeleton className="h-9 w-44" />
					</div>
					<div className="flex items-center justify-between gap-3">
						<Skeleton className="h-8 w-full max-w-sm" />
						<Skeleton className="h-3 w-28 shrink-0" />
					</div>
					<RecordTableViewport className="rounded-lg border">
						<table className="w-full min-w-[1000px] text-sm" aria-hidden="true">
							<thead className="bg-muted/60 text-muted-foreground">
								<tr>
									{[
										"Product / SKU",
										"Unit / location",
										"Count date",
										"Quantity on hand",
										"Unit cost",
										"Inventory value",
										"Inventory account",
										"Review / action",
									].map((label, index) => (
										<th
											key={label}
											className={`px-4 py-3 text-xs font-semibold ${index >= 3 && index <= 5 ? "text-right" : "text-left"}`}
										>
											{label}
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								<TableSkeletonRows columnCount={8} />
							</tbody>
						</table>
					</RecordTableViewport>
					<div className="flex justify-between gap-3">
						<Skeleton className="h-3 w-28" />
						<Skeleton className="h-8 w-32" />
					</div>
				</div>
			) : error ? (
				<div role="alert" className="space-y-3 p-5">
					<p className="text-destructive text-sm">{error}</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setRevision(value => value + 1)}
					>
						Retry inventory listing
					</Button>
				</div>
			) : report ? (
				<div className="min-w-0 space-y-5">
					<section
						aria-label="Inventory summary"
						className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 xl:grid-cols-4"
					>
						{[
							{
								label: "Products counted",
								value: `${report.summary.countedProductCount} / ${report.summary.productCount}`,
								detail: `${report.summary.incompleteValuationCount} with incomplete valuation`,
							},
							{
								label: "Inventory listing value",
								value: money(report.summary.inventoryValue, report.currency),
								detail:
									report.summary.inventoryValue === null
										? `Known count value: ${money(report.summary.knownInventoryValue, report.currency)}`
										: report.valuationMethod,
							},
							{
								label: "Accounting balance",
								value: money(report.summary.ledgerBalance, report.currency),
								detail: "Opening balance + posted debits − posted credits",
							},
							{
								label: "Reconciliation difference",
								value: money(report.summary.variance, report.currency),
								detail: "Inventory listing less accounting balance",
							},
						].map(metric => (
							<DirectorySummaryCard
								key={metric.label}
								label={metric.label}
								value={metric.value}
								description={metric.detail}
								valueClassName="text-xl 2xl:text-2xl"
							/>
						))}
					</section>
					{hasReviewIssues && (
						<div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
							<p className="font-medium">
								{report.summary.productCount === 0 ? "No inventory products" : "Review required"}
							</p>
							<p className="mt-1 leading-relaxed">
								{report.summary.productCount === 0
									? "No inventory products are available for this date. "
									: ""}
								{report.summary.incompleteValuationCount > 0
									? `${report.summary.incompleteValuationCount} product(s) need complete count data. `
									: ""}
								{report.summary.staleCount > 0
									? `${report.summary.staleCount} count(s) predate this report. `
									: ""}
								{report.summary.unmappedProductCount > 0
									? `${report.summary.unmappedProductCount} product(s) need an inventory account. `
									: ""}
								Review the account reconciliation and report notes before relying on the total.
							</p>
						</div>
					)}
					<Tabs defaultValue="listing" className="gap-4">
						<TabsList className="grid h-auto w-full grid-cols-2 sm:w-fit">
							<TabsTrigger value="listing" className="min-h-9 px-3 whitespace-normal">
								Inventory detail{" "}
								<span className="text-muted-foreground ml-1">{report.items.length}</span>
							</TabsTrigger>
							<TabsTrigger value="reconciliation" className="min-h-9 px-3 whitespace-normal">
								Account reconciliation
							</TabsTrigger>
						</TabsList>
						<TabsContent value="listing" className="space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-3">
								<div className="relative w-full sm:max-w-sm">
									<HugeiconsIcon
										icon={Search01Icon}
										className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4"
									/>
									<Input
										aria-label="Search inventory listing"
										placeholder="Search SKU, product, barcode, or account"
										value={search}
										onChange={event => {
											setSearch(event.target.value)
											setPage(1)
										}}
										className="pl-9"
									/>
								</div>
								<p className="text-muted-foreground text-xs">
									As of {formatDate(report.asOf)} · {report.currency}
								</p>
							</div>
							<RecordTableViewport className="rounded-lg border">
								<table
									aria-label="Inventory listing detail"
									className="w-full min-w-[1000px] text-sm"
								>
									<thead className="bg-muted/60 text-muted-foreground">
										<tr>
											{[
												"Product / SKU",
												"Unit / location",
												"Count date",
												"Quantity on hand",
												"Unit cost",
												"Inventory value",
												"Inventory account",
												"Review / action",
											].map((label, index) => (
												<th
													key={label}
													scope="col"
													className={`px-4 py-3 text-xs font-semibold ${index >= 3 && index <= 5 ? "text-right" : "text-left"}`}
												>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody className="divide-y">
										{pageItems.map(item => (
											<tr key={item.id} className="hover:bg-muted/25 align-top">
												<td className="max-w-64 px-4 py-3">
													<div className="font-medium">{item.name}</div>
													<div className="text-muted-foreground mt-0.5 font-mono text-xs">
														{item.sku || "No SKU"}
													</div>
													{item.status !== "Active" && (
														<span className="text-muted-foreground mt-1 block text-xs">
															{item.status}
															{item.itemType !== "product" ? ` · ${item.itemType}` : ""}
														</span>
													)}
												</td>
												<td className="max-w-40 px-4 py-3">
													<div>{item.unit || "—"}</div>
													<div className="text-muted-foreground mt-1 text-xs">
														{item.location || "No location recorded"}
													</div>
												</td>
												<td className="px-4 py-3 whitespace-nowrap">
													{formatDate(item.countedOn)}
												</td>
												<td className="px-4 py-3 text-right tabular-nums">
													{item.quantity === null ? (
														<span className="text-muted-foreground">Unavailable</span>
													) : (
														quantityFormat.format(item.quantity)
													)}
												</td>
												<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
													{money(item.unitCost, report.currency)}
												</td>
												<td className="px-4 py-3 text-right font-medium whitespace-nowrap tabular-nums">
													{money(item.inventoryValue, report.currency)}
												</td>
												<td className="max-w-56 px-4 py-3">
													<div className="font-mono text-xs">
														{item.inventoryAccountCode || "Unmapped"}
													</div>
													<div className="text-muted-foreground mt-1 text-xs">
														{item.inventoryAccountName}
													</div>
												</td>
												<td className="max-w-64 px-4 py-3">
													<RowActionsMenu label={`Actions for ${item.name}`}>
														<Button
															type="button"
															size="sm"
															variant="outline"
															onClick={() => setCountItem(item)}
															disabled={item.itemType !== "product"}
															aria-label={`${item.countedOn === report.asOf ? "Update" : "Record"} count for ${item.name}`}
														>
															{item.countedOn === report.asOf ? "Update count" : "Record count"}
														</Button>
													</RowActionsMenu>
													{item.itemType !== "product" && (
														<p className="text-muted-foreground mt-2 text-xs">
															Historical count retained. Only Products can record counts.
														</p>
													)}
													{item.issues.length > 0 && (
														<ul className="mt-2 space-y-1 text-xs text-amber-800 dark:text-amber-300">
															{item.issues.map((issue, index) => (
																<li key={`${index}-${issue}`}>{issue}</li>
															))}
														</ul>
													)}
													{item.notes && (
														<details className="text-muted-foreground mt-2 text-xs">
															<summary className="cursor-pointer">Count notes</summary>
															<p className="mt-1 leading-relaxed">{item.notes}</p>
														</details>
													)}
												</td>
											</tr>
										))}
										{pageItems.length === 0 && (
											<tr>
												<td colSpan={8} className="text-muted-foreground px-6 py-12 text-center">
													{report.items.length === 0 ? (
														<>
															No inventory products yet.{" "}
															<Link
																href="/accounting/products-services"
																className="text-primary underline underline-offset-4"
															>
																Add a product
															</Link>{" "}
															to start recording stock counts.
														</>
													) : (
														"No inventory products match your search."
													)}
												</td>
											</tr>
										)}
									</tbody>
									{report.items.length > 0 && (
										<tfoot className="bg-muted/40 border-t">
											<tr>
												<th
													scope="row"
													colSpan={5}
													className="px-4 py-3 text-left text-xs font-semibold"
												>
													Total inventory value · all {report.summary.productCount} products
												</th>
												<td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
													{money(report.summary.inventoryValue, report.currency)}
												</td>
												<td colSpan={2} className="text-muted-foreground px-4 py-3 text-xs">
													{report.summary.inventoryValue === null
														? "Complete valuation required"
														: "Includes every product in this report"}
												</td>
											</tr>
										</tfoot>
									)}
								</table>
							</RecordTableViewport>
							<ModulePagination
								page={currentPage}
								totalPages={totalPages}
								totalItems={items.length}
								pageSize={pageSize}
								onPageChange={setPage}
								onPageSizeChange={size => {
									setPageSize(size)
									setPage(1)
								}}
							/>
						</TabsContent>
						<TabsContent value="reconciliation" className="space-y-3">
							<p className="text-muted-foreground text-xs">
								Balances include posted accounting entries through {formatDate(report.asOf)}. A
								positive difference means the inventory listing exceeds the accounting balance.
							</p>
							<RecordTableViewport className="rounded-lg border">
								<table
									aria-label="Inventory account reconciliation"
									className="w-full min-w-[1150px] text-sm"
								>
									<thead className="bg-muted/60 text-muted-foreground">
										<tr>
											{[
												"Inventory account",
												"Listing value",
												"Opening balance",
												"Posted debits",
												"Posted credits",
												"Accounting balance",
												"Difference",
												"Status / review",
											].map((label, index) => (
												<th
													key={label}
													scope="col"
													className={`px-4 py-3 text-xs font-semibold ${index > 0 && index < 7 ? "text-right" : "text-left"}`}
												>
													{label}
												</th>
											))}
										</tr>
									</thead>
									<tbody className="divide-y">
										{report.reconciliation.map((row, index) => (
											<tr key={row.accountId ?? `unmapped-${index}`} className="align-top">
												<td className="max-w-60 px-4 py-3">
													<div className="font-mono text-xs">{row.accountCode || "Unmapped"}</div>
													<div className="mt-1 font-medium">{row.accountName}</div>
												</td>
												{[
													row.inventoryValue,
													row.openingBalance,
													row.periodDebits,
													row.periodCredits,
													row.ledgerBalance,
													row.variance,
												].map((value, column) => (
													<td
														key={column}
														className={`px-4 py-3 text-right whitespace-nowrap tabular-nums ${column === 5 ? "font-semibold" : ""}`}
													>
														{money(value, report.currency)}
														{column === 0 &&
															value === null &&
															row.knownInventoryValue !== undefined && (
																<p className="text-muted-foreground mt-1 text-xs">
																	Known: {money(row.knownInventoryValue, report.currency)}
																</p>
															)}
													</td>
												))}
												<td className="max-w-72 px-4 py-3">
													<ReconciliationBadge status={row.status} />
													{row.issues.map((issue, issueIndex) => (
														<p
															key={`${issueIndex}-${issue}`}
															className="text-muted-foreground mt-2 text-xs leading-relaxed"
														>
															{issue}
														</p>
													))}
												</td>
											</tr>
										))}
										{report.reconciliation.length === 0 && (
											<tr>
												<td colSpan={8} className="text-muted-foreground p-8 text-center">
													No inventory accounts or product counts are available to reconcile.
												</td>
											</tr>
										)}
									</tbody>
									<tfoot className="bg-muted/40 border-t font-semibold">
										<tr>
											<th scope="row" className="px-4 py-3 text-left text-xs">
												Total
											</th>
											<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
												{money(report.summary.inventoryValue, report.currency)}
											</td>
											<td colSpan={3} />
											<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
												{money(report.summary.ledgerBalance, report.currency)}
											</td>
											<td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
												{money(report.summary.variance, report.currency)}
											</td>
											<td />
										</tr>
									</tfoot>
								</table>
							</RecordTableViewport>
						</TabsContent>
					</Tabs>
					<details className="border-t pt-3">
						<summary className="cursor-pointer text-sm font-medium">
							Valuation basis and report notes
						</summary>
						<div className="text-muted-foreground mt-3 space-y-2 text-xs leading-relaxed">
							<p>
								<strong className="text-foreground">Valuation:</strong> {report.valuationMethod}
							</p>
							<p>
								<strong className="text-foreground">Quantities:</strong> {report.quantityBasis}
							</p>
							{report.notes.map((note, index) => (
								<p key={`${index}-${note}`}>{note}</p>
							))}
							<p>
								Unavailable values indicate incomplete information and are left blank in downloads.
							</p>
							<p>
								Prepared for {report.company.name}
								{report.company.tin ? ` · TIN ${report.company.tin}` : ""}. Generated{" "}
								{new Intl.DateTimeFormat("en-PH", {
									dateStyle: "medium",
									timeStyle: "short",
									timeZone: "Asia/Manila",
								}).format(new Date(report.generatedAt))}{" "}
								(Asia/Manila).
							</p>
						</div>
					</details>
				</div>
			) : null}
			{countItem && (
				<InventoryCountDialog
					key={countItem.id}
					item={countItem}
					asOf={asOf}
					onClose={() => setCountItem(null)}
					onSaved={savedDate => {
						setCountItem(null)
						setAsOf(savedDate)
						setDateInput(savedDate)
						setRevision(value => value + 1)
					}}
				/>
			)}
		</section>
	)
}
