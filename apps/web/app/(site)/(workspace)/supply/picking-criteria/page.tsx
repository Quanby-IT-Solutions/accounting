"use client"

import { useEffect, useMemo, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

type PickingPolicy = "FIFO" | "LIFO" | "FEFO"

type RuleRow = {
	id: string
	category: string
	warehouse: string
	policy: PickingPolicy
	effectiveDate: string
	version: number
	updatedBy: string
	updatedAt: string
}

type LotRow = {
	id: string
	itemCode: string
	itemName: string
	category: string
	warehouse: string
	batchNo: string
	receivedDate: string
	expiryDate: string
	onHand: number
}

type OverrideLog = {
	id: string
	itemCode: string
	warehouse: string
	requestedQty: number
	policyUsed: PickingPolicy
	overrideToLot: string
	reason: string
	approvedBy: string
	edAt: string
}

const INITIAL_RULES: RuleRow[] = []

const LOTS: LotRow[] = [
	{
		id: "LOT-1",
		itemCode: "INV-0010",
		itemName: "Printer Ink",
		category: "ICT Supplies",
		warehouse: "WH-A",
		batchNo: "INK-2502-C",
		receivedDate: "2026-03-01",
		expiryDate: "2026-04-10",
		onHand: 24,
	},
	{
		id: "LOT-2",
		itemCode: "INV-0010",
		itemName: "Printer Ink",
		category: "ICT Supplies",
		warehouse: "WH-A",
		batchNo: "INK-2510-A",
		receivedDate: "2026-05-25",
		expiryDate: "2026-12-01",
		onHand: 60,
	},
	{
		id: "LOT-3",
		itemCode: "INV-0004",
		itemName: "Bond Paper A4",
		category: "Office Supplies",
		warehouse: "WH-A",
		batchNo: "PAPR-2404-A",
		receivedDate: "2026-02-18",
		expiryDate: "2026-11-01",
		onHand: 280,
	},
	{
		id: "LOT-4",
		itemCode: "INV-0004",
		itemName: "Bond Paper A4",
		category: "Office Supplies",
		warehouse: "WH-A",
		batchNo: "PAPR-2411-C",
		receivedDate: "2026-06-10",
		expiryDate: "2027-01-01",
		onHand: 160,
	},
]

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function sortLots(lots: LotRow[], policy: PickingPolicy) {
	if (policy === "FIFO") {
		return [...lots].sort(
			(a, b) => new Date(a.receivedDate).getTime() - new Date(b.receivedDate).getTime()
		)
	}
	if (policy === "LIFO") {
		return [...lots].sort(
			(a, b) => new Date(b.receivedDate).getTime() - new Date(a.receivedDate).getTime()
		)
	}
	return [...lots].sort(
		(a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime()
	)
}

export default function Page() {
	const { value: rules, setValue: setRules } = useGamCollectionState<RuleRow[]>({
		moduleKey: "supply-picking-criteria",
		collectionKey: "rules",
		initialValue: INITIAL_RULES,
	})
	const { value: overrideLogs, setValue: setOverrideLogs } = useGamCollectionState<OverrideLog[]>({
		moduleKey: "supply-picking-criteria",
		collectionKey: "override-logs",
		initialValue: [],
	})
	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [search, setSearch] = useState("")
	const [policyFilter, setPolicyFilter] = useState<PickingPolicy | "All">("All")
	const [page, setPage] = useState(1)
	const [error, setError] = useState<string | null>(null)
	const [ruleForm, setRuleForm] = useState({
		category: "Office Supplies",
		warehouse: "WH-A",
		policy: "FIFO" as PickingPolicy,
		effectiveDate: new Date().toISOString().slice(0, 10),
	})
	const [simulation, setSimulation] = useState({
		itemCode: "INV-0010",
		warehouse: "WH-A",
		requestedQty: "20",
		overrideLot: "",
		overrideReason: "",
		approvedBy: "",
	})

	const applicableRule = useMemo(() => {
		const item = LOTS.find(lot => lot.itemCode === simulation.itemCode)
		if (!item) return null
		const candidates = rules
			.filter(rule => rule.category === item.category && rule.warehouse === simulation.warehouse)
			.sort((a, b) => b.version - a.version)
		return candidates[0] ?? null
	}, [rules, simulation.itemCode, simulation.warehouse])

	const candidateLots = useMemo(() => {
		return LOTS.filter(
			lot => lot.itemCode === simulation.itemCode && lot.warehouse === simulation.warehouse
		)
	}, [simulation.itemCode, simulation.warehouse])

	const suggestedLots = useMemo(() => {
		if (!applicableRule) return []
		return sortLots(candidateLots, applicableRule.policy)
	}, [candidateLots, applicableRule])

	const filteredRules = useMemo(() => {
		return rules.filter(rule => {
			const matchedPolicy = policyFilter === "All" || rule.policy === policyFilter
			const text = `${rule.id} ${rule.category} ${rule.warehouse}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchedPolicy && matchedSearch
		})
	}, [rules, search, policyFilter])
	const [pageSize, setPageSize] = useState(10)
	const totalPages = Math.max(1, Math.ceil(filteredRules.length / pageSize))
	const paginatedRules = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRules.slice(start, start + pageSize)
	}, [filteredRules, page])
	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function addRuleVersion() {
		setError(null)
		if (ruleForm.effectiveDate.trim().length === 0) {
			setError("Effectivity date is required.")
			return false
		}

		const currentVersion = Math.max(
			0,
			...rules
				.filter(
					rule => rule.category === ruleForm.category && rule.warehouse === ruleForm.warehouse
				)
				.map(rule => rule.version)
		)

		setRules(prev => [
			{
				id: `RULE-${String(prev.length + 1).padStart(4, "0")}`,
				category: ruleForm.category,
				warehouse: ruleForm.warehouse,
				policy: ruleForm.policy,
				effectiveDate: ruleForm.effectiveDate,
				version: currentVersion + 1,
				updatedBy: "supply.supervisor",
				updatedAt: new Date().toISOString(),
			},
			...prev,
		])

		return true
	}

	function createOverride() {
		setError(null)
		if (!applicableRule) {
			setError("No active picking rule for selected item context.")
			return
		}
		if (
			simulation.overrideLot.trim().length === 0 ||
			simulation.overrideReason.trim().length < 5 ||
			simulation.approvedBy.trim().length === 0
		) {
			setError("Override requires selected lot, reason (min 5 chars), and approver.")
			return
		}

		const requestedQty = Number(simulation.requestedQty)
		if (!Number.isFinite(requestedQty) || requestedQty <= 0) {
			setError("Requested quantity must be greater than zero.")
			return
		}

		setOverrideLogs(prev => [
			{
				id: `OVR-${String(prev.length + 1).padStart(4, "0")}`,
				itemCode: simulation.itemCode,
				warehouse: simulation.warehouse,
				requestedQty,
				policyUsed: applicableRule.policy,
				overrideToLot: simulation.overrideLot,
				reason: simulation.overrideReason,
				approvedBy: simulation.approvedBy,
				edAt: new Date().toISOString(),
			},
			...prev,
		])

		setSimulation(prev => ({
			...prev,
			overrideLot: "",
			overrideReason: "",
			approvedBy: "",
		}))
	}

	return (
		<PsmsModulePage
			title="Picking Criteria Configuration"
			description="Configure FIFO/LIFO/FEFO rules by category and warehouse, then monitor policy suggestions and controlled overrides."
			headerChildren={
				<ModuleHeaderActions
					createLabel="Create Picking Rule"
					onCreate={() => setIsCreateOpen(true)}
					storyTitle="Picking Criteria User Stories"
					story="As a Supply Supervisor, I want to manage picking-rule versions and review overrides so issuance follows approved FIFO/LIFO/FEFO controls."
					regulatoryBasis="GAM inventory control discipline and COA-aligned policy governance."
					acceptanceChecks={[
						"Search and policy filter are shown before the rules table.",
						"Rule records are listed in a table with version and effectivity data.",
						"Create rule action is available in header with modal form and preview.",
					]}
				/>
			}
		>
			<div className="space-y-4">
				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2 md:grid-cols-4">
						<input
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Search rule, category, warehouse"
							className="rounded-md border px-3 py-2 text-sm md:col-span-2"
						/>
						<select
							value={policyFilter}
							onChange={event => setPolicyFilter(event.target.value as PickingPolicy | "All")}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="All">All policies</option>
							<option value="FIFO">FIFO</option>
							<option value="LIFO">LIFO</option>
							<option value="FEFO">FEFO</option>
						</select>
					</div>
					<div className="mt-4 min-w-0">
						<RecordTableViewport>
							<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
								<thead className="dark:bg-muted/35 bg-gray-50">
									<tr>
										<th className="px-3 py-2 text-left">Rule ID</th>
										<th className="px-3 py-2 text-left">Category</th>
										<th className="px-3 py-2 text-left">Warehouse</th>
										<th className="px-3 py-2 text-left">Policy</th>
										<th className="px-3 py-2 text-left">Version</th>
										<th className="px-3 py-2 text-left">Effective</th>
										<th className="px-3 py-2 text-left">Updated</th>
									</tr>
								</thead>
								<tbody>
									{paginatedRules.map(rule => (
										<tr key={rule.id} className="border-b">
											<td className="px-3 py-2 font-medium">{rule.id}</td>
											<td className="px-3 py-2">{rule.category}</td>
											<td className="px-3 py-2">{rule.warehouse}</td>
											<td className="px-3 py-2">{rule.policy}</td>
											<td className="px-3 py-2">v{rule.version}</td>
											<td className="px-3 py-2">{rule.effectiveDate}</td>
											<td className="text-muted-foreground px-3 py-2 text-xs">
												{formatDateTime(rule.updatedAt)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
						<ModulePagination
							page={page}
							totalPages={totalPages}
							onPageChange={setPage}
							pageSize={pageSize}
							onPageSizeChange={size => {
								setPageSize(size)
								setPage(1)
							}}
						/>
					</div>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<h2 className="mb-3 text-sm font-semibold">Issuance Simulation and Override</h2>
					<div className="grid gap-2 md:grid-cols-4">
						<select
							value={simulation.itemCode}
							onChange={event => setSimulation(prev => ({ ...prev, itemCode: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							{[...new Set(LOTS.map(lot => lot.itemCode))].map(code => (
								<option key={code} value={code}>
									{code}
								</option>
							))}
						</select>
						<select
							value={simulation.warehouse}
							onChange={event =>
								setSimulation(prev => ({ ...prev, warehouse: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>WH-A</option>
							<option>WH-B</option>
						</select>
						<input
							type="number"
							min={1}
							value={simulation.requestedQty}
							onChange={event =>
								setSimulation(prev => ({ ...prev, requestedQty: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
							placeholder="Requested qty"
						/>
						<div className="rounded-md border px-3 py-2 text-sm">
							Active policy:{" "}
							<span className="font-semibold">{applicableRule?.policy ?? "None"}</span>
						</div>
						<select
							value={simulation.overrideLot}
							onChange={event =>
								setSimulation(prev => ({ ...prev, overrideLot: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="">Override lot (optional)</option>
							{candidateLots.map(lot => (
								<option key={lot.id} value={lot.batchNo}>
									{lot.batchNo}
								</option>
							))}
						</select>
						<input
							value={simulation.overrideReason}
							onChange={event =>
								setSimulation(prev => ({ ...prev, overrideReason: event.target.value }))
							}
							placeholder="Override reason"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={simulation.approvedBy}
							onChange={event =>
								setSimulation(prev => ({ ...prev, approvedBy: event.target.value }))
							}
							placeholder="Approved by"
							className="rounded-md border px-3 py-2 text-sm"
						/>
						<button onClick={createOverride} className="rounded-md border px-3 py-2 text-sm">
							Log Override
						</button>
					</div>
					{error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
					<div className="mt-3 rounded-md border p-3 text-xs">
						<p className="font-medium">
							Suggested Pick Order ({applicableRule?.policy ?? "No rule"})
						</p>
						{suggestedLots.length === 0 && <p className="text-muted-foreground">No lots found.</p>}
						{suggestedLots.map((lot, index) => (
							<p key={lot.id} className="text-muted-foreground">
								{index + 1}. {lot.batchNo} • recv {lot.receivedDate} • exp {lot.expiryDate} •
								on-hand {lot.onHand}
							</p>
						))}
					</div>
				</div>

				<div className="grid gap-4 lg:grid-cols-2">
					<div className="bg-background rounded-lg border p-4">
						<h2 className="mb-3 text-sm font-semibold">Rule Versions</h2>
						<div className="space-y-2 text-xs">
							{rules.map(rule => (
								<div key={rule.id} className="rounded-md border p-2">
									<p className="font-medium">
										{rule.id} • {rule.category} / {rule.warehouse}
									</p>
									<p className="text-muted-foreground">
										Policy: {rule.policy} • v{rule.version}
									</p>
									<p className="text-muted-foreground">Effective: {rule.effectiveDate}</p>
									<p className="text-muted-foreground">
										Updated: {formatDateTime(rule.updatedAt)} by {rule.updatedBy}
									</p>
								</div>
							))}
						</div>
					</div>

					<div className="bg-background rounded-lg border p-4">
						<h2 className="mb-3 text-sm font-semibold">Override Trail</h2>
						<div className="space-y-2 text-xs">
							{overrideLogs.length === 0 && (
								<p className="text-muted-foreground">No overrides logged.</p>
							)}
							{overrideLogs.map(log => (
								<div key={log.id} className="rounded-md border p-2">
									<p className="font-medium">
										{log.id} • {log.itemCode}
									</p>
									<p className="text-muted-foreground">
										Policy: {log.policyUsed} • Override lot: {log.overrideToLot}
									</p>
									<p className="text-muted-foreground">
										Qty: {log.requestedQty} • Warehouse: {log.warehouse}
									</p>
									<p className="text-muted-foreground">Reason: {log.reason}</p>
									<p className="text-muted-foreground">
										Approved by {log.approvedBy} • {formatDateTime(log.edAt)}
									</p>
								</div>
							))}
						</div>
					</div>
				</div>
			</div>

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Picking Rule Version"
				description="Left side is rule form, right side is policy document preview."
				createLabel="Save Rule Version"
				error={error}
				onCreate={() => {
					if (addRuleVersion()) {
						setIsCreateOpen(false)
					}
				}}
				form={
					<div className="grid gap-2 md:grid-cols-2">
						<select
							value={ruleForm.category}
							onChange={event => setRuleForm(prev => ({ ...prev, category: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>Office Supplies</option>
							<option>ICT Supplies</option>
						</select>
						<select
							value={ruleForm.warehouse}
							onChange={event => setRuleForm(prev => ({ ...prev, warehouse: event.target.value }))}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option>WH-A</option>
							<option>WH-B</option>
						</select>
						<select
							value={ruleForm.policy}
							onChange={event =>
								setRuleForm(prev => ({ ...prev, policy: event.target.value as PickingPolicy }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						>
							<option value="FIFO">FIFO</option>
							<option value="LIFO">LIFO</option>
							<option value="FEFO">FEFO</option>
						</select>
						<input
							type="date"
							value={ruleForm.effectiveDate}
							onChange={event =>
								setRuleForm(prev => ({ ...prev, effectiveDate: event.target.value }))
							}
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>
				}
				preview={
					<div className="bg-background rounded-md border p-6">
						<h4 className="text-center text-2xl font-semibold tracking-wide">PICKING RULE MEMO</h4>
						<div className="mt-4 grid gap-2 border p-3 text-xs md:grid-cols-2">
							<p>
								<span className="font-semibold">Rule No:</span> RULE-
								{String(rules.length + 1).padStart(4, "0")}
							</p>
							<p>
								<span className="font-semibold">Version:</span>{" "}
								{Math.max(
									0,
									...rules
										.filter(
											rule =>
												rule.category === ruleForm.category && rule.warehouse === ruleForm.warehouse
										)
										.map(rule => rule.version)
								) + 1}
							</p>
							<p>
								<span className="font-semibold">Category:</span> {ruleForm.category}
							</p>
							<p>
								<span className="font-semibold">Warehouse:</span> {ruleForm.warehouse}
							</p>
							<p>
								<span className="font-semibold">Policy:</span> {ruleForm.policy}
							</p>
							<p>
								<span className="font-semibold">Effectivity:</span> {ruleForm.effectiveDate || "-"}
							</p>
						</div>
					</div>
				}
			/>
		</PsmsModulePage>
	)
}
