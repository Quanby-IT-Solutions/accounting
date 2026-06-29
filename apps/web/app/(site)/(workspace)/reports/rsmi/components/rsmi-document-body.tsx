import { Delete01Icon, PencilEdit01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/core/components/ui/tooltip"

import type { RsmiLine, RsmiRecapLine } from "./rsmi-types"
import { formatCurrency, formatDate } from "./rsmi-utils"

type RsmiDocumentBodyProps = {
	entityName: string
	fundCluster: string
	serialNo: string
	reportDate: string
	supplyCustodianName?: string
	accountingStaffName?: string
	lines: RsmiLine[]
	recapitulation: RsmiRecapLine[]
	onEditLine?: (lineId: string) => void
	onRemoveLine?: (lineId: string) => void
}

export function RsmiDocumentBody({
	entityName,
	fundCluster,
	serialNo,
	reportDate,
	supplyCustodianName,
	accountingStaffName,
	lines,
	recapitulation,
	onEditLine,
	onRemoveLine,
}: RsmiDocumentBodyProps) {
	const isEditable = Boolean(onEditLine && onRemoveLine)

	return (
		<div className="bg-background aspect-[1/1.41] w-full overflow-y-auto rounded border p-8 shadow-sm">
			<div className="text-center">
				<h2 className="text-2xl font-bold tracking-widest text-slate-800 uppercase">RSMI</h2>
				<p className="text-muted-foreground mt-1 text-xs">
					REPORT OF SUPPLIES AND MATERIALS ISSUED
				</p>
			</div>

			<div className="mt-8 grid grid-cols-2 gap-4 text-[10px]">
				<div className="space-y-1">
					<p>
						<span className="font-semibold uppercase">Entity Name:</span> {entityName || "-"}
					</p>
					<p>
						<span className="font-semibold uppercase">Fund Cluster:</span> {fundCluster || "-"}
					</p>
				</div>
				<div className="space-y-1 text-right text-slate-700">
					<p>
						<span className="font-semibold uppercase">Serial No:</span> {serialNo || "-"}
					</p>
					<p>
						<span className="font-semibold uppercase">Date:</span> {formatDate(reportDate)}
					</p>
				</div>
			</div>

			<div className="mt-6 rounded-sm border border-slate-300">
				<table className="w-full border-collapse text-[8px] text-slate-700">
					<thead>
						<tr className="bg-muted border-b border-slate-300 text-slate-600 uppercase">
							<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold">
								RIS NO.
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold">
								RCC
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 font-bold">
								STOCK NO.
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 text-left font-bold">
								ITEM
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 text-left font-bold">
								UNIT
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 text-right font-bold">
								QTY ISSUED
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 text-right font-bold">
								UNIT COST
							</th>
							<th rowSpan={2} className="border-r border-slate-300 p-1 text-right font-bold">
								AMOUNT
							</th>
							<th colSpan={5} className="border-b border-slate-300 p-1 text-center font-bold">
								RECAPITULATION
							</th>
						</tr>
						<tr className="bg-muted border-b border-slate-300 text-slate-600 uppercase">
							<th className="border-r border-slate-300 p-1 font-bold">STOCK NO.</th>
							<th className="border-r border-slate-300 p-1 text-right font-bold">QTY</th>
							<th className="border-r border-slate-300 p-1 text-right font-bold">UNIT COST</th>
							<th className="border-r border-slate-300 p-1 text-right font-bold">TOTAL COST</th>
							<th className="p-1 text-right font-bold">UACS</th>
						</tr>
					</thead>
					<tbody>
						{lines.map((line, idx) => {
							const recap = recapitulation.find(r => r.lineId === line.id) || recapitulation[idx]
							return (
								<tr
									key={line.id}
									className="group hover:bg-muted border-b border-slate-300 transition-colors"
								>
									<td
										className={`border-r border-slate-300 p-1 ${isEditable ? "relative pr-16" : ""}`}
									>
										{isEditable && (
											<div className="bg-background/95 pointer-events-none absolute top-1/2 right-1 z-10 flex -translate-y-1/2 items-center gap-1 rounded-md px-1 py-0.5 opacity-0 shadow-sm ring-1 ring-slate-200 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
												<TooltipProvider>
													<Tooltip>
														<TooltipTrigger
															onClick={() => onEditLine?.(line.id)}
															className="bg-background hover:bg-muted flex size-7 items-center justify-center rounded-full border border-slate-200 text-slate-700 shadow-sm transition-all hover:text-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none"
														>
															<HugeiconsIcon icon={PencilEdit01Icon} className="size-3.5" />
														</TooltipTrigger>
														<TooltipContent side="left">Edit this item</TooltipContent>
													</Tooltip>
													<Tooltip>
														<TooltipTrigger
															onClick={() => onRemoveLine?.(line.id)}
															className="bg-background hover:bg-muted flex size-7 items-center justify-center rounded-full border border-slate-200 text-slate-700 shadow-sm transition-all hover:text-red-600 focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:outline-none"
														>
															<HugeiconsIcon icon={Delete01Icon} className="size-3.5" />
														</TooltipTrigger>
														<TooltipContent side="left">Remove this item</TooltipContent>
													</Tooltip>
												</TooltipProvider>
											</div>
										)}
										{line.risNo}
									</td>
									<td className="border-r border-slate-300 p-1">{line.responsibilityCenterCode}</td>
									<td className="border-r border-slate-300 p-1">{line.stockNo}</td>
									<td className="border-r border-slate-300 p-1">{line.item}</td>
									<td className="border-r border-slate-300 p-1">{line.unit}</td>
									<td className="border-r border-slate-300 p-1 text-right">
										{line.quantityIssued}
									</td>
									<td className="border-r border-slate-300 p-1 text-right">
										{formatCurrency(line.unitCost)}
									</td>
									<td className="border-r border-slate-300 p-1 text-right">
										{formatCurrency(line.amount)}
									</td>
									{recap ? (
										<>
											<td className="border-r border-slate-300 p-1">{recap.stockNo}</td>
											<td className="border-r border-slate-300 p-1 text-right">{recap.quantity}</td>
											<td className="border-r border-slate-300 p-1 text-right">
												{formatCurrency(recap.unitCost)}
											</td>
											<td className="border-r border-slate-300 p-1 text-right">
												{formatCurrency(recap.totalCost)}
											</td>
											<td className="p-1 text-right">{recap.uacsCode}</td>
										</>
									) : (
										<>
											<td className="border-r border-slate-300 p-1" />
											<td className="border-r border-slate-300 p-1" />
											<td className="border-r border-slate-300 p-1" />
											<td className="border-r border-slate-300 p-1" />
											<td className="p-1" />
										</>
									)}
								</tr>
							)
						})}
						{lines.length === 0 && (
							<tr>
								<td colSpan={13} className="p-4 text-center text-slate-400 italic">
									No items
								</td>
							</tr>
						)}
					</tbody>
					<tfoot>
						<tr>
							<td colSpan={13} className="border-t border-slate-300 px-3 py-4">
								<div className="grid grid-cols-2 gap-8 text-[10px] text-slate-700">
									<div className="text-center">
										<p className="mb-5">
											I hereby certify to the correctness of the above information.
										</p>
										<p className="min-h-4 font-semibold uppercase">{supplyCustodianName || "-"}</p>
										<p className="mt-2 border-t border-slate-400 pt-1 uppercase">
											Signature over Printed Name of Supply and/or Property Custodian
										</p>
									</div>
									<div className="text-center">
										<p className="mb-5">Posted by:</p>
										<p className="min-h-4 font-semibold uppercase">{accountingStaffName || "-"}</p>
										<p className="mt-2 border-t border-slate-400 pt-1 uppercase">
											Signature over Printed Name of Designated Accounting Staff
										</p>
									</div>
								</div>
							</td>
						</tr>
					</tfoot>
				</table>
			</div>
		</div>
	)
}
