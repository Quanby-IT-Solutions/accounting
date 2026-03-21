import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { Badge } from "@/core/components/ui/badge"
import { CentralizedBarcode } from "@/features/gam/components/centralized-barcode"

import type { IssuedItemWithExpiry } from "../types"
import { formatDate, formatDateTime, getBatchExpiryMeta, riskBadgeClass } from "../utils"

type RowAction = {
	label: string
	onClick: (row: IssuedItemWithExpiry) => void
}

type MyItemsTableProps = {
	rows: IssuedItemWithExpiry[]
	getActions: (row: IssuedItemWithExpiry) => RowAction[]
}

export function MyItemsTable({ rows, getActions }: MyItemsTableProps) {
	return (
		<div className="mt-4 overflow-x-auto">
			<table className="min-w-full divide-y divide-gray-200 text-sm">
				<thead className="bg-gray-50">
					<tr>
						<th className="px-3 py-2 text-left">RIS</th>
						<th className="px-3 py-2 text-left">Item</th>
						<th className="px-3 py-2 text-left">Barcode</th>
						<th className="px-3 py-2 text-right">Qty</th>
						<th className="px-3 py-2 text-left">Issued</th>
						<th className="px-3 py-2 text-left">Batches</th>
						<th className="px-3 py-2 text-left">Expiry</th>
						<th className="px-3 py-2 text-left">Action Needed</th>
						<th className="px-3 py-2 text-left">Status</th>
						<th className="px-3 py-2 text-left">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 && (
						<tr>
							<td colSpan={10} className="px-3 py-8 text-center text-sm text-muted-foreground">
								No issued items found.
							</td>
						</tr>
					)}
					{rows.map(row => {
						const rowActions = getActions(row)
						return (
							<tr key={row.id} className="border-b align-top">
								<td className="px-3 py-2">
									<p className="font-medium">{row.risNo}</p>
									<p className="text-xs text-muted-foreground">{row.officeName}</p>
								</td>
								<td className="px-3 py-2">
									<p className="font-medium">{row.description}</p>
									<p className="text-xs text-muted-foreground">
										{row.stockNo} · {row.category} · {row.unit}
									</p>
								</td>
								<td className="px-3 py-2">
									<CentralizedBarcode value={row.barcode} height={24} width={1} fontSize={10} />
									<p className="mt-1 text-[11px] text-muted-foreground">{row.barcode}</p>
								</td>
								<td className="px-3 py-2 text-right font-medium">{row.issuedQty}</td>
								<td className="px-3 py-2">
									<p>{formatDateTime(row.issuedAt)}</p>
									<p className="text-xs text-muted-foreground">{row.issuedBy}</p>
								</td>
								<td className="px-3 py-2 text-xs">
									{row.batchAllocations.length > 0 ? (
										row.batchAllocations.map((batch, index) => {
											const batchExpiry = getBatchExpiryMeta(batch.expiryDate)
											return (
												<div key={`${row.id}-${index}`} className="mb-1 last:mb-0">
													<p>
														{batch.batchNo} × {batch.qty}
													</p>
													{batch.expiryDate && (
														<p
															className={`text-[11px] ${
																batchExpiry.risk === "Expired"
																	? "text-rose-600"
																	: batchExpiry.risk === "Near Expiry"
																		? "text-amber-600"
																		: "text-slate-500"
															}`}
														>
															exp {formatDate(batch.expiryDate)}
														</p>
													)}
												</div>
											)
										})
									) : (
										<span className="text-muted-foreground">—</span>
									)}
								</td>
								<td className="px-3 py-2">
									<span
										className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${riskBadgeClass(row.expirySummary.risk)}`}
									>
										{row.expirySummary.risk}
									</span>
									<p className="mt-1 text-xs text-muted-foreground">
										{row.expirySummary.nextExpiryDate
											? `Next: ${formatDate(row.expirySummary.nextExpiryDate)}`
											: "No expiry date"}
									</p>
									{row.expirySummary.daysRemaining !== null && (
										<p
											className={`text-xs ${
												row.expirySummary.daysRemaining < 0
													? "text-rose-600"
													: row.expirySummary.daysRemaining <= 30
														? "text-amber-700"
														: "text-emerald-700"
											}`}
										>
											{row.expirySummary.daysRemaining < 0
												? `Expired ${Math.abs(row.expirySummary.daysRemaining)} day(s) ago`
												: `${row.expirySummary.daysRemaining} day(s) remaining`}
										</p>
									)}
								</td>
								<td className="px-3 py-2 text-xs text-slate-700">
									<p>{row.expirySummary.guidance}</p>
									{row.endUserActionStatus && (
										<p className="mt-1 font-medium text-blue-700">
											Request: {row.endUserActionStatus}
										</p>
									)}
									{row.endUserActionAt && (
										<p className="text-[11px] text-muted-foreground">
											{formatDateTime(row.endUserActionAt)}
										</p>
									)}
								</td>
								<td className="px-3 py-2">
									<Badge
										variant={row.status === "Issued" ? "default" : "secondary"}
										className="text-[11px]"
									>
										{row.status}
									</Badge>
								</td>
								<td className="px-3 py-2">
									{rowActions.length > 0 ? (
										<DataTableRowActions row={row} customActions={rowActions} />
									) : (
										<span className="text-xs text-muted-foreground">—</span>
									)}
								</td>
							</tr>
						)
					})}
				</tbody>
			</table>
		</div>
	)
}
