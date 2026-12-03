"use client"

import { useEffect, useMemo, useState } from "react"
import type { Route } from "next"
import { useRouter } from "next/navigation"
import { SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AppCapability } from "@repo/contracts"

import { INVOICE_PAGE_DIRECTORY } from "@/core/components/sidebar/invoice-navigation"
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandShortcut,
} from "@/core/components/ui/command"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/core/components/ui/tooltip"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { canAccessRouteForUser } from "@/core/lib/route-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"

const OPEN_EVENT = "psms-open-global-search"
const DEFAULT_SEARCH_ROUTES = INVOICE_PAGE_DIRECTORY.map(item => item.href)

type SidebarSearchItem = {
	id: string
	type: "group" | "page" | "data"
	title: string
	subtitle: string
	description?: string
	href: string
	badge?: string
	searchText: string
	capabilities?: AppCapability[]
}

type DataSource = {
	label: string
	endpoint: string
	href: string
	capabilities: AppCapability[]
}

const LIVE_DATA_SOURCES: DataSource[] = [
	{
		label: "Customers",
		endpoint: "customers",
		href: "/accounting/customers",
		capabilities: ["setup.customers"],
	},
	{
		label: "Products and Services",
		endpoint: "products-services",
		href: "/accounting/products-services",
		capabilities: ["setup.products_services"],
	},
	{
		label: "Branches",
		endpoint: "branches",
		href: "/accounting/company-profile",
		capabilities: ["setup.company_profile"],
	},
]

function rankResult(item: SidebarSearchItem, query: string) {
	if (!query) return item.type === "group" ? 90 : item.type === "page" ? 80 : 0
	const haystack = item.searchText
	if (item.title.toLowerCase().startsWith(query)) return 120
	if (haystack.startsWith(query)) return 100
	if (haystack.includes(query)) return 70
	return 0
}

function buildSidebarSearchItems(): SidebarSearchItem[] {
	return INVOICE_PAGE_DIRECTORY.map(item => ({
		id: `invoice-page-${item.href}`,
		type: "page",
		title: item.title,
		subtitle: item.section === "invoice" ? "Invoice" : "Invoice setup",
		description: item.description,
		href: item.href,
		badge: item.section === "invoice" ? "INV" : "SETUP",
		searchText: `${item.title} ${item.description}`.toLowerCase(),
	}))
}

function stringifyRecordValue(value: unknown): string {
	if (value === null || value === undefined) return ""
	if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
		return String(value)
	}
	if (Array.isArray(value)) return value.map(stringifyRecordValue).filter(Boolean).join(" ")
	if (typeof value === "object") return Object.values(value).map(stringifyRecordValue).join(" ")
	return ""
}

function recordDisplayTitle(sourceLabel: string, row: Record<string, unknown>, index: number) {
	const primary =
		row.referenceNo ??
		row.customerNo ??
		row.sku ??
		row.code ??
		row.terminalCode ??
		row.id ??
		`Record ${index + 1}`
	return `${sourceLabel}: ${String(primary)}`
}

function recordDescription(row: Record<string, unknown>) {
	const candidates = [
		row.name,
		row.customerName,
		row.itemName,
		row.description,
		row.accountName,
		row.notes,
		row.status,
	]
	return candidates
		.map(value => stringifyRecordValue(value).trim())
		.filter(Boolean)
		.slice(0, 2)
		.join(" · ")
}

function normalizeDataRecord(
	source: Pick<DataSource, "label" | "href" | "capabilities"> & { badge?: string },
	row: Record<string, unknown>,
	index: number
): SidebarSearchItem {
	const record = row as Record<string, unknown>
	const description = recordDescription(record)
	const values = Object.values(record).map(stringifyRecordValue).join(" ")
	return {
		id: `data-${source.label}-${String(record.id ?? index)}`
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-"),
		type: "data",
		title: recordDisplayTitle(source.label, record, index),
		subtitle: "Data",
		description,
		href: source.href,
		badge: source.badge ?? "DATA",
		searchText: `${source.label} ${values}`.toLowerCase(),
		capabilities: source.capabilities,
	}
}

function extractRows(json: unknown): Record<string, unknown>[] {
	if (Array.isArray(json))
		return json.filter(row => row && typeof row === "object") as Record<string, unknown>[]
	if (!json || typeof json !== "object") return []
	const record = json as Record<string, unknown>
	for (const key of ["records", "items", "data", "rows", "results"]) {
		const value = record[key]
		if (Array.isArray(value)) {
			return value.filter(row => row && typeof row === "object") as Record<string, unknown>[]
		}
	}
	return []
}

export function HeaderSearchCompactTrigger() {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
						className="border-border/70 bg-card text-muted-foreground hover:border-primary/40 hover:text-primary inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors"
						aria-label="Search invoices and setup"
					/>
				}
			>
				<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4" />
			</TooltipTrigger>
			<TooltipContent>Search sidebar</TooltipContent>
		</Tooltip>
	)
}

export function HeaderSearch({
	allowedRoutes = DEFAULT_SEARCH_ROUTES,
}: {
	allowedRoutes?: readonly string[]
}) {
	const router = useRouter()
	const { data: session } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [open, setOpen] = useState(false)
	const [query, setQuery] = useState("")
	const [liveDataItems, setLiveDataItems] = useState<SidebarSearchItem[]>([])
	const [isLoadingData, setIsLoadingData] = useState(false)
	const [didLoadData, setDidLoadData] = useState(false)
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => {
		setDidLoadData(false)
		setRealtimeRevision(value => value + 1)
	})

	useEffect(() => {
		const handleOpen = () => setOpen(true)
		const handleKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault()
				setOpen(true)
			}
		}
		window.addEventListener(OPEN_EVENT, handleOpen)
		window.addEventListener("keydown", handleKeyDown)
		return () => {
			window.removeEventListener(OPEN_EVENT, handleOpen)
			window.removeEventListener("keydown", handleKeyDown)
		}
	}, [])

	useEffect(() => {
		if (!open || didLoadData) return
		let cancelled = false

		async function loadLiveData() {
			setIsLoadingData(true)
			try {
				const loaded = await Promise.all(
					LIVE_DATA_SOURCES.filter(
						source =>
							canAccessAnyCapability(currentRole, source.capabilities) &&
							canAccessRouteForUser(currentRole, source.href, allowedRoutes)
					).map(async source => {
						try {
							const response = await fetch(`/api/v1/${source.endpoint}`, { cache: "no-store" })
							if (!response.ok) return []
							const json = (await response.json()) as unknown
							return extractRows(json).map((row, index) => normalizeDataRecord(source, row, index))
						} catch {
							return []
						}
					})
				)
				if (!cancelled) {
					setLiveDataItems(loaded.flat())
					setDidLoadData(true)
				}
			} finally {
				if (!cancelled) setIsLoadingData(false)
			}
		}

		void loadLiveData()

		return () => {
			cancelled = true
		}
	}, [allowedRoutes, currentRole, didLoadData, open, realtimeRevision])

	const normalizedQuery = query.trim().toLowerCase()
	const availableItems = useMemo(
		() =>
			[...buildSidebarSearchItems(), ...liveDataItems].filter(item => {
				if (item.capabilities?.length && !canAccessAnyCapability(currentRole, item.capabilities)) {
					return false
				}
				return canAccessRouteForUser(
					currentRole,
					item.href.split("?")[0] ?? item.href,
					allowedRoutes
				)
			}),
		[allowedRoutes, currentRole, liveDataItems]
	)

	const results = useMemo(
		() =>
			availableItems
				.map(item => ({ item, rank: rankResult(item, normalizedQuery) }))
				.filter(entry => (normalizedQuery ? entry.rank > 0 : entry.item.type !== "data"))
				.sort((a, b) => {
					if (b.rank !== a.rank) return b.rank - a.rank
					if (a.item.type !== b.item.type) return a.item.type === "group" ? -1 : 1
					return a.item.title.localeCompare(b.item.title)
				})
				.slice(0, 32)
				.map(entry => entry.item),
		[availableItems, normalizedQuery]
	)
	const sidebarResults = results.filter(item => item.type !== "data")
	const dataResults = results.filter(item => item.type === "data")

	return (
		<>
			<div className="hidden min-w-0 xl:flex xl:max-w-[420px] xl:flex-1">
				<button
					type="button"
					onClick={() => setOpen(true)}
					aria-label="Search invoices and setup"
					aria-keyshortcuts="Meta+K Control+K"
					className="border-border bg-muted/45 text-muted-foreground hover:border-primary/30 hover:text-primary focus-visible:ring-ring flex h-10 w-full items-center gap-2.5 rounded-full border px-3 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
				>
					<span className="inline-flex items-center justify-center">
						<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4 shrink-0" />
					</span>
					<span className="truncate">Search invoices and setup…</span>
					<span className="border-border/80 bg-background/75 text-muted-foreground ml-auto rounded-md border px-2 py-0.5 text-xs font-medium">
						⌘K
					</span>
				</button>
			</div>

			<button
				type="button"
				onClick={() => setOpen(true)}
				className="border-border bg-card text-muted-foreground hover:bg-muted hover:text-primary focus-visible:ring-ring inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] border outline-none focus-visible:ring-2 xl:hidden"
				aria-label="Search invoices and setup"
			>
				<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4" />
			</button>

			<CommandDialog
				open={open}
				onOpenChange={value => {
					setOpen(value)
					if (!value) setQuery("")
				}}
				title="Invoice Search"
				description="Search invoice pages, customers, products, and setup."
				className="border-border/80 bg-card max-w-2xl overflow-hidden border p-0 shadow-2xl"
				showCloseButton
			>
				<Command shouldFilter={false} className="rounded-none bg-transparent p-0">
					<div className="border-border/70 bg-background/70 border-b px-3 py-3">
						<CommandInput
							value={query}
							onValueChange={setQuery}
							placeholder="Search pages, IDs, references, customers, products..."
						/>
					</div>
					<CommandList className="max-h-[min(66dvh,calc(100dvh-8rem))] min-h-0 p-3">
						{isLoadingData ? (
							<div className="text-muted-foreground px-2 pb-2 text-xs">Loading data...</div>
						) : null}
						<CommandEmpty>No page or data found.</CommandEmpty>

						{sidebarResults.length > 0 ? (
							<CommandGroup heading="Sidebar" className="space-y-1.5">
								{sidebarResults.map(item => (
									<CommandItem
										key={item.id}
										value={`${item.title} ${item.subtitle} ${item.description ?? ""}`}
										className="border-border/70 bg-muted/25 data-[selected=true]:text-foreground data-[selected=true]:border-primary/35 data-[selected=true]:bg-primary/[0.07] mb-2 items-start gap-3 rounded-xl border px-3 py-3 shadow-sm"
										onSelect={() => {
											router.push(item.href as Route)
											setOpen(false)
										}}
									>
										<span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold">
											{item.badge}
										</span>
										<div className="flex min-w-0 flex-1 flex-col">
											<div className="flex items-center gap-2">
												<span className="truncate font-semibold">{item.title}</span>
												<span className="border-border/70 text-muted-foreground rounded-full border px-2 py-0.5 text-[10px] font-medium">
													{item.subtitle}
												</span>
											</div>
											{item.description ? (
												<span className="text-muted-foreground mt-1 line-clamp-2 text-xs leading-5">
													{item.description}
												</span>
											) : null}
										</div>
										<CommandShortcut className="tracking-normal">
											{item.type === "group" ? "Group" : "Page"}
										</CommandShortcut>
									</CommandItem>
								))}
							</CommandGroup>
						) : null}

						{dataResults.length > 0 ? (
							<CommandGroup heading="Data" className="space-y-1.5">
								{dataResults.map(item => (
									<CommandItem
										key={item.id}
										value={`${item.title} ${item.subtitle} ${item.description ?? ""}`}
										className="border-border/70 bg-muted/25 data-[selected=true]:text-foreground data-[selected=true]:border-primary/35 data-[selected=true]:bg-primary/[0.07] mb-2 items-start gap-3 rounded-xl border px-3 py-3 shadow-sm"
										onSelect={() => {
											router.push(item.href as Route)
											setOpen(false)
										}}
									>
										<span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl text-[11px] font-bold">
											{item.badge}
										</span>
										<div className="flex min-w-0 flex-1 flex-col">
											<div className="flex items-center gap-2">
												<span className="truncate font-semibold">{item.title}</span>
												<span className="border-border/70 text-muted-foreground rounded-full border px-2 py-0.5 text-[10px] font-medium">
													Record
												</span>
											</div>
											{item.description ? (
												<span className="text-muted-foreground mt-1 line-clamp-2 text-xs leading-5">
													{item.description}
												</span>
											) : null}
										</div>
										<CommandShortcut className="tracking-normal">Data</CommandShortcut>
									</CommandItem>
								))}
							</CommandGroup>
						) : null}
					</CommandList>
				</Command>
			</CommandDialog>
		</>
	)
}
