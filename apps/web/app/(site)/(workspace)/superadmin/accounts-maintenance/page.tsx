"use client"

import { useMemo, useState } from "react"
import { BookOpen, Building, ClipboardList, NoteIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Input } from "@/core/components/ui/input"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	useAccountsMaintenanceChartAccountsQuery,
	useAccountsMaintenanceCostCentersQuery,
	useAccountsMaintenanceFiscalYearsQuery,
	useAccountsMaintenanceFundSourcesQuery,
	useCreateAccountsMaintenanceChartAccountMutation,
	useCreateAccountsMaintenanceCostCenterMutation,
	useCreateAccountsMaintenanceFiscalYearMutation,
	useCreateAccountsMaintenanceFundSourceMutation,
	useDeactivateAccountsMaintenanceChartAccountMutation,
	useDeactivateAccountsMaintenanceFiscalYearMutation,
	useDeactivateAccountsMaintenanceFundSourceMutation,
	useDeleteAccountsMaintenanceCostCenterMutation,
	useUpdateAccountsMaintenanceChartAccountMutation,
	useUpdateAccountsMaintenanceCostCenterMutation,
	useUpdateAccountsMaintenanceFiscalYearMutation,
	useUpdateAccountsMaintenanceFundSourceMutation,
	type AccountsMaintenanceChartAccount,
	type AccountsMaintenanceCostCenter,
	type AccountsMaintenanceFiscalYear,
	type AccountsMaintenanceFundSource,
} from "@/features/governance/api/use-accounts-maintenance"

const CHART_ACCOUNT_CLASSIFICATIONS = [
	"Asset",
	"Liability",
	"Equity",
	"Revenue",
	"Expense",
	"Other",
] as const

type ChartAccountFormState = {
	id: number | null
	accountCode: string
	title: string
	classification: (typeof CHART_ACCOUNT_CLASSIFICATIONS)[number]
	isActive: boolean
}

type CostCenterFormState = {
	originalId: string | null
	id: string
	name: string
	code: string
}

type FiscalYearFormState = {
	originalYear: string | null
	year: string
	label: string
	sortOrder: string
	isActive: boolean
}

type FundSourceFormState = {
	id: number | null
	code: string
	name: string
	description: string
	isActive: boolean
}

function getErrorMessage(error: unknown) {
	if (error instanceof Error && error.message.trim().length > 0) return error.message
	return "Something went sideways while saving your governance changes."
}

function formatDateTime(value: string) {
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value
	return date.toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function getStatusBadgeClass(isActive: boolean) {
	return isActive
		? "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
		: "bg-slate-200 dark:bg-muted text-slate-700 dark:text-slate-300"
}

function SectionCard({
	title,
	description,
	children,
}: {
	title: string
	description: string
	children: React.ReactNode
}) {
	return (
		<div className="bg-background rounded-xl border p-4 shadow-sm">
			<div className="mb-4 space-y-1">
				<h3 className="dark:text-foreground text-base font-semibold text-slate-900">{title}</h3>
				<p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>
			</div>
			{children}
		</div>
	)
}

function buildEmptyChartAccountForm(): ChartAccountFormState {
	return {
		id: null,
		accountCode: "",
		title: "",
		classification: "Asset",
		isActive: true,
	}
}

function buildEmptyCostCenterForm(): CostCenterFormState {
	return {
		originalId: null,
		id: "",
		name: "",
		code: "",
	}
}

function buildEmptyFiscalYearForm(): FiscalYearFormState {
	return {
		originalYear: null,
		year: String(new Date().getFullYear()),
		label: "",
		sortOrder: String(new Date().getFullYear()),
		isActive: true,
	}
}

function buildEmptyFundSourceForm(): FundSourceFormState {
	return {
		id: null,
		code: "",
		name: "",
		description: "",
		isActive: true,
	}
}

function ChartAccountsTable({
	rows,
	onEdit,
	onDeactivate,
}: {
	rows: AccountsMaintenanceChartAccount[]
	onEdit: (row: AccountsMaintenanceChartAccount) => void
	onDeactivate: (row: AccountsMaintenanceChartAccount) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="min-w-full border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Code</th>
						<th className="px-4 py-3">Title</th>
						<th className="px-4 py-3">Classification</th>
						<th className="px-4 py-3">Status</th>
						<th className="px-4 py-3">Updated</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center text-sm">
								No chart accounts match the current filters.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b text-sm">
								<td className="px-4 py-3 font-mono text-xs">{row.accountCode}</td>
								<td className="px-4 py-3 font-medium">{row.title}</td>
								<td className="px-4 py-3">{row.classification ?? "—"}</td>
								<td className="px-4 py-3">
									<Badge className={getStatusBadgeClass(row.isActive)}>
										{row.isActive ? "Active" : "Inactive"}
									</Badge>
								</td>
								<td className="text-muted-foreground px-4 py-3">{formatDateTime(row.updatedAt)}</td>
								<td className="px-4 py-3 text-center">
									<DataTableRowActions
										row={row}
										onEdit={onEdit}
										customActions={
											row.isActive ? [{ label: "Deactivate", onClick: onDeactivate }] : []
										}
									/>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}

function CostCentersTable({
	rows,
	onEdit,
	onDelete,
}: {
	rows: AccountsMaintenanceCostCenter[]
	onEdit: (row: AccountsMaintenanceCostCenter) => void
	onDelete: (row: AccountsMaintenanceCostCenter) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="min-w-full border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Name</th>
						<th className="px-4 py-3">ID</th>
						<th className="px-4 py-3">Code</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={4} className="text-muted-foreground px-4 py-8 text-center text-sm">
								No cost centers found.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b text-sm">
								<td className="px-4 py-3 font-medium">{row.name}</td>
								<td className="px-4 py-3">{row.id}</td>
								<td className="px-4 py-3">{row.code ?? "—"}</td>
								<td className="px-4 py-3 text-center">
									<DataTableRowActions row={row} onEdit={onEdit} onDelete={onDelete} />
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}

function FiscalYearsTable({
	rows,
	onEdit,
	onDeactivate,
}: {
	rows: AccountsMaintenanceFiscalYear[]
	onEdit: (row: AccountsMaintenanceFiscalYear) => void
	onDeactivate: (row: AccountsMaintenanceFiscalYear) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="min-w-full border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Year</th>
						<th className="px-4 py-3">Label</th>
						<th className="px-4 py-3">Sort Order</th>
						<th className="px-4 py-3">Status</th>
						<th className="px-4 py-3">Updated</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center text-sm">
								No fiscal years found.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.year} className="hover:bg-muted/30 border-b text-sm">
								<td className="px-4 py-3 font-medium">{row.year}</td>
								<td className="px-4 py-3">{row.label}</td>
								<td className="px-4 py-3">{row.sortOrder}</td>
								<td className="px-4 py-3">
									<Badge className={getStatusBadgeClass(row.isActive)}>
										{row.isActive ? "Active" : "Inactive"}
									</Badge>
								</td>
								<td className="text-muted-foreground px-4 py-3">{formatDateTime(row.updatedAt)}</td>
								<td className="px-4 py-3 text-center">
									<DataTableRowActions
										row={row}
										onEdit={onEdit}
										customActions={
											row.isActive ? [{ label: "Deactivate", onClick: onDeactivate }] : []
										}
									/>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}

function FundSourcesTable({
	rows,
	onEdit,
	onDeactivate,
}: {
	rows: AccountsMaintenanceFundSource[]
	onEdit: (row: AccountsMaintenanceFundSource) => void
	onDeactivate: (row: AccountsMaintenanceFundSource) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="min-w-full border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Code</th>
						<th className="px-4 py-3">Name</th>
						<th className="px-4 py-3">Description</th>
						<th className="px-4 py-3">Status</th>
						<th className="px-4 py-3">Updated</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center text-sm">
								No fund sources found.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b text-sm">
								<td className="px-4 py-3 font-mono text-xs">{row.code}</td>
								<td className="px-4 py-3 font-medium">{row.name}</td>
								<td className="px-4 py-3">{row.description ?? "—"}</td>
								<td className="px-4 py-3">
									<Badge className={getStatusBadgeClass(row.isActive)}>
										{row.isActive ? "Active" : "Inactive"}
									</Badge>
								</td>
								<td className="text-muted-foreground px-4 py-3">{formatDateTime(row.updatedAt)}</td>
								<td className="px-4 py-3 text-center">
									<DataTableRowActions
										row={row}
										onEdit={onEdit}
										customActions={
											row.isActive ? [{ label: "Deactivate", onClick: onDeactivate }] : []
										}
									/>
								</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}

export default function AccountsMaintenancePage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canManageAccountsMaintenance = canAccessAnyCapability(currentRole, [
		"module.accounting.accounts-maintenance" as AppCapability,
	])
	const queryEnabled = !isSessionLoading && canManageAccountsMaintenance

	const [activeTab, setActiveTab] = useState<
		"chart-accounts" | "cost-centers" | "fiscal-years" | "fund-sources"
	>("chart-accounts")
	const [chartSearch, setChartSearch] = useState("")
	const [chartClassificationFilter, setChartClassificationFilter] = useState("All")
	const [chartActivityFilter, setChartActivityFilter] = useState<"all" | "active" | "inactive">(
		"all"
	)
	const [costCenterSearch, setCostCenterSearch] = useState("")
	const [fiscalYearSearch, setFiscalYearSearch] = useState("")
	const [fundSourceSearch, setFundSourceSearch] = useState("")

	const [chartAccountForm, setChartAccountForm] = useState<ChartAccountFormState>(
		buildEmptyChartAccountForm()
	)
	const [costCenterForm, setCostCenterForm] = useState<CostCenterFormState>(
		buildEmptyCostCenterForm()
	)
	const [fiscalYearForm, setFiscalYearForm] = useState<FiscalYearFormState>(
		buildEmptyFiscalYearForm()
	)
	const [fundSourceForm, setFundSourceForm] = useState<FundSourceFormState>(
		buildEmptyFundSourceForm()
	)

	const chartAccountsQuery = useAccountsMaintenanceChartAccountsQuery(undefined, queryEnabled)
	const costCentersQuery = useAccountsMaintenanceCostCentersQuery(undefined, queryEnabled)
	const fiscalYearsQuery = useAccountsMaintenanceFiscalYearsQuery(undefined, queryEnabled)
	const fundSourcesQuery = useAccountsMaintenanceFundSourcesQuery(undefined, queryEnabled)

	const createChartAccountMutation = useCreateAccountsMaintenanceChartAccountMutation()
	const updateChartAccountMutation = useUpdateAccountsMaintenanceChartAccountMutation()
	const deactivateChartAccountMutation = useDeactivateAccountsMaintenanceChartAccountMutation()

	const createCostCenterMutation = useCreateAccountsMaintenanceCostCenterMutation()
	const updateCostCenterMutation = useUpdateAccountsMaintenanceCostCenterMutation()
	const deleteCostCenterMutation = useDeleteAccountsMaintenanceCostCenterMutation()

	const createFiscalYearMutation = useCreateAccountsMaintenanceFiscalYearMutation()
	const updateFiscalYearMutation = useUpdateAccountsMaintenanceFiscalYearMutation()
	const deactivateFiscalYearMutation = useDeactivateAccountsMaintenanceFiscalYearMutation()

	const createFundSourceMutation = useCreateAccountsMaintenanceFundSourceMutation()
	const updateFundSourceMutation = useUpdateAccountsMaintenanceFundSourceMutation()
	const deactivateFundSourceMutation = useDeactivateAccountsMaintenanceFundSourceMutation()

	const chartAccounts = chartAccountsQuery.data ?? []
	const costCenters = costCentersQuery.data ?? []
	const fiscalYears = fiscalYearsQuery.data ?? []
	const fundSources = fundSourcesQuery.data ?? []

	const filteredChartAccounts = useMemo(() => {
		return chartAccounts.filter(row => {
			const matchesSearch =
				chartSearch.trim().length === 0 ||
				[row.accountCode, row.title, row.classification ?? ""]
					.join(" ")
					.toLowerCase()
					.includes(chartSearch.trim().toLowerCase())
			const matchesClassification =
				chartClassificationFilter === "All" || row.classification === chartClassificationFilter
			const matchesActivity =
				chartActivityFilter === "all" ||
				(chartActivityFilter === "active" ? row.isActive : !row.isActive)
			return matchesSearch && matchesClassification && matchesActivity
		})
	}, [chartAccounts, chartActivityFilter, chartClassificationFilter, chartSearch])

	const filteredCostCenters = useMemo(() => {
		const needle = costCenterSearch.trim().toLowerCase()
		if (!needle) return costCenters
		return costCenters.filter(row =>
			[row.id, row.name, row.code ?? ""].join(" ").toLowerCase().includes(needle)
		)
	}, [costCenterSearch, costCenters])

	const filteredFiscalYears = useMemo(() => {
		const needle = fiscalYearSearch.trim().toLowerCase()
		if (!needle) return fiscalYears
		return fiscalYears.filter(row => [row.year, row.label].join(" ").toLowerCase().includes(needle))
	}, [fiscalYearSearch, fiscalYears])

	const filteredFundSources = useMemo(() => {
		const needle = fundSourceSearch.trim().toLowerCase()
		if (!needle) return fundSources
		return fundSources.filter(row =>
			[row.code, row.name, row.description ?? ""].join(" ").toLowerCase().includes(needle)
		)
	}, [fundSourceSearch, fundSources])

	const isInitialLoading =
		queryEnabled &&
		(chartAccountsQuery.isLoading ||
			costCentersQuery.isLoading ||
			fiscalYearsQuery.isLoading ||
			fundSourcesQuery.isLoading)
	const pageError =
		chartAccountsQuery.error ??
		costCentersQuery.error ??
		fiscalYearsQuery.error ??
		fundSourcesQuery.error

	function resetChartAccountForm() {
		setChartAccountForm(buildEmptyChartAccountForm())
	}

	function resetCostCenterForm() {
		setCostCenterForm(buildEmptyCostCenterForm())
	}

	function resetFiscalYearForm() {
		setFiscalYearForm(buildEmptyFiscalYearForm())
	}

	function resetFundSourceForm() {
		setFundSourceForm(buildEmptyFundSourceForm())
	}

	async function handleChartAccountSubmit() {
		if (!chartAccountForm.accountCode.trim() || !chartAccountForm.title.trim()) {
			toast.error("Account code and title are required.")
			return
		}

		try {
			if (chartAccountForm.id) {
				await updateChartAccountMutation.mutateAsync({
					id: chartAccountForm.id,
					accountCode: chartAccountForm.accountCode.trim(),
					title: chartAccountForm.title.trim(),
					classification: chartAccountForm.classification,
					isActive: chartAccountForm.isActive,
				})
				toast.success(`Updated chart account ${chartAccountForm.accountCode.trim().toUpperCase()}.`)
			} else {
				await createChartAccountMutation.mutateAsync({
					accountCode: chartAccountForm.accountCode.trim(),
					title: chartAccountForm.title.trim(),
					classification: chartAccountForm.classification,
					isActive: chartAccountForm.isActive,
				})
				toast.success(`Created chart account ${chartAccountForm.accountCode.trim().toUpperCase()}.`)
			}
			resetChartAccountForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeactivateChartAccount(row: AccountsMaintenanceChartAccount) {
		if (!window.confirm(`Deactivate chart account ${row.accountCode}?`)) return
		try {
			await deactivateChartAccountMutation.mutateAsync({ id: row.id })
			toast.success(`Deactivated chart account ${row.accountCode}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleCostCenterSubmit() {
		if (!costCenterForm.id.trim() || !costCenterForm.name.trim()) {
			toast.error("Cost center ID and name are required.")
			return
		}

		try {
			if (costCenterForm.originalId) {
				await updateCostCenterMutation.mutateAsync({
					id: costCenterForm.originalId,
					name: costCenterForm.name.trim(),
					code: costCenterForm.code.trim() || null,
				})
				toast.success(`Updated cost center ${costCenterForm.name.trim()}.`)
			} else {
				await createCostCenterMutation.mutateAsync({
					id: costCenterForm.id.trim(),
					name: costCenterForm.name.trim(),
					code: costCenterForm.code.trim() || undefined,
				})
				toast.success(`Created cost center ${costCenterForm.name.trim()}.`)
			}
			resetCostCenterForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeleteCostCenter(row: AccountsMaintenanceCostCenter) {
		if (!window.confirm(`Delete cost center ${row.name}?`)) return
		try {
			await deleteCostCenterMutation.mutateAsync({ id: row.id })
			toast.success(`Deleted cost center ${row.name}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleFiscalYearSubmit() {
		if (!fiscalYearForm.year.trim() || !fiscalYearForm.label.trim()) {
			toast.error("Fiscal year and label are required.")
			return
		}

		try {
			const payload = {
				year: fiscalYearForm.year.trim(),
				label: fiscalYearForm.label.trim(),
				sortOrder: Number(fiscalYearForm.sortOrder || 0),
				isActive: fiscalYearForm.isActive,
			}
			if (fiscalYearForm.originalYear) {
				await updateFiscalYearMutation.mutateAsync(payload)
				toast.success(`Updated fiscal year ${payload.year}.`)
			} else {
				await createFiscalYearMutation.mutateAsync(payload)
				toast.success(`Created fiscal year ${payload.year}.`)
			}
			resetFiscalYearForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeactivateFiscalYear(row: AccountsMaintenanceFiscalYear) {
		if (!window.confirm(`Deactivate fiscal year ${row.year}?`)) return
		try {
			await deactivateFiscalYearMutation.mutateAsync({ year: row.year })
			toast.success(`Deactivated fiscal year ${row.year}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleFundSourceSubmit() {
		if (!fundSourceForm.code.trim() || !fundSourceForm.name.trim()) {
			toast.error("Fund source code and name are required.")
			return
		}

		try {
			if (fundSourceForm.id) {
				await updateFundSourceMutation.mutateAsync({
					id: fundSourceForm.id,
					code: fundSourceForm.code.trim(),
					name: fundSourceForm.name.trim(),
					description: fundSourceForm.description.trim() || null,
					isActive: fundSourceForm.isActive,
				})
				toast.success(`Updated fund source ${fundSourceForm.code.trim().toUpperCase()}.`)
			} else {
				await createFundSourceMutation.mutateAsync({
					code: fundSourceForm.code.trim(),
					name: fundSourceForm.name.trim(),
					description: fundSourceForm.description.trim() || undefined,
					isActive: fundSourceForm.isActive,
				})
				toast.success(`Created fund source ${fundSourceForm.code.trim().toUpperCase()}.`)
			}
			resetFundSourceForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeactivateFundSource(row: AccountsMaintenanceFundSource) {
		if (!window.confirm(`Deactivate fund source ${row.code}?`)) return
		try {
			await deactivateFundSourceMutation.mutateAsync({ id: row.id })
			toast.success(`Deactivated fund source ${row.code}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	if (isSessionLoading || isInitialLoading) {
		return (
			<PsmsModulePage
				title="Accounts Maintenance"
				description="Govern chart accounts, cost centers, fiscal years, and fund sources for downstream FMIS operations."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canManageAccountsMaintenance) {
		return (
			<PsmsModulePage
				title="Accounts Maintenance"
				description="Govern chart accounts, cost centers, fiscal years, and fund sources for downstream FMIS operations."
			>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You need the `module.accounting.accounts-maintenance` capability to manage
					accounts-maintenance governance data.
				</div>
			</PsmsModulePage>
		)
	}

	if (pageError) {
		return (
			<PsmsModulePage
				title="Accounts Maintenance"
				description="Govern chart accounts, cost centers, fiscal years, and fund sources for downstream FMIS operations."
			>
				<div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
					{getErrorMessage(pageError)}
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Accounts Maintenance"
			description="Govern chart accounts, cost centers, fiscal years, and fund sources for downstream FMIS operations."
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Chart Accounts"
						value={chartAccounts.length}
						icon={<HugeiconsIcon icon={ClipboardList} className="size-5" />}
						onClick={() => setActiveTab("chart-accounts")}
						active={activeTab === "chart-accounts"}
					/>
					<ModuleMetricCard
						label="Cost Centers"
						value={costCenters.length}
						icon={<HugeiconsIcon icon={Building} className="size-5" />}
						onClick={() => setActiveTab("cost-centers")}
						active={activeTab === "cost-centers"}
					/>
					<ModuleMetricCard
						label="Active Fiscal Years"
						value={fiscalYears.filter(row => row.isActive).length}
						icon={<HugeiconsIcon icon={BookOpen} className="size-5" />}
						onClick={() => setActiveTab("fiscal-years")}
						active={activeTab === "fiscal-years"}
					/>
					<ModuleMetricCard
						label="Active Fund Sources"
						value={fundSources.filter(row => row.isActive).length}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
						onClick={() => setActiveTab("fund-sources")}
						active={activeTab === "fund-sources"}
					/>
				</div>

				<Tabs value={activeTab} onValueChange={value => setActiveTab(value as typeof activeTab)}>
					<TabsList className="grid w-full grid-cols-2 gap-2 md:grid-cols-4">
						<TabsTrigger value="chart-accounts">Chart of Accounts</TabsTrigger>
						<TabsTrigger value="cost-centers">Cost Centers</TabsTrigger>
						<TabsTrigger value="fiscal-years">Fiscal Years</TabsTrigger>
						<TabsTrigger value="fund-sources">Fund Sources</TabsTrigger>
					</TabsList>

					<TabsContent value="chart-accounts" className="mt-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<SectionCard
								title={chartAccountForm.id ? "Edit Chart Account" : "Create Chart Account"}
								description="This master data is shared with the General Ledger workbench and downstream FMIS posting flows."
							>
								<div className="grid gap-3">
									<Input
										value={chartAccountForm.accountCode}
										onChange={event =>
											setChartAccountForm(prev => ({ ...prev, accountCode: event.target.value }))
										}
										placeholder="Account code"
									/>
									<Input
										value={chartAccountForm.title}
										onChange={event =>
											setChartAccountForm(prev => ({ ...prev, title: event.target.value }))
										}
										placeholder="Account title"
									/>
									<select
										value={chartAccountForm.classification}
										onChange={event =>
											setChartAccountForm(prev => ({
												...prev,
												classification: event.target
													.value as ChartAccountFormState["classification"],
											}))
										}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										{CHART_ACCOUNT_CLASSIFICATIONS.map(option => (
											<option key={option} value={option}>
												{option}
											</option>
										))}
									</select>
									<label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
										<input
											type="checkbox"
											checked={chartAccountForm.isActive}
											onChange={event =>
												setChartAccountForm(prev => ({ ...prev, isActive: event.target.checked }))
											}
										/>
										Active account code
									</label>
									<div className="flex flex-wrap gap-2">
										<Button type="button" onClick={() => void handleChartAccountSubmit()}>
											{chartAccountForm.id ? "Update Chart Account" : "Create Chart Account"}
										</Button>
										<Button type="button" variant="outline" onClick={resetChartAccountForm}>
											Reset
										</Button>
									</div>
								</div>
							</SectionCard>

							<SectionCard
								title="Chart of Accounts"
								description="Filter master accounts by title, classification, or active state before opening or retiring codes."
							>
								<div className="mb-4 grid gap-3 md:grid-cols-3">
									<Input
										value={chartSearch}
										onChange={event => setChartSearch(event.target.value)}
										placeholder="Search code, title, or classification"
									/>
									<select
										value={chartClassificationFilter}
										onChange={event => setChartClassificationFilter(event.target.value)}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="All">All classifications</option>
										{CHART_ACCOUNT_CLASSIFICATIONS.map(option => (
											<option key={option} value={option}>
												{option}
											</option>
										))}
									</select>
									<select
										value={chartActivityFilter}
										onChange={event =>
											setChartActivityFilter(event.target.value as typeof chartActivityFilter)
										}
										className="bg-background h-9 rounded-lg border px-3 text-sm"
									>
										<option value="all">All statuses</option>
										<option value="active">Active only</option>
										<option value="inactive">Inactive only</option>
									</select>
								</div>
								<ChartAccountsTable
									rows={filteredChartAccounts}
									onEdit={row =>
										setChartAccountForm({
											id: row.id,
											accountCode: row.accountCode,
											title: row.title,
											classification:
												(row.classification as ChartAccountFormState["classification"]) ?? "Other",
											isActive: row.isActive,
										})
									}
									onDeactivate={handleDeactivateChartAccount}
								/>
							</SectionCard>
						</div>
					</TabsContent>

					<TabsContent value="cost-centers" className="mt-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<SectionCard
								title={costCenterForm.originalId ? "Edit Cost Center" : "Create Cost Center"}
								description="Cost centers currently reuse department master data so budgeting, accountability, and routing stay aligned."
							>
								<div className="grid gap-3">
									<Input
										value={costCenterForm.id}
										disabled={Boolean(costCenterForm.originalId)}
										onChange={event =>
											setCostCenterForm(prev => ({ ...prev, id: event.target.value }))
										}
										placeholder="Cost center ID"
									/>
									<Input
										value={costCenterForm.name}
										onChange={event =>
											setCostCenterForm(prev => ({ ...prev, name: event.target.value }))
										}
										placeholder="Cost center name"
									/>
									<Input
										value={costCenterForm.code}
										onChange={event =>
											setCostCenterForm(prev => ({ ...prev, code: event.target.value }))
										}
										placeholder="Optional code"
									/>
									<div className="flex flex-wrap gap-2">
										<Button type="button" onClick={() => void handleCostCenterSubmit()}>
											{costCenterForm.originalId ? "Update Cost Center" : "Create Cost Center"}
										</Button>
										<Button type="button" variant="outline" onClick={resetCostCenterForm}>
											Reset
										</Button>
									</div>
								</div>
							</SectionCard>

							<SectionCard
								title="Cost Centers"
								description="Search and manage department-backed cost centers used by planning, procurement, and accounting workflows."
							>
								<div className="mb-4">
									<Input
										value={costCenterSearch}
										onChange={event => setCostCenterSearch(event.target.value)}
										placeholder="Search name, id, or code"
									/>
								</div>
								<CostCentersTable
									rows={filteredCostCenters}
									onEdit={row =>
										setCostCenterForm({
											originalId: row.id,
											id: row.id,
											name: row.name,
											code: row.code ?? "",
										})
									}
									onDelete={handleDeleteCostCenter}
								/>
							</SectionCard>
						</div>
					</TabsContent>

					<TabsContent value="fiscal-years" className="mt-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<SectionCard
								title={fiscalYearForm.originalYear ? "Edit Fiscal Year" : "Create Fiscal Year"}
								description="Maintain year labels, sort order, and whether a fiscal year remains open for operational planning."
							>
								<div className="grid gap-3">
									<Input
										value={fiscalYearForm.year}
										disabled={Boolean(fiscalYearForm.originalYear)}
										onChange={event =>
											setFiscalYearForm(prev => ({ ...prev, year: event.target.value }))
										}
										placeholder="Fiscal year"
									/>
									<Input
										value={fiscalYearForm.label}
										onChange={event =>
											setFiscalYearForm(prev => ({ ...prev, label: event.target.value }))
										}
										placeholder="Label"
									/>
									<Input
										type="number"
										value={fiscalYearForm.sortOrder}
										onChange={event =>
											setFiscalYearForm(prev => ({ ...prev, sortOrder: event.target.value }))
										}
										placeholder="Sort order"
									/>
									<label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
										<input
											type="checkbox"
											checked={fiscalYearForm.isActive}
											onChange={event =>
												setFiscalYearForm(prev => ({ ...prev, isActive: event.target.checked }))
											}
										/>
										Active fiscal year
									</label>
									<div className="flex flex-wrap gap-2">
										<Button type="button" onClick={() => void handleFiscalYearSubmit()}>
											{fiscalYearForm.originalYear ? "Update Fiscal Year" : "Create Fiscal Year"}
										</Button>
										<Button type="button" variant="outline" onClick={resetFiscalYearForm}>
											Reset
										</Button>
									</div>
								</div>
							</SectionCard>

							<SectionCard
								title="Fiscal Years"
								description="Search yearly setup records and deactivate completed years once operational close activities are complete."
							>
								<div className="mb-4">
									<Input
										value={fiscalYearSearch}
										onChange={event => setFiscalYearSearch(event.target.value)}
										placeholder="Search year or label"
									/>
								</div>
								<FiscalYearsTable
									rows={filteredFiscalYears}
									onEdit={row =>
										setFiscalYearForm({
											originalYear: row.year,
											year: row.year,
											label: row.label,
											sortOrder: String(row.sortOrder),
											isActive: row.isActive,
										})
									}
									onDeactivate={handleDeactivateFiscalYear}
								/>
							</SectionCard>
						</div>
					</TabsContent>

					<TabsContent value="fund-sources" className="mt-4">
						<div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
							<SectionCard
								title={fundSourceForm.id ? "Edit Fund Source" : "Create Fund Source"}
								description="Maintain active fund-source codes used by accounting, budgeting, and FMIS reference-data workflows."
							>
								<div className="grid gap-3">
									<Input
										value={fundSourceForm.code}
										onChange={event =>
											setFundSourceForm(prev => ({ ...prev, code: event.target.value }))
										}
										placeholder="Fund source code"
									/>
									<Input
										value={fundSourceForm.name}
										onChange={event =>
											setFundSourceForm(prev => ({ ...prev, name: event.target.value }))
										}
										placeholder="Fund source name"
									/>
									<Input
										value={fundSourceForm.description}
										onChange={event =>
											setFundSourceForm(prev => ({ ...prev, description: event.target.value }))
										}
										placeholder="Description"
									/>
									<label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
										<input
											type="checkbox"
											checked={fundSourceForm.isActive}
											onChange={event =>
												setFundSourceForm(prev => ({ ...prev, isActive: event.target.checked }))
											}
										/>
										Active fund source
									</label>
									<div className="flex flex-wrap gap-2">
										<Button type="button" onClick={() => void handleFundSourceSubmit()}>
											{fundSourceForm.id ? "Update Fund Source" : "Create Fund Source"}
										</Button>
										<Button type="button" variant="outline" onClick={resetFundSourceForm}>
											Reset
										</Button>
									</div>
								</div>
							</SectionCard>

							<SectionCard
								title="Fund Sources"
								description="Search coded fund sources, update descriptions, and retire inactive options without deleting historical context."
							>
								<div className="mb-4">
									<Input
										value={fundSourceSearch}
										onChange={event => setFundSourceSearch(event.target.value)}
										placeholder="Search code, name, or description"
									/>
								</div>
								<FundSourcesTable
									rows={filteredFundSources}
									onEdit={row =>
										setFundSourceForm({
											id: row.id,
											code: row.code,
											name: row.name,
											description: row.description ?? "",
											isActive: row.isActive,
										})
									}
									onDeactivate={handleDeactivateFundSource}
								/>
							</SectionCard>
						</div>
					</TabsContent>
				</Tabs>
			</div>
		</PsmsModulePage>
	)
}
