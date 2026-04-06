"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BarcodeScanIcon, Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Lottie from "lottie-react"

import barcodeAnimation from "@/public/animations/barcode.json"

import { useBatchByCodeQuery } from "@/features/gam/inventory-batches/api/use-inventory-batches"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import {
	normalizeUnits,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"
import { cn } from "@/core/lib/utils"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

const CATEGORY_COLORS: Record<string, string> = {
	"Supplies": "bg-blue-100 text-blue-700",
	"Semi-Expendable": "bg-amber-100 text-amber-700",
	"PPE": "bg-purple-100 text-purple-700",
}

const STATUS_COLORS: Record<string, string> = {
	"Available": "bg-emerald-100 text-emerald-700",
	"Issued": "bg-slate-100 text-slate-600",
	"Depleted": "bg-red-100 text-red-600",
}

type IssuedItemLog = {
	id: string
	stockNo: string
	barcode: string
	status: "Issued" | "Returned"
	endUserActionStatus?: "Return Requested" | "Disposal Requested" | "Loss Reported" | "Damage Reported"
	requestedByName: string
	unitIds?: string[]
	unitBarcodes?: string[]
}

function fmt(v: string | number | null | undefined, prefix = "") {
	if (v === null || v === undefined || v === "") return "—"
	return `${prefix}${v}`
}

function fmtDate(d: Date | string | null | undefined) {
	if (!d) return "—"
	return new Date(d).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
	})
}

function fmtPeso(v: string | null | undefined) {
	if (!v) return "—"
	const n = Number(v)
	if (!Number.isFinite(n)) return "—"
	return `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function shortToken4(value: string | null | undefined) {
	if (!value) return ""
	return value.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(-4).padStart(4, "0")
}

export function BarcodeScannerFab() {
	const [open, setOpen] = useState(false)
	const [inputValue, setInputValue] = useState("")
	const [submittedCode, setSubmittedCode] = useState("")
	const inputRef = useRef<HTMLInputElement>(null)

	const { data: results, isFetching, isError } = useBatchByCodeQuery(submittedCode)
	const { value: rawUnits } = useGamCollectionState<InventoryUnitRecord[]>({
		moduleKey: "supply-inventory-item",
		collectionKey: "units-v1",
		initialValue: [],
	})
	const { value: issuedRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const normalizedUnits = useMemo(() => normalizeUnits(rawUnits), [rawUnits])
	const submittedCodeUpper = submittedCode.trim().toUpperCase()
	const issuedByUnitId = useMemo(() => {
		const map = new Map<string, IssuedItemLog>()
		for (const row of issuedRows) {
			if (row.status !== "Issued") continue
			for (const unitId of row.unitIds ?? []) {
				map.set(unitId, row)
			}
		}
		return map
	}, [issuedRows])
	const issuedByBarcode = useMemo(() => {
		const map = new Map<string, IssuedItemLog>()
		for (const row of issuedRows) {
			if (row.status !== "Issued") continue
			if (row.barcode) map.set(row.barcode.toUpperCase(), row)
			for (const barcode of row.unitBarcodes ?? []) {
				map.set(barcode.toUpperCase(), row)
			}
		}
		return map
	}, [issuedRows])
	const scannedUnit = useMemo(() => {
		if (!submittedCodeUpper) return null
		return (
			normalizedUnits.find(
				unit =>
					unit.barcode.toUpperCase() === submittedCodeUpper ||
					unit.unitId.toUpperCase() === submittedCodeUpper
			) ?? null
		)
	}, [normalizedUnits, submittedCodeUpper])
	const scannedUnitIssuedMeta = useMemo(() => {
		if (!scannedUnit) return null
		return (
			issuedByUnitId.get(scannedUnit.unitId) ??
			issuedByBarcode.get(scannedUnit.barcode.toUpperCase()) ??
			null
		)
	}, [scannedUnit, issuedByUnitId, issuedByBarcode])
	const matchedIssuedRow = useMemo(() => {
		if (!submittedCodeUpper) return null
		const direct = issuedByBarcode.get(submittedCodeUpper)
		if (direct) return direct
		if (scannedUnit) {
			const byUnit = issuedByUnitId.get(scannedUnit.unitId)
			if (byUnit) return byUnit
		}
		return null
	}, [submittedCodeUpper, issuedByBarcode, scannedUnit, issuedByUnitId])
	const scannedUnitStatus = useMemo(() => {
		if (matchedIssuedRow && (matchedIssuedRow.status === "Issued" || matchedIssuedRow.endUserActionStatus)) {
			return "Issued"
		}
		if (!scannedUnit) return null
		if (scannedUnit.status === "issued") return "Issued"
		if (scannedUnit.status === "in_transit_return") return "In Transit Return"
		if (scannedUnit.status === "received_return" || scannedUnit.status === "available") return "Available"
		if (scannedUnit.status === "lost") return "Lost"
		if (scannedUnit.status === "damaged") return "Damaged"
		if (scannedUnit.status === "disposed") return "Disposed"
		return "Available"
	}, [scannedUnit, matchedIssuedRow])

	// Auto-focus the input when dialog opens
	useEffect(() => {
		if (open) {
			const t = setTimeout(() => inputRef.current?.focus(), 80)
			return () => clearTimeout(t)
		} else {
			setInputValue("")
			setSubmittedCode("")
		}
	}, [open])

	function handleScan() {
		const code = inputValue.trim()
		if (!code) return
		setSubmittedCode(code)
	}

	function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
		if (e.key === "Enter") handleScan()
	}

	function handleReset() {
		setInputValue("")
		setSubmittedCode("")
		setTimeout(() => inputRef.current?.focus(), 50)
	}

	const hasResult = submittedCode && results !== undefined
	const isBarcodeScan = submittedCodeUpper.startsWith("BC-")
	const displayResults = useMemo(() => {
		if (!results) return []
		if (!isBarcodeScan) return results

		if (scannedUnit) {
			const exact = results.filter(
				batch => batch.itemStockNo === scannedUnit.itemCode && batch.batchNo === scannedUnit.batchNo
			)
			if (exact.length > 0) return exact
		}

		const shortMatch = submittedCodeUpper.match(/^BC-([A-Z0-9]{4})-([A-Z0-9]{4})-\d{4}$/)
		if (shortMatch) {
			const [, itemToken, batchToken] = shortMatch
			const exactShort = results.filter(
				batch => shortToken4(batch.itemStockNo) === itemToken && shortToken4(batch.batchNo) === batchToken
			)
			if (exactShort.length > 0) return exactShort
		}

		return results
	}, [results, isBarcodeScan, scannedUnit, submittedCodeUpper])
	const noMatch = hasResult && displayResults.length === 0 && !isFetching

	return (
		<>
			{/* Floating Action Button */}
			<button
				aria-label="Open barcode scanner"
				onClick={() => setOpen(true)}
				className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 ring-2 ring-primary/20 transition-all hover:scale-105 hover:shadow-xl hover:shadow-primary/40 active:scale-95"
			>
				<HugeiconsIcon icon={BarcodeScanIcon} size={26} strokeWidth={1.75} />
			</button>

			{/* Scanner Dialog */}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="w-[min(520px,calc(100vw-2rem))] gap-0 p-0 overflow-hidden">
					<DialogHeader className="px-5 pt-5 pb-4 border-b">
						<DialogTitle className="flex items-center gap-2 text-base">
							<HugeiconsIcon icon={BarcodeScanIcon} size={18} strokeWidth={1.75} className="text-primary" />
							Barcode Scanner
						</DialogTitle>
					</DialogHeader>

					<div className="p-5 space-y-4">
						{/* Input row */}
						<div className="flex gap-2">
							<div className="relative flex-1">
								<HugeiconsIcon
									icon={Search01Icon}
									size={16}
									className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
								/>
								<input
									ref={inputRef}
									value={inputValue}
									onChange={e => setInputValue(e.target.value)}
									onKeyDown={handleKeyDown}
									placeholder="Scan or type a Stock No. / Batch No.…"
									className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-9 text-sm outline-none ring-offset-background transition focus:ring-2 focus:ring-primary/30 focus:border-primary"
								/>
								{inputValue && (
									<button
										onClick={() => setInputValue("")}
										className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
										aria-label="Clear"
									>
										<HugeiconsIcon icon={Cancel01Icon} size={14} />
									</button>
								)}
							</div>
							<Button size="sm" className="shrink-0 h-10 px-4" onClick={handleScan} disabled={!inputValue.trim()}>
								Lookup
							</Button>
						</div>

						{/* Hint */}
						{!submittedCode && (
							<div className="flex flex-col items-center gap-2 py-6 text-center">
								<Lottie
									animationData={barcodeAnimation}
									loop
									autoplay
									className="w-36 h-36"
								/>
								<div>
									<p className="text-sm font-medium">Ready to scan</p>
									<p className="mt-0.5 text-xs text-muted-foreground">
										Point your scanner at a barcode, or type a Stock No. / Batch No. above
									</p>
								</div>
							</div>
						)}

						{/* Loading */}
						{isFetching && (
							<div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
								<svg className="h-4 w-4 animate-spin text-primary" viewBox="0 0 24 24" fill="none">
									<circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
									<path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
								</svg>
								Looking up <span className="font-mono font-medium text-foreground">{submittedCode}</span>…
							</div>
						)}

						{/* No match */}
						{noMatch && !isError && (
							<div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4 text-center">
								<p className="text-sm font-medium text-amber-800">No item found</p>
								<p className="mt-0.5 text-xs text-amber-700">
									No batch or item matches <span className="font-mono font-semibold">{submittedCode}</span>
								</p>
								<Button variant="outline" size="sm" className="mt-3 h-7 text-xs" onClick={handleReset}>
									Try Again
								</Button>
							</div>
						)}

						{/* Error */}
						{isError && (
							<div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
								Failed to look up barcode. Please check your connection and try again.
							</div>
						)}

						{/* Results */}
						{hasResult && displayResults.length > 0 && !isFetching && (
							<div className="space-y-3">
								{(scannedUnit || matchedIssuedRow) && (
									<div className="rounded-lg border border-border bg-muted/40 px-3 py-2">
										<p className="text-xs text-muted-foreground">Scanned Unit Status</p>
										<div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
											<span className="font-mono font-medium">{scannedUnit?.unitId ?? submittedCodeUpper}</span>
											<span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
												{scannedUnitStatus}
											</span>
											{scannedUnitStatus === "Issued" ? (
												<span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-700">
													End User: {matchedIssuedRow?.requestedByName || scannedUnitIssuedMeta?.requestedByName || scannedUnit?.issuedTo || "Unknown"}
												</span>
											) : (
												<span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700">
													Not issued
												</span>
											)}
										</div>
									</div>
								)}

								<div className="flex items-center justify-between">
									<p className="text-xs font-medium text-muted-foreground">
										{displayResults.length} batch{displayResults.length > 1 ? "es" : ""} found for{" "}
										<span className="font-mono text-foreground">{submittedCode}</span>
									</p>
									<Button variant="outline" size="sm" className="h-6 text-xs px-2.5" onClick={handleReset}>
										Scan Again
									</Button>
								</div>

								<div className="max-h-85 overflow-y-auto space-y-2.5 pr-1">
									{displayResults.map(batch => {
										const isSemiOrPpe =
											batch.itemCategory === "Semi-Expendable" || batch.itemCategory === "PPE"
										return (
											<div
												key={batch.id}
												className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-sm"
											>
												{/* Header row */}
												<div className="flex items-start justify-between gap-3">
													<div className="flex-1 min-w-0">
														<p className="font-semibold text-sm leading-snug line-clamp-2">
															{batch.itemDescription}
														</p>
														<p className="text-xs text-muted-foreground mt-0.5 font-mono">
															{batch.itemStockNo}
														</p>
													</div>
													<div className="flex flex-col items-end gap-1 shrink-0">
														<span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", CATEGORY_COLORS[batch.itemCategory] ?? "bg-gray-100 text-gray-600")}>
															{batch.itemCategory}
														</span>
														<span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", STATUS_COLORS[batch.status] ?? "bg-gray-100 text-gray-600")}>
															{batch.status}
														</span>
													</div>
												</div>

												{/* Grid of details */}
												<div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
													<div>
														<span className="text-muted-foreground">Batch No.</span>
														<p className="font-mono font-medium mt-0.5">{fmt(batch.batchNo)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Available Qty</span>
														<p className="font-semibold mt-0.5">
															{fmt(batch.availableQty)} {batch.itemUnit}
														</p>
													</div>
													<div>
														<span className="text-muted-foreground">Unit Cost</span>
														<p className="font-medium mt-0.5">{fmtPeso(batch.unitCost)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Warehouse</span>
														<p className="font-medium mt-0.5">{fmt(batch.warehouseLocation)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Acquisition Date</span>
														<p className="mt-0.5">{fmtDate(batch.acquisitionDate)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Initial Qty</span>
														<p className="mt-0.5">{fmt(batch.initialQty)} {batch.itemUnit}</p>
													</div>
												</div>

												{/* Depreciation section */}
												{isSemiOrPpe && (
													<div className="rounded-lg bg-muted/50 px-3 py-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs border border-border/50">
														<div>
															<span className="text-muted-foreground">Book Value</span>
															<p className="font-semibold mt-0.5 text-primary">{fmtPeso(batch.bookValue)}</p>
														</div>
														<div>
															<span className="text-muted-foreground">Acc. Depreciation</span>
															<p className="font-medium mt-0.5 text-rose-600">{fmtPeso(batch.accumulatedDepreciation)}</p>
														</div>
														{batch.estimatedUsefulLifeMonths && (
															<div>
																<span className="text-muted-foreground">Useful Life</span>
																<p className="mt-0.5">{batch.estimatedUsefulLifeMonths} months</p>
															</div>
														)}
													</div>
												)}
											</div>
										)
									})}
								</div>
							</div>
						)}
					</div>
				</DialogContent>
			</Dialog>
		</>
	)
}
