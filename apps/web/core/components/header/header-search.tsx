"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { SearchIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { Route } from "next"
import { useRouter } from "next/navigation"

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
import { canAccessAnyCapability, extractAppRole } from "@/core/lib/app-access"
import { canAccessRouteUrl } from "@/core/lib/route-access"
import { env } from "@/env"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { FINANCE_MODULES } from "@/features/finance-core/finance-config"
import { authClient } from "@/services/better-auth/auth-client"
import type { AppCapability } from "@repo/contracts"

const OPEN_EVENT = "psms-open-global-search"

type SearchItem = {
	id: string
	type: "page" | "record" | "file"
	title: string
	subtitle?: string
	href?: string
	searchText: string
	capabilities?: AppCapability[]
}

type RecordSource = {
	label: string
	endpoint: string
	pageHref: string
	identityField: string
}

type FileSearchResult = {
	id: string
	name: string
	excerpt: string
	url: string
}

const STATIC_PAGE_ITEMS: SearchItem[] = [
	{ id: "page-pr", type: "page", title: "Purchase Request", subtitle: "GAM Report Page", href: "/reports/pr", searchText: "purchase request pr reports" },
	{ id: "page-ris", type: "page", title: "Requisition and Issue Slip", subtitle: "GAM Report Page", href: "/reports/ris", searchText: "requisition issue slip ris reports" },
	{ id: "page-stock-card", type: "page", title: "Stock Card", subtitle: "GAM Report Page", href: "/reports/stock-card", searchText: "stock card reports" },
	{ id: "page-property-card", type: "page", title: "Property Card", subtitle: "GAM Report Page", href: "/reports/property-card", searchText: "property card reports" },
	{ id: "page-iar", type: "page", title: "Inspection and Acceptance Report", subtitle: "GAM Report Page", href: "/reports/iar", searchText: "inspection acceptance report iar" },
	{ id: "page-ics", type: "page", title: "Inventory Custodian Slip", subtitle: "GAM Report Page", href: "/reports/ics", searchText: "inventory custodian slip ics" },
	{ id: "page-par", type: "page", title: "Property Acknowledgement Receipt", subtitle: "GAM Report Page", href: "/reports/par", searchText: "property acknowledgement receipt par" },
	{ id: "page-rsmi", type: "page", title: "Report of Supplies and Materials Issued", subtitle: "GAM Report Page", href: "/reports/rsmi", searchText: "report supplies materials issued rsmi" },
	{ id: "page-wmr", type: "page", title: "Waste Material Report", subtitle: "GAM Report Page", href: "/reports/wmr", searchText: "waste material report wmr" },
	{ id: "page-rlsddp", type: "page", title: "Report of Lost, Stolen, Damaged or Destroyed Property", subtitle: "GAM Report Page", href: "/reports/rlsddp", searchText: "rlsddp lost stolen damaged destroyed property" },
	{ id: "page-ptr", type: "page", title: "Property Transfer Report", subtitle: "GAM Report Page", href: "/reports/ptr", searchText: "property transfer report ptr" },
	{ id: "page-iirup", type: "page", title: "Inventory and Inspection Report of Unserviceable Property", subtitle: "GAM Report Page", href: "/reports/iirup", searchText: "iirup inventory inspection unserviceable property" },
	{ id: "page-ppelc", type: "page", title: "Property, Plant and Equipment Ledger Card", subtitle: "GAM Report Page", href: "/reports/ppelc", searchText: "ppelc ppe ledger card" },
	{ id: "page-rpcppe", type: "page", title: "Report on the Physical Count of PPE", subtitle: "GAM Report Page", href: "/reports/rpcppe", searchText: "rpcppe physical count ppe" },
	{ id: "page-spc", type: "page", title: "Semi-Expendable Property Card", subtitle: "GAM Report Page", href: "/reports/spc", searchText: "spc semi expendable property card" },
	{ id: "page-splc", type: "page", title: "Semi-Expendable Property Ledger Card", subtitle: "GAM Report Page", href: "/reports/splc", searchText: "splc semi expendable property ledger card" },
	{ id: "page-regspi", type: "page", title: "Registry of Semi-Expendable Property Issued", subtitle: "GAM Report Page", href: "/reports/regspi", searchText: "regspi registry semi expendable property issued" },
	{ id: "page-itr", type: "page", title: "Inventory Transfer Report", subtitle: "GAM Report Page", href: "/reports/itr", searchText: "itr inventory transfer report" },
	{ id: "page-rrsp", type: "page", title: "Receipt of Returned Semi-Expendable Property", subtitle: "GAM Report Page", href: "/reports/rrsp", searchText: "rrsp returned semi expendable property" },
	{ id: "page-rspi", type: "page", title: "Report of Semi-Expendable Property Issued", subtitle: "GAM Report Page", href: "/reports/rspi", searchText: "rspi report semi expendable property issued" },
	{ id: "page-rpcsp", type: "page", title: "Report on the Physical Count of Semi-Expendable Property", subtitle: "GAM Report Page", href: "/reports/rpcsp", searchText: "rpcsp physical count semi expendable property" },
	{ id: "page-iirusp", type: "page", title: "Inventory and Inspection Report of Unserviceable Semi-Expendable Property", subtitle: "GAM Report Page", href: "/reports/iirusp", searchText: "iirusp unserviceable semi expendable property" },
]

const LGU_PAGE_ITEMS: SearchItem[] = [
	{
		id: "page-lgu-permits",
		type: "page",
		title: "Permits and Clearances",
		subtitle: "LGU Services",
		href: "/lgu/permits",
		searchText: "lgu permits clearances application review evaluation payment issuance monitoring",
		capabilities: ["workspace.lgu_permits"],
	},
	{
		id: "page-lgu-fms",
		type: "page",
		title: "Financial Management",
		subtitle: "LGU Services",
		href: "/lgu/fms",
		searchText: "financial management fms lgu finance budgets funds revenue expenditures audit",
		capabilities: ["workspace.finance_core"],
	},
	...FINANCE_MODULES.map<SearchItem>(module => ({
		id: `page-lgu-fms-${module.slug}`,
		type: "page",
		title: module.title,
		subtitle: "Financial Management Module",
		href: `/lgu/fms/${module.slug}`,
		searchText: `${module.title} ${module.description} ${module.sourceDocumentTypes.join(" ")} lgu fms finance core`.toLowerCase(),
		capabilities: [`module.finance_core.${module.slug}` as AppCapability],
	})),
]

const ACCOUNTING_PAGE_ITEMS: SearchItem[] = [
	{
		id: "page-accounting",
		type: "page",
		title: "Quanby POS + Accounting",
		subtitle: "BIR POS + Accounting Modules",
		href: "/accounting",
		searchText: `quanby bir pos accounting workspace ${ACCOUNTING_MODULES.map(module => module.shortTitle).join(" ")}`.toLowerCase(),
		capabilities: ["sales.invoice_receipt", "accounting.general_ledger", "reports.bir"],
	},
	...ACCOUNTING_MODULES.map<SearchItem>(module => ({
		id: `page-accounting-${module.slug}`,
		type: "page",
		title: module.title,
		subtitle: module.category,
		href: `/accounting/${module.slug}`,
		searchText: `${module.title} ${module.shortTitle} ${module.description} ${module.capabilities.join(" ")} ${module.linkedPages.map(link => link.label).join(" ")}`.toLowerCase(),
		capabilities: [module.accessCapability],
	})),
]

const PAGE_ITEMS: SearchItem[] = [...STATIC_PAGE_ITEMS, ...ACCOUNTING_PAGE_ITEMS]

const RECORD_SOURCES: RecordSource[] = [
	{ label: "Purchase Request", endpoint: "purchase-requests", pageHref: "/reports/pr", identityField: "prNo" },
	{ label: "Requisition and Issue Slip", endpoint: "requisition-and-issue-slips", pageHref: "/reports/ris", identityField: "risNo" },
	{ label: "Stock Card", endpoint: "stock-cards", pageHref: "/reports/stock-card", identityField: "stockNo" },
	{ label: "Property Card", endpoint: "property-cards", pageHref: "/reports/property-card", identityField: "propertyNo" },
	{ label: "Inspection and Acceptance Report", endpoint: "inspection-and-acceptance-reports", pageHref: "/reports/iar", identityField: "iarNo" },
	{ label: "Inventory Custodian Slip", endpoint: "inventory-custodian-slips", pageHref: "/reports/ics", identityField: "icsNo" },
	{ label: "Property Acknowledgement Receipt", endpoint: "property-acknowledgement-receipts", pageHref: "/reports/par", identityField: "parNo" },
	{ label: "Report of Supplies and Materials Issued", endpoint: "report-of-supplies-and-materials-issued", pageHref: "/reports/rsmi", identityField: "rsmiNo" },
	{ label: "Waste Material Report", endpoint: "waste-material-reports", pageHref: "/reports/wmr", identityField: "wmrNo" },
	{ label: "Report of Lost, Stolen, Damaged or Destroyed Property", endpoint: "rlsddp-reports", pageHref: "/reports/rlsddp", identityField: "rlsddpNo" },
	{ label: "Property Transfer Report", endpoint: "property-transfer-reports", pageHref: "/reports/ptr", identityField: "ptrNo" },
	{ label: "Inventory and Inspection Report of Unserviceable Property", endpoint: "iirup-reports", pageHref: "/reports/iirup", identityField: "iirupNo" },
	{ label: "Property, Plant and Equipment Ledger Card", endpoint: "ppelc-reports", pageHref: "/reports/ppelc", identityField: "ppelcNo" },
	{ label: "Report on the Physical Count of PPE", endpoint: "rpcppe-reports", pageHref: "/reports/rpcppe", identityField: "rpcppeNo" },
	{ label: "Semi-Expendable Property Card", endpoint: "spc-reports", pageHref: "/reports/spc", identityField: "spcNo" },
	{ label: "Semi-Expendable Property Ledger Card", endpoint: "splc-reports", pageHref: "/reports/splc", identityField: "splcNo" },
	{ label: "Registry of Semi-Expendable Property Issued", endpoint: "reg-spi-reports", pageHref: "/reports/regspi", identityField: "regspiNo" },
	{ label: "Inventory Transfer Report", endpoint: "itr-reports", pageHref: "/reports/itr", identityField: "itrNo" },
	{ label: "Receipt of Returned Semi-Expendable Property", endpoint: "rrsp-reports", pageHref: "/reports/rrsp", identityField: "rrspNo" },
	{ label: "Report of Semi-Expendable Property Issued", endpoint: "rspi-reports", pageHref: "/reports/rspi", identityField: "rspiNo" },
	{ label: "Report on the Physical Count of Semi-Expendable Property", endpoint: "rpcsp-reports", pageHref: "/reports/rpcsp", identityField: "rpcspNo" },
	{ label: "Inventory and Inspection Report of Unserviceable Semi-Expendable Property", endpoint: "iirusp-reports", pageHref: "/reports/iirusp", identityField: "iiruspNo" },
	{ label: "Quanby POS + Accounting", endpoint: "lgu-fms", pageHref: "/accounting", identityField: "referenceNo" },
]

function buildApiBase() {
	const baseUrl = env.NEXT_PUBLIC_API_BASE_URL.replace(/\/+$/, "")
	const apiBase = /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`
	const apiVersion = env.NEXT_PUBLIC_API_VERSION.replace(/^\/+|\/+$/g, "")
	return `${apiBase}/${apiVersion}`
}

function rankResult(item: SearchItem, query: string) {
	if (!query) return 1
	const haystack = item.searchText
	if (item.title.toLowerCase().startsWith(query)) return 100
	if (haystack.startsWith(query)) return 80
	if (haystack.includes(query)) return 60
	return 0
}

function normalizeRecord(source: RecordSource, row: unknown, index: number): SearchItem {
	const asRecord = (row ?? {}) as Record<string, unknown>
	const values = Object.values(asRecord)
	const primary = asRecord[source.identityField] ?? asRecord.id ?? `Record ${index + 1}`
	const status = typeof asRecord.status === "string" ? asRecord.status : "No status"
	return {
		id: `record-${source.endpoint}-${String(asRecord.id ?? index)}`,
		type: "record",
		title: `${source.label}: ${String(primary)}`,
		subtitle: `Status: ${status}`,
		href: source.pageHref,
		searchText: `${source.label} ${values.map(value => String(value ?? "")).join(" ")}`.toLowerCase(),
	}
}

export function HeaderSearchCompactTrigger() {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						type="button"
						onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
						className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border/70 bg-card text-muted-foreground transition-colors hover:text-foreground"
						aria-label="Open search"
					/>
				}
			>
				<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4" />
			</TooltipTrigger>
			<TooltipContent>Search</TooltipContent>
		</Tooltip>
	)
}

export function HeaderSearch() {
	const router = useRouter()
	const { data: session } = authClient.useSession()
	const currentRole = extractAppRole(session?.user)
	const [open, setOpen] = useState(false)
	const [query, setQuery] = useState("")
	const [records, setRecords] = useState<SearchItem[]>([])
	const [files, setFiles] = useState<SearchItem[]>([])
	const [loadingRecords, setLoadingRecords] = useState(false)
	const [loadingFiles, setLoadingFiles] = useState(false)
	const [didHydrateRecords, setDidHydrateRecords] = useState(false)
	const recordResultsCache = useRef(new Map<string, SearchItem[]>())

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
		if (!open || didHydrateRecords) return
		let cancelled = false

		async function loadRecords() {
			setLoadingRecords(true)
			try {
				const apiBase = buildApiBase()
				const data = await Promise.all(
					RECORD_SOURCES.map(async source => {
						try {
							const response = await fetch(`${apiBase}/${source.endpoint}`, { credentials: "include", cache: "no-store" })
							if (!response.ok) return []
							const json = (await response.json()) as unknown
							if (!Array.isArray(json)) return []
							return json.map((row, index) => normalizeRecord(source, row, index))
						} catch {
							return []
						}
					}),
				)
				if (!cancelled) {
					setRecords(data.flat())
					setDidHydrateRecords(true)
				}
			} finally {
				if (!cancelled) setLoadingRecords(false)
			}
		}

		void loadRecords()

		return () => {
			cancelled = true
		}
	}, [open, didHydrateRecords])

	useEffect(() => {
		const trimmed = query.trim()
		if (!open || trimmed.length < 2) {
			setFiles([])
			return
		}

		let cancelled = false
		const timer = window.setTimeout(async () => {
			setLoadingFiles(true)
			try {
				const response = await fetch(`/api/search/files?q=${encodeURIComponent(trimmed)}`, { cache: "no-store" })
				if (!response.ok) {
					if (!cancelled) setFiles([])
					return
				}
				const body = (await response.json()) as { items?: FileSearchResult[] }
				const normalized = (body.items ?? []).map(item => ({
					id: `file-${item.id}`,
					type: "file" as const,
					title: item.name,
					subtitle: item.excerpt,
					href: item.url,
					searchText: `${item.name} ${item.excerpt}`.toLowerCase(),
				}))
				if (!cancelled) setFiles(normalized.slice(0, 8))
			} finally {
				if (!cancelled) setLoadingFiles(false)
			}
		}, 160)

		return () => {
			cancelled = true
			window.clearTimeout(timer)
		}
	}, [open, query])

	const normalizedQuery = query.trim().toLowerCase()
	const availablePageItems = useMemo(
		() =>
			PAGE_ITEMS.filter(item => {
				if (item.capabilities?.length) {
					return canAccessAnyCapability(currentRole, item.capabilities)
				}
				if (item.href) {
					return canAccessRouteUrl(currentRole, item.href)
				}
				return true
			}),
		[currentRole],
	)

	const pageResults = useMemo(() => {
		const sorted = availablePageItems
			.map(item => ({ item, rank: rankResult(item, normalizedQuery) }))
			.filter(entry => (normalizedQuery ? entry.rank > 0 : true))
			.sort((a, b) => b.rank - a.rank)
			.slice(0, 8)
			.map(entry => entry.item)
		return sorted
	}, [availablePageItems, normalizedQuery])

	const recordResults = useMemo(() => {
		if (!normalizedQuery) return []
		const cached = recordResultsCache.current.get(normalizedQuery)
		if (cached) return cached
		const ranked = records
			.map(item => ({ item, rank: rankResult(item, normalizedQuery) }))
			.filter(entry => entry.rank > 0)
			.sort((a, b) => b.rank - a.rank)
			.slice(0, 12)
			.map(entry => entry.item)
		recordResultsCache.current.set(normalizedQuery, ranked)
		return ranked
	}, [records, normalizedQuery])

	const isLoading = loadingRecords || loadingFiles

	return (
		<>
			<div className="hidden md:flex md:flex-1 md:justify-center">
				<button
					type="button"
					onClick={() => setOpen(true)}
					className="group flex h-9 w-full max-w-md items-center gap-2 rounded-full border border-border/70 bg-card/80 px-3 text-sm text-muted-foreground shadow-sm transition-all duration-200 hover:bg-card hover:text-foreground"
				>
					<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground/85" />
					<span className="truncate">Search pages, records, files...</span>
					<span className="ml-auto rounded-md border border-border/80 bg-background/75 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
						⌘K
					</span>
				</button>
			</div>

			<button
				type="button"
				onClick={() => setOpen(true)}
				className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/70 bg-card/85 text-muted-foreground"
				aria-label="Open global search"
			>
				<HugeiconsIcon icon={SearchIcon} strokeWidth={2} className="size-4" />
			</button>

			<CommandDialog
				open={open}
				onOpenChange={value => {
					setOpen(value)
					if (!value) setQuery("")
				}}
				title="Global Search"
				description="Search pages, records, and files."
				className="max-w-3xl overflow-hidden border border-border/80 bg-card/98 p-0 shadow-2xl"
				showCloseButton
			>
				<Command shouldFilter={false} className="rounded-none p-0">
					<div className="border-b border-border/70 px-2 py-2">
						<CommandInput
							value={query}
							onValueChange={setQuery}
							placeholder="Search anything: pages, records, files..."
						/>
					</div>
					<CommandList className="max-h-[66vh] space-y-2.5 p-3">
						{isLoading && <div className="px-2 py-2 text-xs text-muted-foreground">Searching...</div>}
						<CommandEmpty>No results found.</CommandEmpty>

						{pageResults.length > 0 && (
							<CommandGroup heading="Pages" className="space-y-1">
								{pageResults.map(item => (
									<CommandItem
										key={item.id}
										value={`${item.title} ${item.subtitle ?? ""}`}
										className="mb-2 items-start rounded-lg border border-border/70 bg-muted/25 px-3 py-3 data-[selected=true]:border-primary/35 data-[selected=true]:bg-primary/12"
										onSelect={() => {
											if (item.href) router.push(item.href as Route)
											setOpen(false)
										}}
									>
										<div className="flex min-w-0 flex-1 flex-col">
											<span className="truncate font-medium">{item.title}</span>
											{item.subtitle ? <span className="mt-0.5 text-xs text-muted-foreground">{item.subtitle}</span> : null}
										</div>
										<CommandShortcut>Page</CommandShortcut>
									</CommandItem>
								))}
							</CommandGroup>
						)}

						{recordResults.length > 0 && (
							<CommandGroup heading="Records" className="space-y-1">
								{recordResults.map(item => (
									<CommandItem
										key={item.id}
										value={`${item.title} ${item.subtitle ?? ""}`}
										className="mb-2 items-start rounded-lg border border-border/70 bg-muted/25 px-3 py-3 data-[selected=true]:border-primary/35 data-[selected=true]:bg-primary/12"
										onSelect={() => {
											if (item.href) router.push(item.href as Route)
											setOpen(false)
										}}
									>
										<div className="flex min-w-0 flex-1 flex-col">
											<span className="truncate font-medium">{item.title}</span>
											{item.subtitle ? <span className="mt-0.5 text-xs text-muted-foreground">{item.subtitle}</span> : null}
										</div>
										<CommandShortcut>Record</CommandShortcut>
									</CommandItem>
								))}
							</CommandGroup>
						)}

						{files.length > 0 && (
							<CommandGroup heading="Files" className="space-y-1">
								{files.map(item => (
									<CommandItem
										key={item.id}
										value={`${item.title} ${item.subtitle ?? ""}`}
										className="mb-2 items-start rounded-lg border border-border/70 bg-muted/25 px-3 py-3 data-[selected=true]:border-primary/35 data-[selected=true]:bg-primary/12"
										onSelect={() => {
											if (item.href) window.open(item.href, "_blank", "noopener,noreferrer")
										}}
									>
										<div className="flex min-w-0 flex-1 flex-col">
											<span className="truncate font-medium">{item.title}</span>
											{item.subtitle ? <span className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{item.subtitle}</span> : null}
										</div>
										<CommandShortcut>File</CommandShortcut>
									</CommandItem>
								))}
							</CommandGroup>
						)}
					</CommandList>
				</Command>
			</CommandDialog>
		</>
	)
}
