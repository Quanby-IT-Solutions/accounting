"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { BarcodeScanIcon, Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Lottie from "lottie-react"

import { Button } from "@/core/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/core/components/ui/dialog"
import { cn } from "@/core/lib/utils"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { useBatchByCodeQuery } from "@/features/gam/inventory-batches/api/use-inventory-batches"
import {
	normalizeUnits,
	type InventoryUnitRecord,
} from "@/features/gam/workflows/inventory-unit-tracking"
import barcodeAnimation from "@/public/animations/barcode.json"

const CATEGORY_COLORS: Record<string, string> = {
	"Supplies": "bg-blue-100 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300",
	"Semi-Expendable": "bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300",
	"PPE": "bg-purple-100 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300",
}

const STATUS_COLORS: Record<string, string> = {
	Available: "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300",
	Issued: "bg-slate-100 dark:bg-muted/65 text-slate-600 dark:text-slate-300",
	Depleted: "bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400",
}

type IssuedItemLog = {
	id: string
	stockNo: string
	barcode: string
	status: "Issued" | "Returned"
	endUserActionStatus?:
		| "Return Requested"
		| "Disposal Requested"
		| "Loss Reported"
		| "Damage Reported"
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
	return value
		.replace(/[^A-Z0-9]/gi, "")
		.toUpperCase()
		.slice(-4)
		.padStart(4, "0")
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
		if (
			matchedIssuedRow &&
			(matchedIssuedRow.status === "Issued" || matchedIssuedRow.endUserActionStatus)
		) {
			return "Issued"
		}
		if (!scannedUnit) return null
		if (scannedUnit.status === "issued") return "Issued"
		if (scannedUnit.status === "in_transit_return") return "In Transit Return"
		if (scannedUnit.status === "received_return" || scannedUnit.status === "available")
			return "Available"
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
				batch =>
					shortToken4(batch.itemStockNo) === itemToken && shortToken4(batch.batchNo) === batchToken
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
				className="bg-primary text-primary-foreground shadow-primary/30 ring-primary/20 hover:shadow-primary/40 fixed right-6 bottom-6 z-40 flex h-14 w-14 items-center justify-center rounded-full shadow-lg ring-2 transition-all hover:scale-105 hover:shadow-xl active:scale-95"
			>
				<HugeiconsIcon icon={BarcodeScanIcon} size={26} strokeWidth={1.75} />
			</button>

			{/* Scanner Dialog */}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="w-[min(520px,calc(100vw-2rem))] gap-0 overflow-hidden p-0">
					<DialogHeader className="border-b px-5 pt-5 pb-4">
						<DialogTitle className="flex items-center gap-2 text-base">
							<HugeiconsIcon
								icon={BarcodeScanIcon}
								size={18}
								strokeWidth={1.75}
								className="text-primary"
							/>
							Barcode Scanner
						</DialogTitle>
					</DialogHeader>

					<div className="space-y-4 p-5">
						{/* Input row */}
						<div className="flex gap-2">
							<div className="relative flex-1">
								<HugeiconsIcon
									icon={Search01Icon}
									size={16}
									className="text-muted-foreground absolute top-1/2 left-3 -translate-y-1/2"
								/>
								<input
									ref={inputRef}
									value={inputValue}
									onChange={e => setInputValue(e.target.value)}
									onKeyDown={handleKeyDown}
									placeholder="Scan or type a Stock No. / Batch No.…"
									className="border-border bg-background ring-offset-background focus:ring-primary/30 focus:border-primary h-10 w-full rounded-lg border pr-9 pl-9 text-sm transition outline-none focus:ring-2"
								/>
								{inputValue && (
									<button
										onClick={() => setInputValue("")}
										className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2"
										aria-label="Clear"
									>
										<HugeiconsIcon icon={Cancel01Icon} size={14} />
									</button>
								)}
							</div>
							<Button
								size="sm"
								className="h-10 shrink-0 px-4"
								onClick={handleScan}
								disabled={!inputValue.trim()}
							>
								Lookup
							</Button>
						</div>

						{/* Hint */}
						{!submittedCode && (
							<div className="flex flex-col items-center gap-2 py-6 text-center">
								<Lottie animationData={barcodeAnimation} loop autoplay className="h-36 w-36" />
								<div>
									<p className="text-sm font-medium">Ready to scan</p>
									<p className="text-muted-foreground mt-0.5 text-xs">
										Point your scanner at a barcode, or type a Stock No. / Batch No. above
									</p>
								</div>
							</div>
						)}

						{/* Loading */}
						{isFetching && (
							<div className="text-muted-foreground flex items-center justify-center gap-2 py-8 text-sm">
								<svg className="text-primary h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
									<circle
										className="opacity-25"
										cx="12"
										cy="12"
										r="10"
										stroke="currentColor"
										strokeWidth="4"
									/>
									<path
										className="opacity-75"
										fill="currentColor"
										d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
									/>
								</svg>
								Looking up{" "}
								<span className="text-foreground font-mono font-medium">{submittedCode}</span>…
							</div>
						)}

						{/* No match */}
						{noMatch && !isError && (
							<div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-4 text-center dark:border-amber-800 dark:bg-amber-950/40">
								<p className="text-sm font-medium text-amber-800 dark:text-amber-300">
									No item found
								</p>
								<p className="mt-0.5 text-xs text-amber-700 dark:text-amber-300">
									No batch or item matches{" "}
									<span className="font-mono font-semibold">{submittedCode}</span>
								</p>
								<Button
									variant="outline"
									size="sm"
									className="mt-3 h-7 text-xs"
									onClick={handleReset}
								>
									Try Again
								</Button>
							</div>
						)}

						{/* Error */}
						{isError && (
							<div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
								Failed to look up barcode. Please check your connection and try again.
							</div>
						)}

						{/* Results */}
						{hasResult && displayResults.length > 0 && !isFetching && (
							<div className="space-y-3">
								{(scannedUnit || matchedIssuedRow) && (
									<div className="border-border bg-muted/40 rounded-lg border px-3 py-2">
										<p className="text-muted-foreground text-xs">Scanned Unit Status</p>
										<div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
											<span className="font-mono font-medium">
												{scannedUnit?.unitId ?? submittedCodeUpper}
											</span>
											<span className="dark:bg-muted/65 rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:text-slate-300">
												{scannedUnitStatus}
											</span>
											{scannedUnitStatus === "Issued" ? (
												<span className="rounded-full bg-blue-100 px-2 py-0.5 font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
													End User:{" "}
													{matchedIssuedRow?.requestedByName ||
														scannedUnitIssuedMeta?.requestedByName ||
														scannedUnit?.issuedTo ||
														"Unknown"}
												</span>
											) : (
												<span className="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
													Not issued
												</span>
											)}
										</div>
									</div>
								)}

								<div className="flex items-center justify-between">
									<p className="text-muted-foreground text-xs font-medium">
										{displayResults.length} batch{displayResults.length > 1 ? "es" : ""} found for{" "}
										<span className="text-foreground font-mono">{submittedCode}</span>
									</p>
									<Button
										variant="outline"
										size="sm"
										className="h-6 px-2.5 text-xs"
										onClick={handleReset}
									>
										Scan Again
									</Button>
								</div>

								<div className="max-h-85 space-y-2.5 overflow-y-auto pr-1">
									{displayResults.map(batch => {
										const isSemiOrPpe =
											batch.itemCategory === "Semi-Expendable" || batch.itemCategory === "PPE"
										return (
											<div
												key={batch.id}
												className="border-border bg-card space-y-3 rounded-xl border p-4 shadow-sm"
											>
												{/* Header row */}
												<div className="flex items-start justify-between gap-3">
													<div className="min-w-0 flex-1">
														<p className="line-clamp-2 text-sm leading-snug font-semibold">
															{batch.itemDescription}
														</p>
														<p className="text-muted-foreground mt-0.5 font-mono text-xs">
															{batch.itemStockNo}
														</p>
													</div>
													<div className="flex shrink-0 flex-col items-end gap-1">
														<span
															className={cn(
																"rounded-full px-2 py-0.5 text-[10px] font-semibold",
																CATEGORY_COLORS[batch.itemCategory] ??
																	"dark:bg-muted/65 bg-gray-100 text-gray-600 dark:text-slate-300"
															)}
														>
															{batch.itemCategory}
														</span>
														<span
															className={cn(
																"rounded-full px-2 py-0.5 text-[10px] font-medium",
																STATUS_COLORS[batch.status] ??
																	"dark:bg-muted/65 bg-gray-100 text-gray-600 dark:text-slate-300"
															)}
														>
															{batch.status}
														</span>
													</div>
												</div>

												{/* Grid of details */}
												<div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
													<div>
														<span className="text-muted-foreground">Batch No.</span>
														<p className="mt-0.5 font-mono font-medium">{fmt(batch.batchNo)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Available Qty</span>
														<p className="mt-0.5 font-semibold">
															{fmt(batch.availableQty)} {batch.itemUnit}
														</p>
													</div>
													<div>
														<span className="text-muted-foreground">Unit Cost</span>
														<p className="mt-0.5 font-medium">{fmtPeso(batch.unitCost)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Warehouse</span>
														<p className="mt-0.5 font-medium">{fmt(batch.warehouseLocation)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Acquisition Date</span>
														<p className="mt-0.5">{fmtDate(batch.acquisitionDate)}</p>
													</div>
													<div>
														<span className="text-muted-foreground">Initial Qty</span>
														<p className="mt-0.5">
															{fmt(batch.initialQty)} {batch.itemUnit}
														</p>
													</div>
												</div>

												{/* Depreciation section */}
												{isSemiOrPpe && (
													<div className="bg-muted/50 border-border/50 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border px-3 py-2 text-xs">
														<div>
															<span className="text-muted-foreground">Book Value</span>
															<p className="text-primary mt-0.5 font-semibold">
																{fmtPeso(batch.bookValue)}
															</p>
														</div>
														<div>
															<span className="text-muted-foreground">Acc. Depreciation</span>
															<p className="mt-0.5 font-medium text-rose-600 dark:text-rose-400">
																{fmtPeso(batch.accumulatedDepreciation)}
															</p>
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
