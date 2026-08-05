"use client"

import { useState } from "react"
import Link from "next/link"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/core/components/ui/table"
import { useAccountingAuditQuery } from "@/features/accounting-audit/api/use-accounting-audit"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"

const accountingModule = ACCOUNTING_MODULES.find(module => module.slug === "audit-trail")!

export default function AuditTrailPage() {
	const [search, setSearch] = useState("")
	const [module, setModule] = useState("")
	const [action, setAction] = useState("")
	const [entityName, setEntityName] = useState("")
	const [userId, setUserId] = useState("")
	const [branchId, setBranchId] = useState("")
	const [dateFrom, setDateFrom] = useState("")
	const [dateTo, setDateTo] = useState("")
	const query = useAccountingAuditQuery({
		search: search || undefined,
		module: module || undefined,
		action: action || undefined,
		entityName: entityName || undefined,
		userId: userId || undefined,
		branchId: branchId ? Number(branchId) : undefined,
		dateFrom: dateFrom || undefined,
		dateTo: dateTo || undefined,
		limit: 250,
	})
	const events = query.data ?? []
	return (
		<PsmsModulePage
			title={accountingModule.title}
			description="Company-scoped, immutable accounting activity with direct source drilldown."
			headerChildren={<Badge>{events.length} events</Badge>}
		>
			<div className="space-y-4">
				<div className="bg-background grid gap-3 rounded-lg border p-4 md:grid-cols-4">
					<div>
						<Label>Search</Label>
						<Input
							className="mt-1.5"
							value={search}
							onChange={event => setSearch(event.target.value)}
							placeholder="Activity, user, reference"
						/>
					</div>
					<div>
						<Label>Module</Label>
						<Input
							className="mt-1.5"
							value={module}
							onChange={event => setModule(event.target.value)}
							placeholder="sales-invoice, payments…"
						/>
					</div>
					<div>
						<Label>Action</Label>
						<Input
							className="mt-1.5"
							value={action}
							onChange={event => setAction(event.target.value)}
							placeholder="post, create, void…"
						/>
					</div>
					<div>
						<Label>Entity</Label>
						<Input
							className="mt-1.5"
							value={entityName}
							onChange={event => setEntityName(event.target.value)}
							placeholder="sales_invoice"
						/>
					</div>
					<div>
						<Label>User ID</Label>
						<Input
							className="mt-1.5"
							value={userId}
							onChange={event => setUserId(event.target.value)}
						/>
					</div>
					<div>
						<Label>Branch ID</Label>
						<Input
							className="mt-1.5"
							type="number"
							min={1}
							value={branchId}
							onChange={event => setBranchId(event.target.value)}
						/>
					</div>
					<div>
						<Label>From</Label>
						<Input
							className="mt-1.5"
							type="date"
							value={dateFrom}
							onChange={event => setDateFrom(event.target.value)}
						/>
					</div>
					<div>
						<Label>To</Label>
						<Input
							className="mt-1.5"
							type="date"
							value={dateTo}
							onChange={event => setDateTo(event.target.value)}
						/>
					</div>
				</div>
				<div className="bg-background overflow-x-auto rounded-lg border">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>Date</TableHead>
								<TableHead>User</TableHead>
								<TableHead>Module</TableHead>
								<TableHead>Action</TableHead>
								<TableHead>Activity</TableHead>
								<TableHead>Branch</TableHead>
								<TableHead className="text-right">Source</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{events.map(event => (
								<TableRow key={event.id}>
									<TableCell className="whitespace-nowrap">
										{new Date(event.createdAt).toLocaleString("en-PH")}
									</TableCell>
									<TableCell>{event.userName ?? event.userId ?? "System"}</TableCell>
									<TableCell>{event.module}</TableCell>
									<TableCell>
										<Badge variant="outline">{event.action}</Badge>
									</TableCell>
									<TableCell>{event.activity}</TableCell>
									<TableCell>{event.branchId ?? "All"}</TableCell>
									<TableCell className="text-right">
										{event.sourceHref ? (
											<Link
												className="text-primary text-sm font-medium hover:underline"
												href={event.sourceHref as never}
											>
												Open module
											</Link>
										) : (
											"—"
										)}
									</TableCell>
								</TableRow>
							))}
							{events.length === 0 ? (
								<TableRow>
									<TableCell colSpan={7} className="text-muted-foreground h-32 text-center">
										No audit events match the filters.
									</TableCell>
								</TableRow>
							) : null}
						</TableBody>
					</Table>
				</div>
			</div>
		</PsmsModulePage>
	)
}
