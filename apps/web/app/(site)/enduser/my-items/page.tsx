"use client"

import { useMemo, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { authClient } from "@/services/better-auth/auth-client"
import { MyItemsFilters } from "./components/my-items-filters"
import { MyItemsTable } from "./components/my-items-table"
import type { ExpiryRisk, IssuedItemLog, IssuedItemWithExpiry } from "./types"
import {
	buildExpirySummary,
	extractRole,
	extractUserEmail,
	extractUserId,
	extractUserName,
	normalize,
} from "./utils"

type AppNotification = {
	id: string
	title: string
	message: string
	createdAt: string
	audience: "all" | "supply" | "enduser"
	readByRoles: string[]
}

function generateNotificationId() {
	return `notif-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export default function Page() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentUserRole = extractRole(session?.user)
	const currentUserId = extractUserId(session?.user)
	const currentUserEmail = extractUserEmail(session?.user)
	const currentUserName = extractUserName(session?.user)

	const { value: rows, setValue: setEnduserRows, isHydrating } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "enduser-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setSupplyRows } = useGamCollectionState<IssuedItemLog[]>({
		moduleKey: "supply-issued-items",
		collectionKey: "rows",
		initialValue: [],
	})
	const { setValue: setNotifications } = useGamCollectionState<AppNotification[]>({
		moduleKey: "system-notifications",
		collectionKey: "items",
		initialValue: [],
	})

	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"All" | "Issued" | "Returned">("All")
	const [expiryFilter, setExpiryFilter] = useState<"All" | ExpiryRisk>("All")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const myRows = useMemo(() => {
		if (!currentUserId && !currentUserEmail && !currentUserName) return []
		const normalizedName = normalize(currentUserName ?? "")
		const normalizedEmail = normalize(currentUserEmail ?? "")
		return rows.filter(row => {
			if (row.requestedByRole && row.requestedByRole !== "enduser") return false
			const requesterId = row.requestedById ?? ""
			const requesterEmail = normalize(row.requestedByEmail ?? "")
			const requesterName = normalize(row.requestedByName ?? "")
			if (currentUserId && requesterId === currentUserId) return true
			if (normalizedEmail && requesterEmail === normalizedEmail) return true
			return normalizedName.length > 0 && requesterName === normalizedName
		})
	}, [rows, currentUserId, currentUserEmail, currentUserName])

	const myRowsWithExpiry = useMemo<IssuedItemWithExpiry[]>(() => {
		return myRows.map(row => ({
			...row,
			expirySummary: buildExpirySummary(row),
		}))
	}, [myRows])

	const filteredRows = useMemo(() => {
		return myRowsWithExpiry.filter(row => {
			const matchedStatus = statusFilter === "All" || row.status === statusFilter
			const matchedExpiry = expiryFilter === "All" || row.expirySummary.risk === expiryFilter
			const haystack = `${row.risNo} ${row.stockNo} ${row.description} ${row.category} ${row.barcode}`.toLowerCase()
			const matchedSearch = search.trim().length === 0 || haystack.includes(search.toLowerCase())
			return matchedStatus && matchedExpiry && matchedSearch
		})
	}, [myRowsWithExpiry, search, statusFilter, expiryFilter])

	const expiryStats = useMemo(() => {
		const activeRows = myRowsWithExpiry.filter(row => row.status === "Issued")
		return {
			expired: activeRows.filter(row => row.expirySummary.risk === "Expired").length,
			nearExpiry: activeRows.filter(row => row.expirySummary.risk === "Near Expiry").length,
		}
	}, [myRowsWithExpiry])

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize))
	const safePage = Math.min(page, totalPages)
	const paginatedRows = useMemo(() => {
		const start = (safePage - 1) * pageSize
		return filteredRows.slice(start, start + pageSize)
	}, [filteredRows, safePage, pageSize])

	function pushNotification(
		title: string,
		message: string,
		audience: AppNotification["audience"] = "supply"
	) {
		const notification: AppNotification = {
			id: generateNotificationId(),
			title,
			message,
			createdAt: new Date().toISOString(),
			audience,
			readByRoles: [],
		}
		setNotifications(prev => [notification, ...prev].slice(0, 200))
	}

	function applyEndUserAction(
		row: IssuedItemWithExpiry,
		actionStatus: NonNullable<IssuedItemLog["endUserActionStatus"]>,
		note: string
	) {
		const actionAt = new Date().toISOString()
		setEnduserRows(prev =>
			prev.map(item =>
				item.id === row.id
					? {
							...item,
							endUserActionStatus: actionStatus,
							endUserActionAt: actionAt,
							endUserActionNote: note,
						}
					: item
			)
		)
		setSupplyRows(prev =>
			prev.map(item =>
				item.id === row.id
					? {
							...item,
							endUserActionStatus: actionStatus,
							endUserActionAt: actionAt,
							endUserActionNote: note,
						}
					: item
			)
		)
	}

	function requestReturn(row: IssuedItemWithExpiry) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		if (row.endUserActionStatus === "Return Requested") {
			toast.info("Return request already submitted.")
			return
		}
		const note =
			row.expirySummary.risk === "Expired"
				? "Return requested due to expired item."
				: "End user requested item return."
		applyEndUserAction(row, "Return Requested", note)
		pushNotification(
			"Return Requested by End User",
			`${row.requestedByName} requested return of ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Return request sent to Supply.")
	}

	function reportLoss(row: IssuedItemWithExpiry) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		applyEndUserAction(row, "Loss Reported", "End user reported item as lost.")
		pushNotification(
			"Loss Reported by End User",
			`${row.requestedByName} reported loss of ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Loss report sent to Supply.")
	}

	function reportDamage(row: IssuedItemWithExpiry) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		applyEndUserAction(row, "Damage Reported", "End user reported item as damaged.")
		pushNotification(
			"Damage Reported by End User",
			`${row.requestedByName} reported damage on ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Damage report sent to Supply.")
	}

	function requestDisposal(row: IssuedItemWithExpiry) {
		if (row.status === "Returned") {
			toast.info("This item is already returned.")
			return
		}
		if (row.expirySummary.risk !== "Expired") {
			toast.info("Disposal request is available for expired items.")
			return
		}
		applyEndUserAction(
			row,
			"Disposal Requested",
			"End user requested disposal because item is expired."
		)
		pushNotification(
			"Disposal Requested by End User",
			`${row.requestedByName} requested disposal for expired item ${row.stockNo} (${row.risNo}).`,
			"all"
		)
		toast.success("Disposal request sent to Supply.")
	}

	function getActions(row: IssuedItemWithExpiry) {
		if (row.status === "Returned") return []
		const actions: { label: string; onClick: (target: IssuedItemWithExpiry) => void }[] = []
		if (row.expirySummary.risk === "Expired" && row.endUserActionStatus !== "Disposal Requested") {
			actions.push({
				label: "Request Disposal",
				onClick: target => requestDisposal(target),
			})
		}
		if (row.endUserActionStatus !== "Return Requested") {
			actions.push({
				label: "Request Return",
				onClick: target => requestReturn(target),
			})
		}
		if (row.endUserActionStatus !== "Loss Reported") {
			actions.push({
				label: "Report Lost",
				onClick: target => reportLoss(target),
			})
		}
		if (row.endUserActionStatus !== "Damage Reported") {
			actions.push({
				label: "Report Damaged",
				onClick: target => reportDamage(target),
			})
		}
		return actions
	}

	if (isHydrating || isSessionLoading) {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (currentUserRole !== "enduser") {
		return (
			<PsmsModulePage
				title="My Issued Items"
				description="Track all items issued to you, including RIS reference, barcode, and batch details."
			>
				<div className="rounded-lg border bg-white p-8 text-sm text-muted-foreground">
					Only `enduser` accounts can view this page.
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="My Issued Items"
			description="Track all items issued to you, including RIS reference, barcode, and batch details."
		>
			<div className="space-y-4">
				<div className="rounded-lg border bg-white p-4">
					<MyItemsFilters
						search={search}
						onSearchChange={setSearch}
						statusFilter={statusFilter}
						onStatusFilterChange={setStatusFilter}
						expiryFilter={expiryFilter}
						onExpiryFilterChange={setExpiryFilter}
						expiryStats={expiryStats}
					/>

					<MyItemsTable rows={paginatedRows} getActions={getActions} />

					<div className="mt-3">
						<ModulePagination
							page={safePage}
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
			</div>
		</PsmsModulePage>
	)
}
