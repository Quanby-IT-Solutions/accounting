"use client"

import { useMemo, useState } from "react"
import {
	Activity01Icon,
	File01Icon,
	ShoppingBasket01Icon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	normalizeUnits,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"

type ScanMode = "Receive" | "Issue" | "Transfer" | "Count"

type ScanEvent = {
	id: string
	mode: ScanMode
	barcode: string
	batchNo: string
	itemCode: string
	quantity: number
	referenceDoc: string
	user: string
	session: string
	edAt: string
}

type BatchBarcodeGroup = {
	id: string
	batchNo: string
	itemCode: string
	itemDescription: string
	warehouse: string
	onHand: number
	issued: number
	inTransit: number
	totalUnits: number
}

function formatDateTime(value: string) {
	if (!value) return "—"
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	})
}

function generateScanId(index: number) {
	return `SCAN-${String(index + 1).padStart(4, "0")}`
}

export default function Page() {
	const { value: units } = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})
	const { value: events, setValue: setEvents } = useGamCollectionState<ScanEvent[]>({
		moduleKey: "inventory-barcode-operations",
		collectionKey: "events",
		initialValue: [],
	})

	const [isPrintOpen, setIsPrintOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [modeFilter, setModeFilter] = useState<ScanMode | "All">("All")
	const [selectedBatchNo, setSelectedBatchNo] = useState("")
	const [error, setError] = useState<string | null>(null)
	const [printForm, setPrintForm] = useState({ batchNo: "", copies: "10" })
	const [scanForm, setScanForm] = useState({
		mode: "Receive" as ScanMode,
		barcode: "",
		quantity: "1",
		referenceDoc: "",
		user: "supply.staff",
		session: "SESSION-01",
	})
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const normalizedUnits = useMemo(() => normalizeUnits(units), [units])

	const groupedBatches = useMemo<BatchBarcodeGroup[]>(() => {
		const map = new Map<string, BatchBarcodeGroup>()
		for (const unit of normalizedUnits) {
			const key = `${unit.itemCode}::${unit.batchNo}`
			const existing = map.get(key)
			if (!existing) {
				map.set(key, {
					id: key,
					batchNo: unit.batchNo,
					itemCode: unit.itemCode,
					itemDescription: unit.itemDescription,
					warehouse: unit.warehouse,
					onHand: unit.status === "available" ? 1 : 0,
					issued: unit.status === "issued" ? 1 : 0,
					inTransit: unit.status === "in_transit_return" ? 1 : 0,
					totalUnits: 1,
				})
				continue
			}
			existing.totalUnits += 1
			if (unit.status === "available") existing.onHand += 1
			if (unit.status === "issued") existing.issued += 1
			if (unit.status === "in_transit_return") existing.inTransit += 1
		}
		return [...map.values()].sort((a, b) => a.batchNo.localeCompare(b.batchNo))
	}, [normalizedUnits])

	const filteredGroups = useMemo(() => {
		return groupedBatches.filter(group => {
			const text = `${group.batchNo} ${group.itemCode} ${group.itemDescription}`.toLowerCase()
			return search.trim().length === 0 || text.includes(search.toLowerCase())
		})
	}, [groupedBatches, search])

	const defaultBatchNo = filteredGroups[0]?.batchNo ?? ""
	const activeBatchNo = selectedBatchNo || defaultBatchNo
	const selectedGroup = filteredGroups.find(group => group.batchNo === activeBatchNo) ?? null
	const selectedUnits = useMemo(() => {
		if (!activeBatchNo) return []
		return normalizedUnits.filter(unit => unit.batchNo === activeBatchNo)
	}, [normalizedUnits, activeBatchNo])

	const filteredEvents = useMemo(() => {
		return events.filter(event => {
			const modeMatch = modeFilter === "All" || event.mode === modeFilter
			const text =
				`${event.id} ${event.barcode} ${event.batchNo} ${event.itemCode} ${event.referenceDoc}`.toLowerCase()
			const searchMatch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return modeMatch && searchMatch
		})
	}, [events, modeFilter, search])

	const selectedBatchEvents = useMemo(() => {
		if (!activeBatchNo) return []
		const barcodes = new Set(selectedUnits.map(unit => unit.barcode))
		return filteredEvents.filter(
			event => event.batchNo === activeBatchNo || barcodes.has(event.barcode)
		)
	}, [activeBatchNo, selectedUnits, filteredEvents])

	const metrics = useMemo(() => {
		return {
			labels: normalizedUnits.length,
			scans: events.length,
			receive: events.filter(event => event.mode === "Receive").length,
			issue: events.filter(event => event.mode === "Issue").length,
		}
	}, [normalizedUnits.length, events])

	const totalPages = Math.max(1, Math.ceil(filteredGroups.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedGroups = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredGroups.slice(start, start + pageSize)
	}, [filteredGroups, safePage, pageSize])

	function logScanEvent() {
		setError(null)
		if (!scanForm.barcode.startsWith("BC-")) {
			setError("Invalid barcode format. Expected prefix BC-.")
			return
		}
		if (!scanForm.referenceDoc.trim()) {
			setError("Reference document is required.")
			return
		}
		const quantity = Number(scanForm.quantity)
		if (!Number.isFinite(quantity) || quantity <= 0) {
			setError("Quantity must be greater than zero.")
			return
		}

		const barcode = scanForm.barcode.trim()
		const matchedUnit = normalizedUnits.find(unit => unit.barcode === barcode)
		if (!matchedUnit) {
			setError("Barcode not found in serialized inventory units.")
			return
		}
		const duplicateKey = `${scanForm.mode}|${barcode}|${scanForm.referenceDoc.trim()}`
		const duplicate = events.some(
			event => `${event.mode}|${event.barcode}|${event.referenceDoc}` === duplicateKey
		)
		if (duplicate) {
			setError("Duplicate scan event for same mode/barcode/reference.")
			return
		}

		setEvents(prev => [
			{
				id: generateScanId(prev.length),
				mode: scanForm.mode,
				barcode,
				batchNo: matchedUnit.batchNo,
				itemCode: matchedUnit.itemCode,
				quantity,
				referenceDoc: scanForm.referenceDoc.trim(),
				user: scanForm.user.trim() || "unknown.user",
				session: scanForm.session.trim() || "SESSION-UNKNOWN",
				edAt: new Date().toISOString(),
			},
			...prev,
		])
		setScanForm(prev => ({ ...prev, barcode: "", quantity: "1", referenceDoc: "" }))
	}

	function openPrintModal() {
		setPrintForm({
			batchNo: selectedGroup?.batchNo ?? defaultBatchNo,
			copies: "10",
		})
		setError(null)
		setIsPrintOpen(true)
	}

	const previewBatchUnits = useMemo(() => {
		const batchNo = printForm.batchNo || defaultBatchNo
		const copies = Math.max(1, Math.floor(Number(printForm.copies) || 1))
		return normalizedUnits.filter(unit => unit.batchNo === batchNo).slice(0, copies)
	}, [normalizedUnits, printForm.batchNo, printForm.copies, defaultBatchNo])

	return (
		<PsmsModulePage
			title="Barcode Operations"
			description="Centralized barcode view from serialized inventory units, grouped by batch and item."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Print Barcode Labels"
					onCreate={openPrintModal}
					storyTitle="Barcode Operations"
					story="Supply staff can trace all unit barcodes by batch and item, then log scan events for receive/issue/transfer/count transactions."
					regulatoryBasis="Unit-level traceability for inventory handling and auditability."
					acceptanceChecks={[
						"Barcode list comes from serialized inventory units.",
						"Batch grouping shows on-hand vs issued units.",
						"Scan events validate barcodes against known unit records.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
					<div className="bg-background rounded-lg border p-4">
						<div className="grid gap-2 md:grid-cols-4">
							<input
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search batch, item, barcode"
								className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							/>
							<select
								value={modeFilter}
								onChange={event => setModeFilter(event.target.value as ScanMode | "All")}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="All">All modes</option>
								<option value="Receive">Receive</option>
								<option value="Issue">Issue</option>
								<option value="Transfer">Transfer</option>
								<option value="Count">Count</option>
							</select>
						</div>

						<div className="mt-4 min-w-0">
							<RecordTableViewport>
								<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
									<thead className="dark:bg-muted/35 bg-gray-50">
										<tr>
											<th className="px-3 py-2 text-left">Batch</th>
											<th className="px-3 py-2 text-left">Item</th>
											<th className="px-3 py-2 text-right">On Hand</th>
											<th className="px-3 py-2 text-right">Issued</th>
											<th className="px-3 py-2 text-right">In Transit</th>
											<th className="px-3 py-2 text-right">Total Units</th>
										</tr>
									</thead>
									<tbody>
										{paginatedGroups.map(group => {
											const isActive = group.batchNo === activeBatchNo
											return (
												<tr
													key={group.id}
													onClick={() => setSelectedBatchNo(group.batchNo)}
													className={`cursor-pointer border-b ${isActive ? "bg-blue-50 dark:bg-blue-950/40" : "hover:bg-muted"}`}
												>
													<td className="px-3 py-2 font-mono text-xs font-medium">
														{group.batchNo}
													</td>
													<td className="px-3 py-2">
														<p className="font-medium">{group.itemDescription}</p>
														<p className="text-muted-foreground text-xs">{group.itemCode}</p>
													</td>
													<td className="px-3 py-2 text-right font-medium text-emerald-700 dark:text-emerald-300">
														{group.onHand}
													</td>
													<td className="px-3 py-2 text-right font-medium text-blue-700 dark:text-blue-300">
														{group.issued}
													</td>
													<td className="px-3 py-2 text-right font-medium text-amber-700 dark:text-amber-300">
														{group.inTransit}
													</td>
													<td className="px-3 py-2 text-right">{group.totalUnits}</td>
												</tr>
											)
										})}
										{paginatedGroups.length === 0 && (
											<tr>
												<td
													colSpan={6}
													className="text-muted-foreground px-3 py-8 text-center text-sm"
												>
													No batch groups found.
												</td>
											</tr>
										)}
									</tbody>
								</table>
							</RecordTableViewport>
							<ModulePagination
								page={safePage}
								totalPages={totalPages}
								onPageChange={setPage}
								pageSize={pageSize}
								onPageSizeChange={size => {
									setPageSize(size)
									setPage(1)
								}}
							/>
						</div>
					</div>

					<div className="bg-background rounded-lg border p-4">
						<h2 className="mb-1 text-sm font-semibold">Batch Barcode View</h2>
						{selectedGroup ? (
							<>
								<p className="text-muted-foreground text-xs">
									{selectedGroup.batchNo} • {selectedGroup.itemDescription}
								</p>
								<div className="mt-3 max-h-56 space-y-2 overflow-y-auto rounded-md border p-2 text-xs">
									{selectedUnits.length === 0 ? (
										<p className="text-muted-foreground">No units found in this batch.</p>
									) : (
										selectedUnits.map(unit => (
											<div key={unit.unitId} className="rounded border p-2">
												<div className="flex items-center justify-between gap-2">
													<p className="font-mono text-[11px]">{unit.unitId}</p>
													<Badge
														className={
															unit.status === "available"
																? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
																: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
														}
													>
														{unit.status}
													</Badge>
												</div>
												<CentralizedBarcode
													value={unit.barcode}
													height={24}
													width={1}
													fontSize={10}
												/>
												<p className="text-muted-foreground">{unit.barcode}</p>
											</div>
										))
									)}
								</div>

								<h3 className="mt-4 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
									Scan Events ({selectedBatchEvents.length})
								</h3>
								<div className="max-h-44 space-y-2 overflow-y-auto rounded-md border p-2 text-xs">
									{selectedBatchEvents.length === 0 ? (
										<p className="text-muted-foreground">No scan events for this batch.</p>
									) : (
										selectedBatchEvents.map(event => (
											<div key={event.id} className="rounded border p-2">
												<p className="font-medium">
													{event.id} • {event.mode}
												</p>
												<p className="text-muted-foreground">
													Qty: {event.quantity} • Ref: {event.referenceDoc}
												</p>
												<p className="text-muted-foreground">{formatDateTime(event.edAt)}</p>
											</div>
										))
									)}
								</div>
							</>
						) : (
							<p className="text-muted-foreground text-sm">
								Select a batch from the table to view barcodes.
							</p>
						)}
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-4">
					<ModuleMetricCard
						label="Serialized Labels"
						value={metrics.labels}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Total Scan Events"
						value={metrics.scans}
						icon={<HugeiconsIcon icon={Activity01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Receive Events"
						value={metrics.receive}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Issue Events"
						value={metrics.issue}
						icon={<HugeiconsIcon icon={ShoppingBasket01Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Log Scan Event</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select
							value={scanForm.mode}
							onChange={event =>
								setScanForm(prev => ({ ...prev, mode: event.target.value as ScanMode }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="Receive">Receive</option>
							<option value="Issue">Issue</option>
							<option value="Transfer">Transfer</option>
							<option value="Count">Count</option>
						</select>
						<input
							value={scanForm.barcode}
							onChange={event => setScanForm(prev => ({ ...prev, barcode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Barcode value"
						/>
						<input
							type="number"
							min={1}
							value={scanForm.quantity}
							onChange={event => setScanForm(prev => ({ ...prev, quantity: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Quantity"
						/>
						<input
							value={scanForm.referenceDoc}
							onChange={event =>
								setScanForm(prev => ({ ...prev, referenceDoc: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Reference doc"
						/>
						<input
							value={scanForm.user}
							onChange={event => setScanForm(prev => ({ ...prev, user: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="User"
						/>
						<input
							value={scanForm.session}
							onChange={event => setScanForm(prev => ({ ...prev, session: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Session"
						/>
						<button onClick={logScanEvent} className="rounded-md border px-3 py-2 text-sm">
							Log Scan
						</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
				</div>
			</div>

			<Dialog open={isPrintOpen} onOpenChange={setIsPrintOpen}>
				<DialogContent className="sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>Print Barcode Labels</DialogTitle>
						<DialogDescription>
							Select batch and number of unit labels to preview for printing.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-3">
						<div className="grid gap-2 md:grid-cols-3">
							<select
								value={printForm.batchNo || defaultBatchNo}
								onChange={event => setPrintForm(prev => ({ ...prev, batchNo: event.target.value }))}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="">Select batch</option>
								{groupedBatches.map(group => (
									<option key={group.id} value={group.batchNo}>
										{group.batchNo} • {group.itemCode}
									</option>
								))}
							</select>
							<input
								type="number"
								min={1}
								max={200}
								value={printForm.copies}
								onChange={event => setPrintForm(prev => ({ ...prev, copies: event.target.value }))}
								className="rounded-md border px-3 py-2 text-sm"
								placeholder="Copies"
							/>
						</div>
						<div className="max-h-[50vh] space-y-3 overflow-y-auto rounded-md border p-3">
							{previewBatchUnits.length === 0 ? (
								<p className="text-muted-foreground text-sm">No serialized units to preview.</p>
							) : (
								previewBatchUnits.map(unit => (
									<div
										key={unit.unitId}
										className="bg-background rounded-md border p-3 text-center"
									>
										<p className="text-muted-foreground text-xs">{unit.itemDescription}</p>
										<CentralizedBarcode
											value={unit.barcode}
											width={1.3}
											height={48}
											fontSize={10}
										/>
										<p className="font-mono text-xs">{unit.barcode}</p>
										<p className="text-muted-foreground text-xs">{unit.unitId}</p>
									</div>
								))
							)}
						</div>
					</div>
					<DialogFooter>
						<Button type="button" variant="outline" onClick={() => setIsPrintOpen(false)}>
							Close
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
