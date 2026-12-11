import { useState, type ReactNode } from "react"
import { SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import type { V1Outputs } from "@/services/orpc/contract-types"
import {
	RecordPagination,
	useRecordPagination,
} from "@/app/(site)/(workspace)/accounting/components/record-pagination"

import styles from "./credit-memo-workspace.module.css"

export type CreditMemoRecord = V1Outputs["invoiceCredits"]["listCreditMemos"][number]

const statusLabels = {
	pending: "Pending approval",
	approved: "Approved",
	rejected: "Rejected",
	posted: "Posted",
} satisfies Record<CreditMemoRecord["approvalStatus"], string>

const money = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" })
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" })

export function CreditMemoRegister({
	memos,
	onOpenInvoice,
	toolbarAction,
}: {
	memos: CreditMemoRecord[]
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

	return (
		<div className="min-w-0">
			<div className={styles.registerToolbar}>
				<div className={styles.registerSearch}>
					<HugeiconsIcon icon={SearchIcon} aria-hidden="true" />
					<Input
						type="search"
						value={search}
						onChange={event => setSearch(event.target.value)}
						placeholder="Memo, invoice, or customer"
						aria-label="Search credit memos"
					/>
				</div>
				{toolbarAction}
			</div>
			<Table
				key={`${pagination.page}:${pagination.pageSize}`}
				aria-label="Credit memo register"
				className={styles.registerTable}
				containerClassName={styles.registerViewport}
				sizing="natural"
				stackOnSmallScreens
			>
				<TableHeader>
					<TableRow>
						<TableHead scope="col" className="pl-4">
							Memo reference
						</TableHead>
						<TableHead scope="col">Original invoice</TableHead>
						<TableHead scope="col">Customer</TableHead>
						<TableHead scope="col">Requested</TableHead>
						<TableHead scope="col">Type</TableHead>
						<TableHead scope="col" className="text-right">
							Credit amount
						</TableHead>
						<TableHead scope="col">Status</TableHead>
						<TableHead scope="col" className="pr-4 text-right">
							Actions
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{pagination.pageItems.map(memo => {
						const reference = memo.adjustmentDocumentNo || memo.returnNo
						const requestedAt = new Date(memo.createdAt)
						const status = memo.postingStatus === "posted" ? "posted" : memo.approvalStatus
						return (
							<TableRow key={memo.id}>
								<TableCell data-label="Memo reference" className="pl-4 font-medium">
									{reference}
								</TableCell>
								<TableCell data-label="Original invoice">{memo.originalReceiptNo}</TableCell>
								<TableCell data-label="Customer">{memo.customerName || "—"}</TableCell>
								<TableCell data-label="Requested">
									{Number.isNaN(requestedAt.getTime()) ? "—" : date.format(requestedAt)}
								</TableCell>
								<TableCell data-label="Type">
									{memo.memoKind === "price_reduction" ? "Price reduction" : "Quantity return"}
								</TableCell>
								<TableCell data-label="Credit amount" className="text-right tabular-nums">
									{money.format(Number(memo.returnAmount))}
								</TableCell>
								<TableCell data-label="Status">
									<span className={styles.status} data-status={status}>
										{statusLabels[status]}
									</span>
								</TableCell>
								<TableCell data-label="Actions" className="pr-4 text-right">
									<Button
										type="button"
										size="sm"
										variant="outline"
										className="justify-self-start"
										aria-label={`Open original invoice for ${reference}`}
										onClick={() => onOpenInvoice(memo)}
									>
										Open invoice
									</Button>
								</TableCell>
							</TableRow>
						)
					})}
					{rows.length === 0 ? (
						<TableRow>
							<TableCell colSpan={8} className="text-muted-foreground py-8 text-center">
								{term ? "No credit memos match your search." : "No credit memos in this workspace."}
							</TableCell>
						</TableRow>
					) : null}
				</TableBody>
			</Table>
			<RecordPagination
				{...pagination}
				itemLabel={rows.length === 1 ? "credit memo" : "credit memos"}
			/>
		</div>
	)
}
