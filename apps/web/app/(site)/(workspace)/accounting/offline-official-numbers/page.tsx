"use client"

import { useQuery } from "@tanstack/react-query"

import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { Button } from "@/core/components/ui/button"
import { orpc } from "@/services/orpc/client"

export default function OfflineOfficialNumbersPage() {
	const history = useQuery({
		...orpc.einvoiceFunctional.offlineBlocks.queryOptions(),
		retry: false,
		refetchOnWindowFocus: false,
	})
	const blocks = history.data ?? []
	return (
		<main className="space-y-4 p-4" aria-labelledby="offline-numbers-title">
			<div className="space-y-2">
				<h1 id="offline-numbers-title" className="text-xl font-semibold">
					Historical reserved invoice numbers
				</h1>
				<p className="text-muted-foreground text-sm">
					These reserved blocks are retained as historical records. New offline work uses local OFF
					draft references; the server assigns the official invoice number during synchronization.
				</p>
				<p className="text-muted-foreground text-sm">
					This page cannot reserve or issue numbers. Stored blocks and invoice drafts are preserved.
				</p>
				<p className="text-sm">
					<a className="underline" href="/accounting/offline-reconciliation">
						Open offline invoice reconciliation
					</a>
				</p>
			</div>
			<Button
				type="button"
				variant="outline"
				disabled={history.isFetching}
				onClick={() => void history.refetch()}
			>
				Refresh history
			</Button>
			{history.isLoading ? (
				<DataTableSkeleton columnCount={7} rowCount={5} showPagination={false} />
			) : null}
			{history.isError ? (
				<p role="alert" className="text-destructive text-sm">
					Reserved block history could not be loaded. Stored blocks remain preserved.
				</p>
			) : null}
			{!history.isLoading && !history.isError && blocks.length === 0 ? (
				<p className="text-muted-foreground rounded-md border p-4 text-sm">
					No historical reserved blocks are recorded for this company.
				</p>
			) : null}
			{blocks.length > 0 ? (
				<div className="overflow-x-auto rounded-md border">
					<table className="w-full text-left text-sm">
						<thead className="bg-muted/40">
							<tr>
								{[
									"Block",
									"Device",
									"Branch",
									"Document type",
									"Reserved range",
									"Recorded cursor",
									"Recorded unused",
								].map(label => (
									<th key={label} className="px-3 py-2 font-medium">
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{blocks.map(block => (
								<tr key={block.id} className="border-t">
									<td className="px-3 py-2">{block.id}</td>
									<td className="px-3 py-2">{block.deviceId}</td>
									<td className="px-3 py-2">{block.branchCode}</td>
									<td className="px-3 py-2">{block.documentType}</td>
									<td className="px-3 py-2">
										{block.startNo}–{block.endNo}
									</td>
									<td className="px-3 py-2">{block.nextNo}</td>
									<td className="px-3 py-2">{block.unused}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}
		</main>
	)
}
