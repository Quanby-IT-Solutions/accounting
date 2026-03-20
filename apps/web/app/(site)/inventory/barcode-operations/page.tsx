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
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useInventoryBatchesQuery } from "@/features/gam/inventory-batches/api/use-inventory-batches"

type ScanMode = "Receive" | "Issue" | "Transfer" | "Count"

type LabelRow = {
	id: string
	batchNo: string
	itemCode: string
	itemDescription: string
	serial: string
	barcode: string
	printedAt: string
}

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

function generateBarcode(itemCode: string, serial: string) {
	const cleanItem = itemCode.trim().toUpperCase()
	const cleanSerial = serial.trim().toUpperCase()
	return `BC-${cleanItem}-${cleanSerial}`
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

export default function Page() {
	const { data: inventoryBatches, isLoading: batchesLoading } = useInventoryBatchesQuery()
	const { value: labels, setValue: setLabels } = useGamCollectionState<LabelRow[]>({
		moduleKey: "inventory-barcode-operations",
		collectionKey: "labels",
		initialValue: [],
	})
	const { value: events, setValue: setEvents } = useGamCollectionState<ScanEvent[]>({
		moduleKey: "inventory-barcode-operations",
		collectionKey: "events",
		initialValue: [],
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [modeFilter, setModeFilter] = useState<ScanMode | "All">("All")
	const [page, setPage] = useState(1)
	const [error, setError] = useState<string | null>(null)
	const [selectedBatchNo, setSelectedBatchNo] = useState("")
	const [labelForm, setLabelForm] = useState({ batchNo: "", itemCode: "", serial: "", copies: "1" })
	const [scanForm, setScanForm] = useState({
		mode: "Receive" as ScanMode,
		barcode: "",
		quantity: "1",
		referenceDoc: "",
		user: "supply.staff",
		session: "SESSION-01",
	})

	const normalizedLabels = useMemo<LabelRow[]>(() => {
		return labels.map((label, index) => ({
			id: label.id || `LBL-${String(index + 1).padStart(4, "0")}`,
			batchNo: label.batchNo || "UNASSIGNED",
			itemCode: label.itemCode || "UNKNOWN",
			itemDescription: label.itemDescription || "Unknown item",
			serial: label.serial || `SERIAL-${index + 1}`,
			barcode: label.barcode || `BC-UNKNOWN-${index + 1}`,
			printedAt: label.printedAt || new Date().toISOString(),
		}))
	}, [labels])

	const filteredBatches = useMemo(() => {
		const activeBatches = (inventoryBatches ?? []).filter(batch => batch.batchNo)
		return activeBatches.filter(batch => {
			const text = `${batch.batchNo} ${batch.itemStockNo} ${batch.itemDescription}`.toLowerCase()
			const barcodeText = normalizedLabels
				.filter(label => label.batchNo === batch.batchNo)
				.map(label => label.barcode)
				.join(" ")
				.toLowerCase()
			const haystack = `${text} ${barcodeText}`
			return search.trim().length === 0 || haystack.includes(search.toLowerCase())
		})
	}, [inventoryBatches, normalizedLabels, search])

	const defaultBatchNo = filteredBatches[0]?.batchNo ?? ""
	const activeBatchNo = selectedBatchNo || defaultBatchNo
	const selectedBatchForForm = useMemo(
		() => (inventoryBatches ?? []).find(batch => batch.batchNo === activeBatchNo) ?? null,
		[inventoryBatches, activeBatchNo]
	)
	const effectiveItemCode = labelForm.itemCode.trim() || selectedBatchForForm?.itemStockNo || ""

	const selectedBatch = useMemo(() => {
		return filteredBatches.find(batch => batch.batchNo === activeBatchNo) ?? null
	}, [filteredBatches, activeBatchNo])

	const metrics = useMemo(() => {
		return {
			labels: normalizedLabels.length,
			scans: events.length,
			receive: events.filter(item => item.mode === "Receive").length,
			issue: events.filter(item => item.mode === "Issue").length,
		}
	}, [normalizedLabels, events])

	const filteredEvents = useMemo(() => {
		return events.filter(event => {
			const matchedMode = modeFilter === "All" || event.mode === modeFilter
			const text =
				`${event.id} ${event.barcode} ${event.batchNo} ${event.itemCode} ${event.referenceDoc}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedMode && matchedSearch
		})
	}, [events, search, modeFilter])
	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredBatches.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedBatches = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredBatches.slice(start, start + pageSize)
	}, [filteredBatches, safePage, pageSize])

	function createLabels() {
		setError(null)
		const targetBatchNo = labelForm.batchNo.trim() || defaultBatchNo
		if (targetBatchNo.trim().length === 0) {
			setError("Batch is required for barcode generation.")
			return false
		}

		if (effectiveItemCode.trim().length === 0 || labelForm.serial.trim().length === 0) {
			setError("Item code and serial are required for barcode generation.")
			return false
		}
		const selectedBatchForLabel = (inventoryBatches ?? []).find(
			batch => batch.batchNo === targetBatchNo
		)
		if (!selectedBatchForLabel) {
			setError("Selected batch no longer exists. Refresh and select a valid batch.")
			return false
		}

		const copies = Number(labelForm.copies)
		if (!Number.isFinite(copies) || copies <= 0 || copies > 50) {
			setError("Copies must be between 1 and 50.")
			return false
		}

		const now = new Date().toISOString()
		const nextRows: LabelRow[] = []
		for (let index = 1; index <= copies; index += 1) {
			const serial = `${labelForm.serial}-${String(index).padStart(2, "0")}`
			nextRows.push({
				id: `LBL-${String(normalizedLabels.length + index).padStart(4, "0")}`,
				batchNo: targetBatchNo,
				itemCode: effectiveItemCode.trim().toUpperCase(),
				itemDescription: selectedBatchForLabel.itemDescription,
				serial,
				barcode: generateBarcode(effectiveItemCode, `${targetBatchNo}-${serial}`),
				printedAt: now,
			})
		}

		setLabels(prev => [...nextRows, ...prev])

		return true
	}

	function logScanEvent() {
		setError(null)
		if (!scanForm.barcode.startsWith("BC-")) {
			setError("Invalid barcode format. Expected prefix BC-.")
			return
		}
		if (scanForm.referenceDoc.trim().length === 0) {
			setError("Reference document is required.")
			return
		}

		const quantity = Number(scanForm.quantity)
		if (!Number.isFinite(quantity) || quantity <= 0) {
			setError("Quantity must be greater than zero.")
			return
		}

		const duplicateKey = `${scanForm.mode}|${scanForm.barcode}|${scanForm.referenceDoc}`
		const duplicate = events.some(
			event => `${event.mode}|${event.barcode}|${event.referenceDoc}` === duplicateKey
		)
		if (duplicate) {
			setError("Duplicate scan event detected for same mode/barcode/reference.")
			return
		}

		const scannedBarcode = scanForm.barcode.trim()
		const matchedLabel = normalizedLabels.find(label => label.barcode === scannedBarcode)
		const itemCode = matchedLabel?.itemCode ?? "UNKNOWN"
		const batchNo = matchedLabel?.batchNo ?? "UNASSIGNED"

		setEvents(prev => [
			{
				id: `SCAN-${String(prev.length + 1).padStart(4, "0")}`,
				mode: scanForm.mode,
				barcode: scannedBarcode,
				batchNo,
				itemCode,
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

	const selectedBatchBarcodes = useMemo(() => {
		if (!activeBatchNo) return []
		return normalizedLabels.filter(label => label.batchNo === activeBatchNo)
	}, [normalizedLabels, activeBatchNo])

	const selectedBatchEvents = useMemo(() => {
		if (!activeBatchNo) return []
		const batchBarcodes = new Set(selectedBatchBarcodes.map(label => label.barcode))
		return events.filter(event => {
			const matchesMode = modeFilter === "All" || event.mode === modeFilter
			const isBatchEvent = event.batchNo === activeBatchNo || batchBarcodes.has(event.barcode)
			return matchesMode && isBatchEvent
		})
	}, [events, modeFilter, selectedBatchBarcodes, activeBatchNo])

	function handleBatchSelection(batchNo: string) {
		const selected = (inventoryBatches ?? []).find(batch => batch.batchNo === batchNo)
		setLabelForm(prev => ({
			...prev,
			batchNo,
			itemCode: selected?.itemStockNo ?? prev.itemCode,
		}))
		setSelectedBatchNo(batchNo)
	}

	const previewBatchNo = labelForm.batchNo.trim() || defaultBatchNo
	const sampleBarcodeValue =
		effectiveItemCode.trim() && labelForm.serial.trim() && previewBatchNo
			? generateBarcode(effectiveItemCode, `${previewBatchNo}-${labelForm.serial}-01`)
			: ""

	return (
		<PsmsModulePage
			title="Barcode Operations"
			description="Generate barcodes and process scan-based receiving, issuing, transfer, and count transactions with full event traceability."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Barcode Labels"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Barcode Operations User Stories"
					story="As Supply and Property staff, I want barcode operations with searchable scan history so receiving, issuing, transfer, and count actions are accurate and auditable."
					regulatoryBasis="GAM source-record traceability controls for inventory and property transactions."
					acceptanceChecks={[
						"Search and mode filter are placed above the scan-events table.",
						"Scan events are listed in tabular format with reference metadata.",
						"Create barcode labels action is available from the header with modal preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
					<div className="rounded-lg border bg-white p-4">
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
						<div className="mt-4 overflow-x-auto">
							<table className="min-w-full divide-y divide-gray-200 text-sm">
								<thead className="bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Batch</th>
										<th className="px-3 py-2 text-left">Item</th>
										<th className="px-3 py-2 text-right">On Hand</th>
										<th className="px-3 py-2 text-right">Barcodes</th>
									</tr>
								</thead>
								<tbody>
									{paginatedBatches.map(batch => {
										const batchBarcodes = normalizedLabels.filter(
											label => label.batchNo === batch.batchNo
										)
										const isActive = activeBatchNo === batch.batchNo
										return (
											<tr
												key={batch.id}
												className={`cursor-pointer border-b ${isActive ? "bg-blue-50" : "hover:bg-slate-50"}`}
												onClick={() => setSelectedBatchNo(batch.batchNo ?? "")}
											>
												<td className="px-3 py-2 font-mono font-medium">{batch.batchNo}</td>
												<td className="px-3 py-2">
													<p className="font-medium">{batch.itemDescription}</p>
													<p className="text-muted-foreground text-xs">{batch.itemStockNo}</p>
												</td>
												<td className="px-3 py-2 text-right">{Number(batch.availableQty)}</td>
												<td className="px-3 py-2 text-right">{batchBarcodes.length}</td>
											</tr>
										)
									})}
								</tbody>
							</table>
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
						{!batchesLoading && filteredBatches.length === 0 && (
							<p className="text-muted-foreground mt-3 text-sm">No batches found.</p>
						)}
					</div>

					<div className="rounded-lg border bg-white p-4">
						<h2 className="mb-1 text-sm font-semibold">Batch Barcode View</h2>
						{selectedBatch ? (
							<>
								<p className="text-muted-foreground text-xs">
									{selectedBatch.batchNo} • {selectedBatch.itemDescription}
								</p>
								<div className="mt-3 max-h-44 space-y-2 overflow-y-auto rounded-md border p-2 text-xs">
									{selectedBatchBarcodes.length === 0 && (
										<p className="text-muted-foreground">
											No barcodes generated for this batch yet.
										</p>
									)}
									{selectedBatchBarcodes.map(label => (
										<div key={label.id} className="rounded border p-2">
											<CentralizedBarcode value={label.barcode} height={24} width={1} />
											<p className="font-medium">{label.barcode}</p>
											<p className="text-muted-foreground">Serial: {label.serial}</p>
											<p className="text-muted-foreground">{formatDateTime(label.printedAt)}</p>
										</div>
									))}
								</div>
								<h3 className="mt-4 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
									Scan Events ({selectedBatchEvents.length})
								</h3>
								<div className="max-h-44 space-y-2 overflow-y-auto rounded-md border p-2 text-xs">
									{selectedBatchEvents.length === 0 && (
										<p className="text-muted-foreground">No scan events for this batch.</p>
									)}
									{selectedBatchEvents.map(event => (
										<div key={event.id} className="rounded border p-2">
											<p className="font-medium">
												{event.id} • {event.mode}
											</p>
											<p className="text-muted-foreground">
												Qty: {event.quantity} • Ref: {event.referenceDoc}
											</p>
											<p className="text-muted-foreground">{formatDateTime(event.edAt)}</p>
										</div>
									))}
								</div>
							</>
						) : (
							<p className="text-muted-foreground text-sm">
								Select a batch on the left to view all barcodes and related scan events.
							</p>
						)}
					</div>
				</div>

				<div className="psms-stats-grid grid gap-4 lg:grid-cols-4">
					<ModuleMetricCard
						label="Generated Labels"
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

				<div className="rounded-lg border bg-white p-4">
					<h2 className="mb-3 text-sm font-semibold">Generate Barcode Labels</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select
							value={labelForm.batchNo || defaultBatchNo}
							onChange={event => handleBatchSelection(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="">Select batch</option>
							{filteredBatches.map(batch => (
								<option key={batch.id} value={batch.batchNo ?? ""}>
									{batch.batchNo} • {batch.itemStockNo}
								</option>
							))}
						</select>
						<input
							value={effectiveItemCode}
							onChange={event => setLabelForm(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item code"
						/>
						<input
							value={labelForm.serial}
							onChange={event => setLabelForm(prev => ({ ...prev, serial: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Serial base"
						/>
						<input
							type="number"
							min={1}
							max={50}
							value={labelForm.copies}
							onChange={event => setLabelForm(prev => ({ ...prev, copies: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Copies"
						/>
						<button onClick={createLabels} className="rounded-md border px-3 py-2 text-sm">
							Generate
						</button>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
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
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<h2 className="mb-3 text-sm font-semibold">Generated Labels</h2>
						<div className="max-h-80 space-y-2 overflow-y-auto text-xs">
							{normalizedLabels.length === 0 && (
								<p className="text-muted-foreground">No labels generated.</p>
							)}
							{normalizedLabels.map(label => (
								<div key={label.id} className="rounded-md border p-2">
									<p className="font-medium">
										{label.id} • {label.itemCode}
									</p>
									<div className="mt-1">
										<CentralizedBarcode value={label.barcode} height={26} width={1} />
									</div>
									<p className="text-muted-foreground">Batch: {label.batchNo}</p>
									<p className="text-muted-foreground">Serial: {label.serial}</p>
									<p className="text-muted-foreground">Barcode: {label.barcode}</p>
									<p className="text-muted-foreground">{formatDateTime(label.printedAt)}</p>
								</div>
							))}
						</div>
					</div>

					<div className="rounded-lg border bg-white p-4">
						<h2 className="mb-3 text-sm font-semibold">Scan Event Trail</h2>
						<div className="max-h-80 space-y-2 overflow-y-auto text-xs">
							{filteredEvents.length === 0 && (
								<p className="text-muted-foreground">No scan events logged.</p>
							)}
							{filteredEvents.map(event => (
								<div key={event.id} className="rounded-md border p-2">
									<p className="font-medium">
										{event.id} • {event.mode}
									</p>
									<p className="text-muted-foreground">
										Barcode: {event.barcode} • Batch: {event.batchNo}
									</p>
									<p className="text-muted-foreground">Item: {event.itemCode}</p>
									<p className="text-muted-foreground">
										Qty: {event.quantity} • Ref: {event.referenceDoc}
									</p>
									<p className="text-muted-foreground">
										User: {event.user} • Session: {event.session}
									</p>
									<p className="text-muted-foreground">{formatDateTime(event.edAt)}</p>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Barcode Labels"
				description="Left side is barcode setup form, right side is generated label preview."
				createLabel="Generate Labels"
				error={error}
				onCreate={() => {
					if (createLabels()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<select
							value={labelForm.batchNo || defaultBatchNo}
							onChange={event => handleBatchSelection(event.target.value)}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="">Select batch</option>
							{filteredBatches.map(batch => (
								<option key={batch.id} value={batch.batchNo ?? ""}>
									{batch.batchNo} • {batch.itemStockNo}
								</option>
							))}
						</select>
						<input
							value={effectiveItemCode}
							onChange={event => setLabelForm(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Item code"
						/>
						<input
							value={labelForm.serial}
							onChange={event => setLabelForm(prev => ({ ...prev, serial: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Serial base"
						/>
						<input
							type="number"
							min={1}
							max={50}
							value={labelForm.copies}
							onChange={event => setLabelForm(prev => ({ ...prev, copies: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Copies"
						/>
					</div>
				}
				preview={
					<div className="rounded-md border bg-white p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">
							BARCODE LABEL PREVIEW
						</h4>
						<div className="mt-4 border p-3 text-xs">
							<p>
								<span className="font-semibold">Batch:</span> {previewBatchNo || "-"}
							</p>
							<p>
								<span className="font-semibold">Item Code:</span>{" "}
								{effectiveItemCode.trim().toUpperCase() || "-"}
							</p>
							<p>
								<span className="font-semibold">Serial Base:</span>{" "}
								{labelForm.serial.trim().toUpperCase() || "-"}
							</p>
							<p>
								<span className="font-semibold">Copies:</span> {labelForm.copies || "1"}
							</p>
							<p>
								<span className="font-semibold">Sample Barcode:</span>{" "}
								{sampleBarcodeValue || "-"}
							</p>
							{sampleBarcodeValue && (
								<div className="mt-2">
									<CentralizedBarcode
										value={sampleBarcodeValue}
										height={42}
										width={1.2}
										fontSize={10}
									/>
								</div>
							)}
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
