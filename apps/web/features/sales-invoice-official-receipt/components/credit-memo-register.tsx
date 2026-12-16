import { useState, type ReactNode } from "react"
import { Eye } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import type { V1Outputs } from "@/services/orpc/contract-types"
import { SourceDocumentToolbar } from "@/features/accounting-fmis/components/source-document-toolbar"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

export type CreditMemoRecord = V1Outputs["invoiceCredits"]["listCreditMemos"][number]

// A credit memo is created and posted in one step. Older requests can still wait to be posted.
const statusLabels = {
	pending: "Not posted",
	approved: "Not posted",
	rejected: "Rejected",
	posted: "Posted",
} satisfies Record<CreditMemoRecord["approvalStatus"], string>
const statusDots = {
	pending: "bg-muted-foreground/60",
	approved: "bg-muted-foreground/60",
	rejected: "bg-destructive",
	posted: "bg-(--brand-verified)",
} satisfies Record<CreditMemoRecord["approvalStatus"], string>

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" })

export function CreditMemoRegister({
	memos,
	onView,
	onOpenInvoice,
	toolbarAction,
}: {
	memos: CreditMemoRecord[]
	onView: (memo: CreditMemoRecord) => void
	/** Opens the original invoice's credits and refunds. */
	onOpenInvoice: (memo: CreditMemoRecord) => void
	toolbarAction: ReactNode
}) {
	const [search, setSearch] = useState("")
	const term = search.trim().toLowerCase()
	const rows = term
		? memos.filter(memo =>
				[memo.adjustmentDocumentNo, memo.returnNo, memo.originalReceiptNo, memo.customerName]
					.join(" ")
					.toLowerCase()
					.includes(term)
			)
		: memos
	const pagination = useRecordPagination(rows, term)
	const itemLabel = rows.length === 1 ? "credit memo" : "credit memos"

	return (
		<div className="min-w-0 space-y-3">
			<SourceDocumentToolbar
				compact
				id="credit-memo-register-search"
				search={search}
				onSearchChange={setSearch}
				placeholder="Search memo, invoice, or customer"
				countLabel={`${rows.length} ${itemLabel}`}
			>
				{toolbarAction}
			</SourceDocumentToolbar>
			<div className="bg-card min-w-0 overflow-hidden rounded-2xl border">
				<Table
					key={`${pagination.page}:${pagination.pageSize}`}
					aria-label="Credit memo register"
					sizing="natural"
					stackOnSmallScreens
					containerClassName="rounded-none border-0 shadow-none!"
					className="[&_th]:bg-muted/65 min-w-[47rem] [--table-row-border:var(--border)]! [&_td]:px-3 [&_td]:py-2 [&_th]:px-3"
				>
					<TableHeader className="[&_th]:text-muted-foreground! [&_th]:text-xs [&_th]:font-semibold">
						<TableRow className="hover:bg-transparent">
							<TableHead scope="col">Credit Memo No.</TableHead>
							<TableHead scope="col">Customer</TableHead>
							<TableHead scope="col">Original Invoice</TableHead>
							<TableHead scope="col">Memo Date</TableHead>
							<TableHead scope="col">Type</TableHead>
							<TableHead scope="col" className="text-right">
								Total
							</TableHead>
							<TableHead scope="col">Status</TableHead>
							<TableHead scope="col" className="text-right">
								Actions
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{pagination.pageItems.map(memo => {
							const reference = memo.adjustmentDocumentNo || memo.returnNo
							const status = memo.postingStatus === "posted" ? "posted" : memo.approvalStatus
							// An unposted memo has no issue date yet, so the day it was created is shown.
							const memoDate = new Date(status === "posted" ? memo.returnedAt : memo.createdAt)
							return (
								<TableRow
									key={memo.id}
									data-reviewable
									className="data-[reviewable=true]:cursor-pointer"
									onClick={event => {
										const target = event.target as Element
										if (
											!event.currentTarget.contains(target) ||
											target.closest?.(
												"a, button, input, select, textarea, [role=button], [role=menuitem]"
											)
										)
											return
										onView(memo)
									}}
								>
									<TableCell data-label="Credit Memo No.">
										<button
											type="button"
											aria-label={`Open credit memo ${reference}`}
											className="hover:text-primary focus-visible:outline-ring cursor-pointer rounded-sm text-left font-semibold whitespace-nowrap tabular-nums outline-offset-2 hover:underline focus-visible:outline-2"
											onClick={() => onView(memo)}
										>
											{reference}
										</button>
									</TableCell>
									<TableCell data-label="Customer">{memo.customerName || "—"}</TableCell>
									<TableCell data-label="Original Invoice" className="tabular-nums">
										{memo.originalReceiptNo}
									</TableCell>
									<TableCell data-label="Memo Date">
										{Number.isNaN(memoDate.getTime()) ? "—" : date.format(memoDate)}
									</TableCell>
									<TableCell data-label="Type">
										{memo.memoKind === "price_reduction" ? "Price reduction" : "Quantity return"}
									</TableCell>
									<TableCell data-label="Total" className="text-right font-semibold tabular-nums">
										{money.format(Number(memo.returnAmount))}
									</TableCell>
									<TableCell data-label="Status">
										<Badge variant="outline" className="h-auto wrap-normal whitespace-normal">
											<span
												className={`size-1.5 shrink-0 rounded-full ${statusDots[status]}`}
												aria-hidden="true"
											/>
											{statusLabels[status]}
										</Badge>
									</TableCell>
									<TableCell data-label="Actions" className="text-right">
										<RowActionsMenu label={`Actions for ${reference}`}>
											<Button type="button" size="sm" variant="ghost" onClick={() => onView(memo)}>
												<HugeiconsIcon icon={Eye} className="mr-2 size-4" />
												View
											</Button>
											<Button
												type="button"
												size="sm"
												variant="ghost"
												onClick={() => onOpenInvoice(memo)}
											>
												Credits and refunds
											</Button>
										</RowActionsMenu>
									</TableCell>
								</TableRow>
							)
						})}
						{rows.length === 0 ? (
							<TableRow>
								<TableCell colSpan={8} className="text-muted-foreground h-24 text-center">
									{term
										? "No credit memos match your search."
										: "No credit memos in this workspace."}
								</TableCell>
							</TableRow>
						) : null}
					</TableBody>
				</Table>
			</div>
			<RecordPagination {...pagination} itemLabel={itemLabel} />
		</div>
	)
}
