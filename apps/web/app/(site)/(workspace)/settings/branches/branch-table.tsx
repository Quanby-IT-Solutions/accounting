import { Edit02Icon, ListSettingIcon } from "@hugeicons/core-free-icons"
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
import type { OrpcClient } from "@/services/orpc/client"

import {
	RecordPagination,
	useRecordPagination,
} from "../../accounting/components/record-pagination"

type BranchDirectory = Awaited<ReturnType<OrpcClient["einvoiceFunctional"]["branchDirectory"]>>

const INVOICE_TYPES = ["sales_invoice", "service_invoice", "commercial_invoice"] as const
type InvoiceType = (typeof INVOICE_TYPES)[number]

type BranchTableProps = Pick<BranchDirectory, "branches" | "series" | "canWrite"> & {
	onEditBranch: (branchId: number) => void
	onManageSeries: (branchId: number, documentType?: InvoiceType) => void
}

export function BranchTable({
	branches,
	series,
	canWrite,
	onEditBranch,
	onManageSeries,
}: BranchTableProps) {
	const pagination = useRecordPagination(branches, "branches")

	return (
		<div>
			<Table
				key={`${pagination.page}:${pagination.pageSize}`}
				aria-label="Branch registrations and invoice numbering"
				stackOnSmallScreens
			>
				<colgroup>
					<col className="w-[16%]" />
					<col className="w-[20%]" />
					<col className="w-[16%]" />
					<col className="w-[11%]" />
					<col className="w-[11%]" />
					<col className="w-[18%]" />
					<col className="w-[8%]" />
				</colgroup>
				<TableHeader className="bg-muted/40">
					<TableRow className="hover:bg-transparent">
						<TableHead scope="col" className="px-4">
							Branch
						</TableHead>
						<TableHead scope="col">Registration</TableHead>
						<TableHead scope="col">Invoice series</TableHead>
						<TableHead scope="col" className="text-right">
							Last issued
						</TableHead>
						<TableHead scope="col" className="text-right">
							Next unused
						</TableHead>
						<TableHead scope="col" className="text-right">
							Approved range
						</TableHead>
						<TableHead scope="col" className="px-4 text-right">
							Actions
						</TableHead>
					</TableRow>
				</TableHeader>
				{branches.length === 0 ? (
					<TableBody>
						<TableRow className="border-0 hover:bg-transparent">
							<TableCell colSpan={7} className="text-muted-foreground px-4 py-8 text-center">
								No branches are saved yet.
							</TableCell>
						</TableRow>
					</TableBody>
				) : null}
				{pagination.pageItems.map(branch => {
					const branchSeries = series.filter(
						row =>
							row.branchCode === branch.code &&
							row.source === (branch.isHeadOffice ? "company" : "branch")
					)
					const initialType = INVOICE_TYPES.find(type =>
						branchSeries.some(row => row.documentType === type)
					)
					const rows = branchSeries.length > 0 ? branchSeries : [undefined]
					const manageLabel = canWrite && !branch.isHeadOffice ? "Manage series" : "View series"
					return (
						<TableBody key={branch.id} className="border-b last:border-b-0">
							{rows.map((row, index) => (
								<TableRow
									key={row ? `${row.source}-${row.id}` : "empty"}
									className="last:border-b-0"
								>
									{index === 0 ? (
										<>
											<TableCell
												rowSpan={rows.length}
												data-label="Branch"
												className="px-4 py-3 align-top"
											>
												<div>
													<p className="font-medium">{branch.name}</p>
													<p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
														{branch.code}
													</p>
												</div>
											</TableCell>
											<TableCell
												rowSpan={rows.length}
												data-label="Registration"
												className="py-3 align-top"
											>
												<div>
													<p>{branch.address || "No registered address"}</p>
													<p className="text-muted-foreground mt-1 text-xs tabular-nums">
														TIN branch {branch.tinBranchSuffix || "—"}
													</p>
												</div>
											</TableCell>
										</>
									) : null}
									{row ? (
										<>
											<TableCell data-label="Invoice series" className="py-3">
												<div>
													<p className="font-medium capitalize">
														{row.documentType.replaceAll("_", " ")}
													</p>
													{row.prefix ? (
														<p className="text-muted-foreground text-xs">Prefix {row.prefix}</p>
													) : null}
													{row.ptuNo ? (
														<p className="text-muted-foreground text-xs">PTU {row.ptuNo}</p>
													) : null}
												</div>
											</TableCell>
											<TableCell data-label="Last issued" className="text-right tabular-nums">
												{row.lastIssued ?? "—"}
											</TableCell>
											<TableCell data-label="Next unused" className="text-right tabular-nums">
												{row.nextNo > row.endNo ? (
													<Badge variant="destructive">Exhausted</Badge>
												) : (
													row.nextNo
												)}
											</TableCell>
											<TableCell data-label="Approved range" className="text-right">
												<span className="tabular-nums">
													{row.startNo}–<wbr />
													{row.endNo}
												</span>
											</TableCell>
										</>
									) : (
										<TableCell
											colSpan={4}
											data-label="Invoice series"
											className="text-muted-foreground py-3 align-top"
										>
											No invoice series configured.
										</TableCell>
									)}
									{index === 0 ? (
										<TableCell
											rowSpan={rows.length}
											data-label="Actions"
											className="py-3 pr-4 text-right align-top"
										>
											<RowActionsMenu label={`Actions for ${branch.name}`}>
												{canWrite ? (
													<Button
														type="button"
														variant="ghost"
														size="sm"
														aria-label={`Edit branch ${branch.name}`}
														onClick={() => onEditBranch(branch.id)}
													>
														<HugeiconsIcon icon={Edit02Icon} aria-hidden="true" />
														Edit branch
													</Button>
												) : null}
												<Button
													type="button"
													variant="ghost"
													size="sm"
													aria-label={`${manageLabel} for ${branch.name}`}
													onClick={() => onManageSeries(branch.id, initialType)}
												>
													<HugeiconsIcon icon={ListSettingIcon} aria-hidden="true" />
													{manageLabel}
												</Button>
											</RowActionsMenu>
										</TableCell>
									) : null}
								</TableRow>
							))}
						</TableBody>
					)
				})}
			</Table>
			<RecordPagination
				{...pagination}
				itemLabel={pagination.totalItems === 1 ? "branch" : "branches"}
			/>
		</div>
	)
}
