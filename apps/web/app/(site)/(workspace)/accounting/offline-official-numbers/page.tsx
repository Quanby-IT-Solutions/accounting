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
		<section
			className="bg-card min-w-0 overflow-hidden rounded-xl border"
			aria-labelledby="offline-numbers-history-title"
		>
			<header className="flex flex-wrap items-start justify-between gap-3 border-b p-4 sm:p-5">
				<div className="space-y-1">
					<h2 id="offline-numbers-history-title" className="text-lg font-semibold tracking-tight">
						Historical reserved invoice numbers
					</h2>
					<p className="text-muted-foreground max-w-prose text-sm">
						Review reserved blocks and their recorded usage. New web drafts use local OFF draft
						references and receive their official invoice numbers when posted online.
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
			</header>
			{history.isLoading ? (
				<div className="p-4 sm:p-5">
					<DataTableSkeleton columnCount={7} rowCount={5} showPagination={false} />
				</div>
			) : null}
			{history.isError ? (
				<p role="alert" className="text-destructive p-4 text-sm sm:p-5">
					Reserved block history could not be loaded. Try refreshing the history.
				</p>
			) : null}
			{!history.isLoading && !history.isError && blocks.length === 0 ? (
				<p className="text-muted-foreground p-4 text-sm sm:p-5">
					No historical reserved blocks are recorded in this workspace.
				</p>
			) : null}
			{blocks.length > 0 ? (
				<div className="overflow-x-auto">
					<table className="w-full text-left text-sm whitespace-nowrap">
						<thead className="bg-muted/40 text-muted-foreground">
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
									<th key={label} scope="col" className="px-4 py-3 font-medium">
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{blocks.map(block => (
								<tr key={block.id} className="hover:bg-muted/25 border-t">
									<td className="px-4 py-3">{block.id}</td>
									<td className="px-4 py-3 font-medium">{block.deviceId}</td>
									<td className="px-4 py-3">{block.branchCode}</td>
									<td className="px-4 py-3">{block.documentType.replaceAll("_", " ")}</td>
									<td className="px-4 py-3 font-mono tabular-nums">
										{block.startNo}–{block.endNo}
									</td>
									<td className="px-4 py-3 tabular-nums">{block.nextNo}</td>
									<td className="px-4 py-3 tabular-nums">{block.unused}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}
		</section>
	)
}
