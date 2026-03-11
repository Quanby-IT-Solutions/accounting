"use client"

import { useEffect, useMemo, useState } from "react"
import { Activity01Icon, File01Icon, ShoppingBasket01Icon, TimeQuarterPassIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type ScanMode = "Receive" | "Issue" | "Transfer" | "Count"

type LabelRow = {
	id: string
	itemCode: string
	serial: string
	barcode: string
	printedAt: string
}

type ScanEvent = {
	id: string
	mode: ScanMode
	barcode: string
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
	const [labelForm, setLabelForm] = useState({ itemCode: "", serial: "", copies: "1" })
	const [scanForm, setScanForm] = useState({
		mode: "Receive" as ScanMode,
		barcode: "",
		quantity: "1",
		referenceDoc: "",
		user: "supply.staff",
		session: "SESSION-01",
	})

	const metrics = useMemo(() => {
		return {
			labels: labels.length,
			scans: events.length,
			receive: events.filter(item => item.mode === "Receive").length,
			issue: events.filter(item => item.mode === "Issue").length,
		}
	}, [labels, events])

	const filteredEvents = useMemo(() => {
		return events.filter(event => {
			const matchedMode = modeFilter === "All" || event.mode === modeFilter
			const text = `${event.id} ${event.barcode} ${event.itemCode} ${event.referenceDoc}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedMode && matchedSearch
		})
	}, [events, search, modeFilter])
	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredEvents.length / pageSize))
	const paginatedEvents = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredEvents.slice(start, start + pageSize)
	}, [filteredEvents, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function createLabels() {
		setError(null)
		if (labelForm.itemCode.trim().length === 0 || labelForm.serial.trim().length === 0) {
			setError("Item code and serial are required for barcode generation.")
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
				id: `LBL-${String(labels.length + index).padStart(4, "0")}`,
				itemCode: labelForm.itemCode.trim().toUpperCase(),
				serial,
				barcode: generateBarcode(labelForm.itemCode, serial),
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
		const duplicate = events.some(event => `${event.mode}|${event.barcode}|${event.referenceDoc}` === duplicateKey)
		if (duplicate) {
			setError("Duplicate scan event detected for same mode/barcode/reference.")
			return
		}

		const barcodeParts = scanForm.barcode.split("-")
		const itemCode = barcodeParts[1] ?? "UNKNOWN"

		setEvents(prev => [
			{
				id: `SCAN-${String(prev.length + 1).padStart(4, "0")}`,
				mode: scanForm.mode,
				barcode: scanForm.barcode.trim(),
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
				<div className="rounded-lg border bg-white p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search scan events"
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
									<th className="px-3 py-2 text-left">Scan ID</th>
									<th className="px-3 py-2 text-left">Mode</th>
									<th className="px-3 py-2 text-left">Barcode</th>
									<th className="px-3 py-2 text-left">Item</th>
									<th className="px-3 py-2 text-right">Qty</th>
									<th className="px-3 py-2 text-left">Reference</th>
									<th className="px-3 py-2 text-left">Timestamp</th>
								</tr>
							</thead>
							<tbody>
								{paginatedEvents.map(event => (
									<tr key={event.id} className="border-b">
										<td className="px-3 py-2 font-medium">{event.id}</td>
										<td className="px-3 py-2">{event.mode}</td>
										<td className="px-3 py-2">{event.barcode}</td>
										<td className="px-3 py-2">{event.itemCode}</td>
										<td className="px-3 py-2 text-right">{event.quantity}</td>
										<td className="px-3 py-2">{event.referenceDoc}</td>
										<td className="px-3 py-2 text-xs text-muted-foreground">{formatDateTime(event.edAt)}</td>
									</tr>
								))}
							</tbody>
						</table>
						<ModulePagination page={page} totalPages={totalPages} onPageChange={setPage} pageSize={pageSize} onPageSizeChange={size => { setPageSize(size); setPage(1) }} />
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
						<input value={labelForm.itemCode} onChange={event => setLabelForm(prev => ({ ...prev, itemCode: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Item code" />
						<input value={labelForm.serial} onChange={event => setLabelForm(prev => ({ ...prev, serial: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Serial base" />
						<input type="number" min={1} max={50} value={labelForm.copies} onChange={event => setLabelForm(prev => ({ ...prev, copies: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Copies" />
						<button onClick={createLabels} className="rounded-md border px-3 py-2 text-sm">Generate</button>
					</div>
				</div>

				<div className="rounded-lg border bg-white p-4">
					<h2 className="mb-3 text-sm font-semibold">Log Scan Event</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select value={scanForm.mode} onChange={event => setScanForm(prev => ({ ...prev, mode: event.target.value as ScanMode }))} className="rounded-md border px-3 py-2 text-sm">
							<option value="Receive">Receive</option>
							<option value="Issue">Issue</option>
							<option value="Transfer">Transfer</option>
							<option value="Count">Count</option>
						</select>
						<input value={scanForm.barcode} onChange={event => setScanForm(prev => ({ ...prev, barcode: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Barcode value" />
						<input type="number" min={1} value={scanForm.quantity} onChange={event => setScanForm(prev => ({ ...prev, quantity: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Quantity" />
						<input value={scanForm.referenceDoc} onChange={event => setScanForm(prev => ({ ...prev, referenceDoc: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Reference doc" />
						<input value={scanForm.user} onChange={event => setScanForm(prev => ({ ...prev, user: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="User" />
						<input value={scanForm.session} onChange={event => setScanForm(prev => ({ ...prev, session: event.target.value }))} className="rounded-md border px-3 py-2 text-sm" placeholder="Session" />
						<button onClick={logScanEvent} className="rounded-md border px-3 py-2 text-sm">Log Scan</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="rounded-lg border bg-white p-4">
						<h2 className="mb-3 text-sm font-semibold">Generated Labels</h2>
						<div className="max-h-80 space-y-2 overflow-y-auto text-xs">
							{labels.length === 0 && <p className="text-muted-foreground">No labels generated.</p>}
							{labels.map(label => (
								<div key={label.id} className="rounded-md border p-2">
									<p className="font-medium">{label.id} • {label.itemCode}</p>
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
							{events.length === 0 && <p className="text-muted-foreground">No scan events logged.</p>}
							{events.map(event => (
								<div key={event.id} className="rounded-md border p-2">
									<p className="font-medium">{event.id} • {event.mode}</p>
									<p className="text-muted-foreground">Barcode: {event.barcode} • Item: {event.itemCode}</p>
									<p className="text-muted-foreground">Qty: {event.quantity} • Ref: {event.referenceDoc}</p>
									<p className="text-muted-foreground">User: {event.user} • Session: {event.session}</p>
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
						<input
							value={labelForm.itemCode}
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
						<h4 className="text-center text-2xl font-semibold tracking-wide">BARCODE LABEL PREVIEW</h4>
						<div className="mt-4 border p-3 text-xs">
							<p>
								<span className="font-semibold">Item Code:</span> {labelForm.itemCode.trim().toUpperCase() || "-"}
							</p>
							<p>
								<span className="font-semibold">Serial Base:</span> {labelForm.serial.trim().toUpperCase() || "-"}
							</p>
							<p>
								<span className="font-semibold">Copies:</span> {labelForm.copies || "1"}
							</p>
							<p>
								<span className="font-semibold">Sample Barcode:</span>{" "}
								{labelForm.itemCode.trim() && labelForm.serial.trim()
									? generateBarcode(labelForm.itemCode, `${labelForm.serial}-01`)
									: "-"}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
