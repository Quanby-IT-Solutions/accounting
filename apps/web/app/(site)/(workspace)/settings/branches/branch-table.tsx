import { Cancel01Icon, Edit02Icon, ListSettingIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { LinkButton } from "@/core/components/ui/link-button"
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

type BranchRequestRow = NonNullable<BranchDirectory["requests"]>[number]

type BranchTableProps = Pick<BranchDirectory, "branches" | "series" | "canWrite"> & {
	/** The company's invoice number length. */
	digits?: number
	approvalRequired?: boolean
	requests?: BranchRequestRow[]
	onEditBranch: (branchId: number) => void
	onManageSeries: (branchId: number, documentType?: InvoiceType) => void
}

function requestStatus(request: BranchRequestRow) {
	if (request.status === "changes_requested")
		return <Badge variant="destructive">Corrections needed</Badge>
	return (
		<Badge variant="outline">{request.type === "new" ? "For review" : "Change for review"}</Badge>
	)
}

function requestActions(request: BranchRequestRow) {
	const returned = request.status === "changes_requested"
	return (
		<>
			<LinkButton
				href={`/settings/branches/request?id=${request.id}`}
				variant="ghost"
				size="sm"
				aria-label={`${returned ? "Correct" : "Edit"} the request for ${request.details.name}`}
			>
				<HugeiconsIcon icon={Edit02Icon} aria-hidden="true" />
				{returned ? "Correct and send again" : "Edit request"}
			</LinkButton>
			<LinkButton
				// The layout asks for confirmation.
				href={`/settings/branches?cancel=${request.id}`}
				variant="ghost"
				size="sm"
				aria-label={`Cancel the request for ${request.details.name}`}
			>
				<HugeiconsIcon icon={Cancel01Icon} aria-hidden="true" />
				Cancel request
			</LinkButton>
		</>
	)
}

export function BranchTable({
	branches,
	series,
	canWrite,
	digits,
	approvalRequired,
	requests = [],
	onEditBranch,
	onManageSeries,
}: BranchTableProps) {
	const printed = (value: number) => (digits ? String(value).padStart(digits, "0") : value)
	// Requests follow the main branch, so a long list never hides them.
	const added = requests.filter(request => request.type === "new")
	const records = [
		...branches.filter(branch => branch.isHeadOffice),
		...added,
		...branches.filter(branch => !branch.isHeadOffice),
	]
	const pagination = useRecordPagination(records, "branches")

	return (
		<div>
			<Table
				key={`${pagination.page}:${pagination.pageSize}`}
				aria-label="Branch registrations and invoice numbering"
				stackOnSmallScreens
			>
				<colgroup>
					<col className="w-[13%]" />
					<col className="w-[15%]" />
					<col className="w-[9%]" />
					<col className="w-[12%]" />
					<col className="w-[13%]" />
					<col className="w-[13%]" />
					<col className="w-[14%]" />
					<col className="w-[11%]" />
				</colgroup>
				<TableHeader className="bg-muted/40">
					<TableRow className="hover:bg-transparent">
						<TableHead scope="col" className="px-4">
							Branch
						</TableHead>
						<TableHead scope="col">Registration</TableHead>
						<TableHead scope="col">Status</TableHead>
						<TableHead scope="col">Invoice series</TableHead>
						<TableHead scope="col" className="text-right">
							Last issued
						</TableHead>
						<TableHead scope="col" className="text-right">
							Next unused
						</TableHead>
						<TableHead scope="col" className="text-right">
							Last allowed
						</TableHead>
						<TableHead scope="col" className="px-4 text-right">
							Actions
						</TableHead>
					</TableRow>
				</TableHeader>
				{records.length === 0 ? (
					<TableBody>
						<TableRow className="border-0 hover:bg-transparent">
							<TableCell colSpan={8} className="text-muted-foreground px-4 py-8 text-center">
								Your main branch appears here once the Company Profile has a registered address.
							</TableCell>
						</TableRow>
					</TableBody>
				) : null}
				{pagination.pageItems.map(branch => {
					if ("details" in branch)
						return (
							<TableBody key={branch.id} className="border-b last:border-b-0">
								<TableRow className="last:border-b-0">
									<TableCell data-label="Branch" className="px-4 py-3 align-top">
										<div>
											<p className="font-medium">{branch.details.name}</p>
											<p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
												{branch.details.code}
											</p>
										</div>
									</TableCell>
									<TableCell data-label="Registration" className="py-3 align-top">
										<div>
											<p>{branch.details.address}</p>
											<p className="text-muted-foreground mt-1 text-xs tabular-nums">
												TIN branch {branch.details.tinBranchSuffix}
											</p>
										</div>
									</TableCell>
									<TableCell data-label="Status" className="py-3 align-top">
										{requestStatus(branch)}
									</TableCell>
									<TableCell
										colSpan={4}
										data-label="Invoice series"
										className="text-muted-foreground py-3 align-top"
									>
										Available after approval
									</TableCell>
									<TableCell data-label="Actions" className="py-3 pr-4 text-right align-top">
										<RowActionsMenu label={`Actions for ${branch.details.name}`}>
											{requestActions(branch)}
										</RowActionsMenu>
									</TableCell>
								</TableRow>
							</TableBody>
						)
					const change = requests.find(request => request.branchId === branch.id)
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
														{branch.isHeadOffice ? " · Main branch" : null}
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
											<TableCell
												rowSpan={rows.length}
												data-label="Status"
												className="py-3 align-top"
											>
												<div className="flex flex-col items-start gap-1.5">
													<Badge variant={branch.isActive === false ? "outline" : "secondary"}>
														{branch.isActive === false ? "Inactive" : "Active"}
													</Badge>
													{change ? requestStatus(change) : null}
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
											<TableCell
												data-label="Last issued"
												className="text-right whitespace-nowrap tabular-nums"
											>
												{row.lastIssued === null || row.lastIssued === undefined
													? "—"
													: printed(row.lastIssued)}
											</TableCell>
											<TableCell
												data-label="Next unused"
												className="text-right whitespace-nowrap tabular-nums"
											>
												{row.nextNo > row.endNo ? (
													<Badge variant="destructive">Exhausted</Badge>
												) : (
													printed(row.nextNo)
												)}
											</TableCell>
											<TableCell
												data-label="Last allowed"
												className="text-right whitespace-nowrap tabular-nums"
											>
												<div>
													{printed(row.endNo)}
													<p className="text-muted-foreground text-xs">
														from {printed(row.startNo)}
													</p>
												</div>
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
												{change ? (
													requestActions(change)
												) : canWrite && approvalRequired && !branch.isHeadOffice ? (
													<LinkButton
														href={`/settings/branches/request?branch=${branch.id}`}
														variant="ghost"
														size="sm"
														aria-label={`Request a change to ${branch.name}`}
													>
														<HugeiconsIcon icon={Edit02Icon} aria-hidden="true" />
														Request a change
													</LinkButton>
												) : canWrite ? (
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
