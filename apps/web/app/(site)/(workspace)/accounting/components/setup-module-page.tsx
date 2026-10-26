"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
	ArrowLeft01Icon,
	ArrowRight01Icon,
	CheckmarkCircle02Icon,
	LogoutIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import type { AppCapability } from "@repo/contracts"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"
import { ModulePagination, ModuleTableShell } from "@/features/gam/components/module-primitives"

import { CompanyLogoUpload } from "./company-logo-upload"
import { SetupLoadingSkeleton } from "./setup-loading-skeleton"
import { useSetupOnboardingMode } from "./setup-onboarding-context"

export type SetupRecord = {
	id: string
	referenceNo: string
	status: string
	[key: string]: string
}

export type SetupColumn = {
	key: string
	label: string
	subKey?: string
	format?: "text" | "currency" | "number" | "status"
}

export type SetupTab = {
	value: string
	label: string
}

export type SetupFormField = {
	key: string
	label: string
	type?: "text" | "textarea" | "select" | "number" | "date" | "image"
	required?: boolean
	readOnly?: boolean
	options?: readonly string[]
	placeholder?: string
	visibleWhen?: (draft: SetupRecord) => boolean
}

export type SetupRequirement = {
	label: string
	detail: string
	met: boolean
}

export type SetupMetric = {
	label: string
	value: string
	detail: string
	icon?: ReactNode
}

export type SetupPreviewSection = {
	title: string
	fields: readonly string[]
}

export type SetupModulePageProps = {
	embeddedCreate?: { onClose: () => void }
	title: string
	shortTitle: string
	description: string
	category: string
	accessCapability: AppCapability
	setupStep?: "company" | "accounts" | "tax"
	prefix: string
	records: SetupRecord[]
	columns: SetupColumn[]
	tabs?: readonly SetupTab[]
	columnsByTab?: Record<string, SetupColumn[]>
	fields: SetupFormField[]
	metrics: (records: SetupRecord[]) => SetupMetric[]
	requirements: SetupRequirement[] | ((records: SetupRecord[]) => SetupRequirement[])
	previewSections: SetupPreviewSection[]
	validationNotes: readonly string[]
	auditEvents: readonly string[]
	seedNotes: readonly string[]
	linkedActions?: readonly { label: string; href: string; note: string }[]
	formDescription?: string
	beforeContent?: ReactNode
	profileLayout?: boolean
	showOnboardingRecords?: boolean
	defaultDraft?: Partial<SetupRecord>
	onboardingDefaultDraft?: Partial<SetupRecord>
	maxRecords?: number
	validateDraft?: (draft: SetupRecord, rows: SetupRecord[]) => string | null
	deriveDraft?: (draft: SetupRecord, changedKey?: string) => SetupRecord
	canArchive?: (record: SetupRecord, rows: SetupRecord[]) => string | null
	initialLoad?: () => Promise<SetupRecord[]>
	onSave?: (draft: SetupRecord, mode: "create" | "edit") => Promise<string | null>
	onArchive?: (record: SetupRecord) => Promise<string | null>
	onRestore?: (record: SetupRecord) => Promise<string | null>
	restoreStatus?: "Draft" | "Active"
	fieldOptions?: Record<string, string[]>
}

const DEFAULT_STATUSES = ["All", "Draft", "Active", "For Review", "Archived"] as const
const PAGE_SIZE = 10
const SETUP_FLOW_STEPS = [
	{
		label: "Company",
		title: "Company Profile",
		href: "/accounting/company-profile",
	},
	{
		label: "Accounts",
		title: "Chart of Accounts",
		href: "/accounting/chart-of-accounts",
	},
	{
		label: "Tax",
		title: "Tax Configuration",
		href: "/accounting/tax-configuration",
	},
	{
		label: "Template",
		title: "Invoice Template",
		href: "/accounting/receipt-template",
	},
	{
		label: "Opening",
		title: "Opening Trial Balance",
		href: "/accounting/opening-trial-balance",
	},
] as const

export function SetupOnboardingShell({
	title,
	description,
	children,
	maxWidth = "max-w-5xl",
}: {
	title: string
	description: string
	children: ReactNode
	maxWidth?: string
}) {
	const pathname = usePathname()
	const signOutMutation = useSignOutMutation()
	const activeStepIndex = Math.max(
		0,
		SETUP_FLOW_STEPS.findIndex(
			step => pathname === step.href || pathname.startsWith(`${step.href}/`)
		)
	)

	return (
		<main className="text-foreground min-h-screen bg-[image:var(--setup-background)] px-4 py-5 md:px-8 md:py-8">
			<div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
				<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
					<div className="flex items-center gap-3">
						<div className="bg-background rounded-2xl border p-2 shadow-sm">
							<Image src="/quanby.png" alt="Quanby" width={44} height={44} priority />
						</div>
						<div>
							<div className="text-foreground text-lg font-semibold">Quanby POS + Accounting</div>
							<div className="text-foreground text-sm">Initial workspace setup</div>
						</div>
					</div>
					<div className="flex w-fit flex-wrap items-center gap-2">
						<Badge
							variant="outline"
							className="bg-background text-foreground dark:border-border border-slate-200"
						>
							Step {activeStepIndex + 1} of {SETUP_FLOW_STEPS.length}
						</Badge>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => signOutMutation.mutate()}
							disabled={signOutMutation.isPending}
							className="dark:bg-card border-[#204888]/15 bg-white text-[#204888] shadow-sm hover:border-[#d72f35]/30 hover:bg-[#ff4040]/10 hover:text-[#d72f35] dark:text-blue-300 dark:hover:text-rose-400"
						>
							<HugeiconsIcon icon={LogoutIcon} className="size-4" />
							{signOutMutation.isPending ? "Logging out..." : "Log out"}
						</Button>
					</div>
				</header>

				<nav className="bg-background/95 dark:border-border overflow-x-auto rounded-2xl border border-slate-200 p-2 shadow-sm backdrop-blur">
					<div className="grid min-w-220 grid-cols-5 gap-2">
						{SETUP_FLOW_STEPS.map((step, index) => {
							const isActive = index === activeStepIndex
							const isDone = index < activeStepIndex
							return (
								<Link
									key={step.href}
									href={step.href}
									className={`rounded-xl border px-3 py-3 text-left transition ${
										isActive
											? "border-[#d72f35] bg-[#d72f35] text-white shadow-sm shadow-[#ff4040]/20"
											: isDone
												? "border-[#204888]/20 bg-[#204888]/10 text-[#204888] dark:text-blue-300"
												: "bg-background dark:border-border border-slate-200 text-slate-700 hover:bg-[#204888]/5 dark:text-slate-300"
									}`}
								>
									<div className="flex items-center gap-2">
										<span
											className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
												isActive
													? "dark:bg-card bg-white text-[#d72f35] dark:text-rose-400"
													: isDone
														? "bg-[#204888] text-white"
														: "dark:bg-muted/65 bg-slate-100 text-slate-500 dark:text-slate-400"
											}`}
										>
											{isDone ? (
												<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" />
											) : (
												index + 1
											)}
										</span>
										<span className="truncate text-sm font-semibold">{step.label}</span>
									</div>
									<div
										className={`mt-1 truncate text-xs ${
											isActive ? "text-white/85" : "text-slate-500 dark:text-slate-400"
										}`}
									>
										{step.title}
									</div>
								</Link>
							)
						})}
					</div>
				</nav>

				<section
					className={`mx-auto w-full ${maxWidth} bg-background overflow-hidden rounded-3xl border shadow-2xl shadow-slate-900/10`}
				>
					<div className="border-b px-5 py-5 md:px-7">
						<div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
							<div>
								<Badge className="bg-[#204888] text-white hover:bg-[#204888]">Required setup</Badge>
								<h1 className="text-foreground mt-3 text-2xl font-semibold tracking-tight md:text-3xl">
									{title}
								</h1>
								<p className="mt-2 max-w-2xl text-sm text-slate-600 md:text-base dark:text-slate-300">
									{description}
								</p>
							</div>
						</div>
					</div>

					{children}
				</section>
			</div>
		</main>
	)
}

function parseNumeric(value: string | undefined) {
	const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, ""))
	return Number.isFinite(parsed) ? parsed : 0
}

function formatCurrency(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return new Intl.NumberFormat("en-PH", {
		style: "currency",
		currency: "PHP",
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(amount)
}

function formatNumber(value: string | number | undefined) {
	const amount = typeof value === "number" ? value : parseNumeric(value)
	return amount.toLocaleString("en-PH")
}

function formatValue(value: string | undefined, format: SetupColumn["format"] = "text") {
	if (!value) return "-"
	if (format === "currency") return formatCurrency(value)
	if (format === "number") return formatNumber(value)
	return value
}

function getStatusChipClass(status: string) {
	const normalized = status.trim().toLowerCase()
	if (["active", "complete", "completed", "online", "good standing"].includes(normalized)) {
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	}
	if (["for review", "watchlist", "draft"].includes(normalized)) {
		return "bg-amber-100 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300"
	}
	if (["archived", "inactive", "blocked", "offline"].includes(normalized)) {
		return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	}
	return "bg-slate-100 dark:bg-muted/65 text-slate-700 dark:text-slate-300"
}

function makeEmptyDraft(fields: SetupFormField[], status = "Draft") {
	return fields.reduce<SetupRecord>(
		(draft, field) => {
			draft[field.key] = ""
			return draft
		},
		{ id: "", referenceNo: "", status }
	)
}

function makeDraft(fields: SetupFormField[], defaultDraft?: Partial<SetupRecord>) {
	const draft = makeEmptyDraft(fields)
	for (const [key, value] of Object.entries(defaultDraft ?? {})) {
		draft[key] = value ?? ""
	}
	return draft
}

function nextReference(prefix: string, rows: SetupRecord[]) {
	const next = rows.length + 1
	return `${prefix}-2026-${String(next).padStart(4, "0")}`
}

function categoryHref(category: string) {
	return `/accounting?category=${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
}

export function SetupModulePage({
	embeddedCreate,
	title,
	shortTitle,
	description,
	category,
	accessCapability,
	setupStep,
	prefix,
	records,
	columns,
	tabs = [],
	columnsByTab,
	fields,
	previewSections,
	linkedActions = [],
	formDescription,
	beforeContent,
	profileLayout = false,
	showOnboardingRecords = false,
	defaultDraft,
	onboardingDefaultDraft,
	maxRecords,
	validateDraft,
	deriveDraft,
	canArchive,
	initialLoad,
	onSave,
	onArchive,
	onRestore,
	restoreStatus,
	fieldOptions,
}: SetupModulePageProps) {
	const { data: session, isPending } = authClient.useSession()
	const isOnboarding = useSetupOnboardingMode()
	const pathname = usePathname()
	const router = useRouter()
	const signOutMutation = useSignOutMutation()
	const draftDefaults = isOnboarding ? (onboardingDefaultDraft ?? defaultDraft) : defaultDraft
	const [hasMounted, setHasMounted] = useState(false)
	const [recordsLoading, setRecordsLoading] = useState(Boolean(initialLoad))
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<SetupRecord[]>(() => (initialLoad ? [] : records))
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<(typeof DEFAULT_STATUSES)[number]>("All")
	const [activeTab, setActiveTab] = useState(tabs[0]?.value ?? "All")
	const [page, setPage] = useState(1)
	const [dialogMode, setDialogMode] = useState<"create" | "edit" | "view" | null>(
		embeddedCreate ? "create" : null
	)
	const [selectedRecord, setSelectedRecord] = useState<SetupRecord | null>(null)
	const [pendingRowAction, setPendingRowAction] = useState<{
		type: "archive" | "restore"
		record: SetupRecord
	} | null>(null)
	const [draft, setDraft] = useState<SetupRecord>(() =>
		deriveDraft ? deriveDraft(makeDraft(fields, draftDefaults)) : makeDraft(fields, draftDefaults)
	)
	const [formError, setFormError] = useState<string | null>(null)
	const [savedStepAt, setSavedStepAt] = useState<string | null>(null)
	const [rowActionError, setRowActionError] = useState<string | null>(null)
	const [isCompletingSetup, setIsCompletingSetup] = useState(false)
	const [isSaving, setIsSaving] = useState(false)
	const [isUploadingImage, setIsUploadingImage] = useState(false)
	const [isRowActionSaving, setIsRowActionSaving] = useState(false)
	const persistedRecordModule = setupStep === "accounts" || setupStep === "tax" ? setupStep : null
	const restoredStatus = restoreStatus ?? (persistedRecordModule ? "Active" : "Draft")
	const mutationPending = useRef(false)
	const snapshotRevision = useRef(0)

	useRealtimeRefresh(
		async () => {
			if (!initialLoad || mutationPending.current) return
			const revision = snapshotRevision.current
			const loaded = await initialLoad()
			if (!mutationPending.current && revision === snapshotRevision.current) setRows(loaded)
		},
		{ enabled: Boolean(initialLoad) && !isSaving && !isCompletingSetup && !isRowActionSaving }
	)

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: "Quanby POS + Accounting", href: "/accounting" },
		{ label: category, href: categoryHref(category) },
		{ label: shortTitle },
	]

	const filteredRows = useMemo(() => {
		const query = search.trim().toLowerCase()
		return rows.filter(row => {
			const matchesStatus = statusFilter === "All" || row.status === statusFilter
			const matchesTab = activeTab === "All" || row.type === activeTab
			const matchesSearch =
				query.length === 0 || Object.values(row).join(" ").toLowerCase().includes(query)
			return matchesStatus && matchesTab && matchesSearch
		})
	}, [rows, search, statusFilter, activeTab])
	const visibleColumns = columnsByTab?.[activeTab] ?? columns

	const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE))
	const pageRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
	const activeStepIndex = Math.max(
		0,
		SETUP_FLOW_STEPS.findIndex(
			step => pathname === step.href || pathname.startsWith(`${step.href}/`)
		)
	)
	const previousStep = activeStepIndex > 0 ? SETUP_FLOW_STEPS[activeStepIndex - 1] : null
	const nextStep =
		activeStepIndex < SETUP_FLOW_STEPS.length - 1 ? SETUP_FLOW_STEPS[activeStepIndex + 1] : null
	const canCreateRecord = maxRecords === undefined || rows.length < maxRecords
	const profileRecord = rows.find(row => row.status === "Active") ?? rows[0]
	const fieldByKey = useMemo(
		() => new Map(fields.map(field => [field.key, field] as const)),
		[fields]
	)
	const maxRecordsMessage =
		maxRecords === 1
			? `${shortTitle} is limited to one record. Edit the existing profile instead.`
			: `${shortTitle} is limited to ${maxRecords} records.`

	useEffect(() => {
		setHasMounted(true)
	}, [])

	useEffect(() => {
		if (!initialLoad) return
		let active = true
		const revision = snapshotRevision.current
		;(async () => {
			if (isOnboarding && showOnboardingRecords && setupStep) {
				const response = await fetch("/api/v1/setup/initialize-records", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ module: setupStep }),
				})
				if (!response.ok)
					throw new Error("Unable to load setup records. Save Company Profile first.")
			}
			return initialLoad()
		})()
			.then(loaded => {
				if (!active || revision !== snapshotRevision.current) return
				// Render only records returned for the authenticated company.
				setRows(loaded)
				if (isOnboarding && profileLayout && loaded[0]) {
					setSelectedRecord(loaded[0])
					setDraft(deriveDraft ? deriveDraft({ ...loaded[0] }) : { ...loaded[0] })
				}
			})
			.catch(error => {
				if (active) setFormError(error instanceof Error ? error.message : "Unable to load records.")
			})
			.finally(() => {
				if (active) setRecordsLoading(false)
			})
		return () => {
			active = false
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	async function deleteOnboardingRecord(record: SetupRecord) {
		if (mutationPending.current) return
		mutationPending.current = true
		snapshotRevision.current++
		setIsRowActionSaving(true)
		setFormError(null)
		try {
			const response = await fetch(`/api/v1/setup/records/${setupStep}/${record.id}`, {
				method: "DELETE",
			})
			const payload = await response.json().catch(() => null)
			if (!response.ok)
				throw new Error(payload?.error?.message || payload?.message || "Unable to delete record.")
			setRows(current => current.filter(row => row.id !== record.id))
			const codeKey = setupStep === "accounts" ? "accountCode" : "code"
			// A matching unsaved draft would otherwise recreate this row on Continue.
			if (
				selectedRecord?.id === record.id ||
				String(draft[codeKey] ?? "").trim() === String(record[codeKey] ?? "").trim()
			)
				resetDraft()
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Unable to delete record.")
		} finally {
			mutationPending.current = false
			setIsRowActionSaving(false)
		}
	}

	function resetDraft() {
		setDraft(
			deriveDraft ? deriveDraft(makeDraft(fields, draftDefaults)) : makeDraft(fields, draftDefaults)
		)
		setSelectedRecord(null)
		setFormError(null)
	}

	function updateDraftValue(key: string, value: string) {
		setSavedStepAt(null)
		setDraft(current => {
			const next = { ...current, [key]: value }
			return deriveDraft ? deriveDraft(next, key) : next
		})
	}

	function fieldLabel(key: string) {
		return fieldByKey.get(key)?.label ?? key
	}

	function openCreate() {
		if (!canCreateRecord) {
			setRowActionError(maxRecordsMessage)
			return
		}
		resetDraft()
		if (showOnboardingRecords)
			setDraft(current => ({ ...current, accountCode: "", accountName: "", code: "", name: "" }))
		setDialogMode("create")
	}

	function openEdit(record: SetupRecord) {
		setSelectedRecord(record)
		const normalized = {
			...record,
			effectiveFrom: String(record.effectiveFrom ?? "").slice(0, 10),
			effectiveTo: String(record.effectiveTo ?? "").slice(0, 10),
		}
		setDraft(deriveDraft ? deriveDraft(normalized) : normalized)
		setFormError(null)
		setDialogMode("edit")
	}

	function openView(record: SetupRecord) {
		setSelectedRecord(record)
		setDraft(deriveDraft ? deriveDraft({ ...record }) : { ...record })
		setFormError(null)
		setDialogMode("view")
	}

	async function saveRecordStatus(
		record: SetupRecord,
		status: "Archived" | "Active" | "Draft",
		save?: (record: SetupRecord) => Promise<string | null>
	) {
		setRowActionError(null)
		const action = status === "Archived" ? "archive" : "restore"
		const saveStatus =
			save ??
			(onSave && !isOnboarding
				? (record: SetupRecord) => onSave({ ...record, status }, "edit")
				: undefined)
		try {
			if (saveStatus) {
				const error = await saveStatus(record)
				if (error) throw new Error(error)
			} else if (persistedRecordModule) {
				const response = await fetch(
					`/api/v1/setup/records/${persistedRecordModule}/${encodeURIComponent(record.id)}/status`,
					{
						method: "PATCH",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify({ status }),
					}
				)
				if (!response.ok) {
					const payload = await response.json().catch(() => null)
					throw new Error(
						payload?.error?.message || payload?.message || `Unable to ${action} this record.`
					)
				}
			} else {
				throw new Error(`Unable to ${action} this record. Reload and try again.`)
			}
			// Change the table only after the server has accepted the action.
			setRows(current => current.map(row => (row.id === record.id ? { ...row, status } : row)))
			if (initialLoad) {
				try {
					setRows(await initialLoad())
				} catch {
					setRowActionError("Saved successfully, but the table could not refresh. Please reload.")
				}
			}
			return true
		} catch (error) {
			setRowActionError(error instanceof Error ? error.message : `Unable to ${action} this record.`)
			return false
		}
	}

	async function archiveRecord(record: SetupRecord) {
		const error = canArchive?.(record, rows)
		if (error) {
			setRowActionError(error)
			return false
		}
		return saveRecordStatus(record, "Archived", onArchive)
	}

	async function restoreRecord(record: SetupRecord) {
		return saveRecordStatus(record, restoredStatus, onRestore)
	}

	async function confirmPendingRowAction() {
		if (!pendingRowAction || mutationPending.current) return
		mutationPending.current = true
		snapshotRevision.current++
		setIsRowActionSaving(true)
		try {
			const success =
				pendingRowAction.type === "archive"
					? await archiveRecord(pendingRowAction.record)
					: await restoreRecord(pendingRowAction.record)
			if (success) setPendingRowAction(null)
		} finally {
			mutationPending.current = false
			setIsRowActionSaving(false)
		}
	}

	function validateRequiredFields(nextDraft: SetupRecord) {
		const missing = fields.find(
			field =>
				field.required &&
				(field.visibleWhen?.(nextDraft) ?? true) &&
				!String(nextDraft[field.key] ?? "").trim()
		)
		if (missing) return `${missing.label} is required.`
		return validateDraft?.(nextDraft, rows) ?? null
	}

	function draftHasInput(nextDraft: SetupRecord) {
		const defaultValues = makeDraft(fields, draftDefaults)
		return fields.some(field => {
			const value = String(nextDraft[field.key] ?? "").trim()
			const defaultValue = String(defaultValues[field.key] ?? "").trim()
			return value.length > 0 && value !== defaultValue
		})
	}

	async function saveDraft(
		options: {
			closeDialog?: boolean
			advance?: boolean
			resetAfterSave?: boolean
			skipEmptyDraftIfComplete?: boolean
		} = {}
	) {
		if (mutationPending.current) return false
		if (isUploadingImage) {
			setFormError("Please wait for the logo upload to finish.")
			return false
		}
		mutationPending.current = true
		snapshotRevision.current++
		setIsSaving(true)
		setIsCompletingSetup(Boolean(setupStep))
		try {
			if (options.skipEmptyDraftIfComplete && !selectedRecord && !draftHasInput(draft)) {
				return await persistSetupStep({} as SetupRecord)
			}

			const nextDraft = deriveDraft ? deriveDraft(draft) : draft
			if (nextDraft !== draft) setDraft(nextDraft)

			const validationError = validateRequiredFields(nextDraft)
			if (validationError) {
				setFormError(validationError)
				return false
			}
			setFormError(null)
			setRowActionError(null)

			if (dialogMode !== "edit" && !selectedRecord && !canCreateRecord) {
				setFormError(maxRecordsMessage)
				return false
			}

			let persisted = false
			if (onSave && !isOnboarding) {
				const error = await onSave(nextDraft, dialogMode === "edit" ? "edit" : "create")
				if (error) {
					setFormError(error)
					return false
				}
				persisted = true
			} else if (setupStep && (isOnboarding || showOnboardingRecords || persistedRecordModule)) {
				if (!(await persistSetupStep(nextDraft))) return false
				persisted = true
			}

			function applySavedDraft() {
				if (selectedRecord) {
					setRows(current =>
						current.map(row =>
							row.id === selectedRecord.id
								? {
										...row,
										...nextDraft,
										id: selectedRecord.id,
										referenceNo: selectedRecord.referenceNo,
									}
								: row
						)
					)
				} else {
					const referenceNo = nextReference(prefix, rows)
					setRows(current => [
						{
							...nextDraft,
							id: crypto.randomUUID(),
							referenceNo,
							status: nextDraft.status || "Draft",
						},
						...current,
					])
				}
			}

			if (persisted && initialLoad) {
				try {
					setRows(await initialLoad())
				} catch {
					// New persisted records need the server's ID before they can be edited.
					if (selectedRecord) applySavedDraft()
					setRowActionError("Saved successfully, but the table could not refresh. Please reload.")
				}
			} else {
				applySavedDraft()
			}

			if (options.closeDialog ?? true) {
				embeddedCreate?.onClose()
				setDialogMode(null)
				resetDraft()
			} else if (options.resetAfterSave) {
				resetDraft()
			}
			if (options.advance) router.push((nextStep?.href ?? "/dashboard") as never)
			return true
		} catch (error) {
			setFormError(error instanceof Error ? error.message : "Unable to save this record.")
			return false
		} finally {
			mutationPending.current = false
			setIsSaving(false)
			setIsCompletingSetup(false)
		}
	}

	async function persistSetupStep(draftOverride?: SetupRecord) {
		if (!setupStep) return true

		const editing = persistedRecordModule && selectedRecord
		const response = await fetch(
			editing
				? `/api/v1/setup/records/${persistedRecordModule}/${encodeURIComponent(selectedRecord.id)}`
				: "/api/v1/setup/save-step",
			{
				method: editing ? "PATCH" : "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(
					editing
						? (draftOverride ?? draft)
						: {
								step: setupStep,
								draft: draftOverride ?? (deriveDraft ? deriveDraft(draft) : draft),
							}
				),
			}
		)
		const payload = (await response.json().catch(() => null)) as {
			message?: string
			error?: { message?: string }
		} | null

		if (!response.ok) {
			setFormError(payload?.error?.message ?? payload?.message ?? "Unable to save setup step.")
			return false
		}

		setFormError(null)
		setSavedStepAt(new Date().toLocaleString("en-PH"))
		return true
	}

	function closeRecordDialog() {
		if (isSaving || isCompletingSetup) return
		embeddedCreate?.onClose()
		setDialogMode(null)
		resetDraft()
	}

	async function saveRecordDialog() {
		await saveDraft()
	}

	async function continueOnboarding() {
		const didSave = await saveDraft({ closeDialog: false, skipEmptyDraftIfComplete: true })
		if (!didSave) return

		setIsCompletingSetup(true)
		try {
			if (nextStep) {
				router.push(nextStep.href as never)
				return
			}

			const response = await fetch("/api/v1/setup/complete", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
			})
			const payload = (await response.json().catch(() => null)) as {
				message?: string
				missing?: string[]
				redirectTo?: string
			} | null

			if (!response.ok) {
				const missing = payload?.missing?.length ? ` Missing: ${payload.missing.join(", ")}.` : ""
				setFormError(`${payload?.message ?? "Unable to finish setup."}${missing}`)
				return
			}

			router.push((payload?.redirectTo ?? "/dashboard") as never)
			router.refresh()
		} catch {
			setFormError("Unable to finish setup. Please try again.")
		} finally {
			setIsCompletingSetup(false)
		}
	}

	if (!hasMounted || isPending || recordsLoading) {
		if (embeddedCreate)
			return (
				<Dialog open onOpenChange={open => !open && embeddedCreate.onClose()}>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>Loading item form</DialogTitle>
							<DialogDescription>Loading your company’s catalog and accounts…</DialogDescription>
						</DialogHeader>
						<div className="bg-muted h-64 animate-pulse rounded-lg" />
					</DialogContent>
				</Dialog>
			)
		return (
			<PsmsModulePage title={title} description={description} breadcrumbs={breadcrumbs}>
				<SetupLoadingSkeleton variant={profileLayout ? "profile" : "table"} />
			</PsmsModulePage>
		)
	}

	if (!canAccessAnyCapability(currentRole, [accessCapability])) {
		if (isOnboarding) {
			return (
				<main className="bg-background flex min-h-screen items-center justify-center p-6">
					<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
						You do not have access to this setup page.
					</div>
				</main>
			)
		}

		return (
			<PsmsModulePage title={title} description={description} breadcrumbs={breadcrumbs}>
				<div className="text-muted-foreground bg-background rounded-lg border p-8 text-sm">
					You do not have access to this accounting page.
				</div>
			</PsmsModulePage>
		)
	}

	const recordDialog = (
		<Dialog open={dialogMode !== null} onOpenChange={open => !open && closeRecordDialog()}>
			<DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
				<DialogHeader>
					<DialogTitle>
						{dialogMode === "view"
							? `View ${shortTitle}`
							: dialogMode === "edit"
								? `Edit ${shortTitle}`
								: `Add ${shortTitle}`}
					</DialogTitle>
					<DialogDescription>
						{dialogMode === "view"
							? selectedRecord?.referenceNo
							: (formDescription ?? "Required setup fields are marked by the form labels.")}
					</DialogDescription>
				</DialogHeader>

				{dialogMode === "view" && selectedRecord ? (
					<div className="grid gap-4">
						{previewSections.map(section => (
							<div key={section.title} className="rounded-lg border p-4">
								<h3 className="font-semibold">{section.title}</h3>
								<div className="mt-3 grid gap-3 sm:grid-cols-2">
									{section.fields
										.filter(
											fieldKey => fieldByKey.get(fieldKey)?.visibleWhen?.(selectedRecord) ?? true
										)
										.map(fieldKey => {
											const field = fields.find(item => item.key === fieldKey)
											return (
												<div key={fieldKey}>
													<div className="text-muted-foreground text-xs font-medium">
														{field?.label ?? fieldKey}
													</div>
													<div className="mt-1 text-sm font-medium">
														{selectedRecord[fieldKey] || "-"}
													</div>
												</div>
											)
										})}
								</div>
							</div>
						))}
					</div>
				) : (
					<div className="grid gap-4 sm:grid-cols-2">
						{fields
							.filter(field => field.visibleWhen?.(draft) ?? true)
							.map(field => (
								<div
									key={field.key}
									className={field.type === "textarea" ? "sm:col-span-2" : undefined}
								>
									<Label htmlFor={`${shortTitle}-${field.key}`}>
										{field.label}
										{field.required ? <span className="text-destructive"> *</span> : null}
									</Label>
									{field.type === "image" ? (
										<CompanyLogoUpload
											id={`${shortTitle}-${field.key}`}
											value={draft[field.key] ?? ""}
											name={draft.tradeName || draft.legalName || "Company"}
											disabled={isSaving || isCompletingSetup}
											onChange={url => updateDraftValue(field.key, url)}
											onBusyChange={setIsUploadingImage}
										/>
									) : field.type === "textarea" ? (
										<Textarea
											id={`${shortTitle}-${field.key}`}
											value={draft[field.key] ?? ""}
											placeholder={field.placeholder}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className="mt-1"
										/>
									) : field.type === "select" ? (
										<select
											id={`${shortTitle}-${field.key}`}
											value={draft[field.key] ?? ""}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className="border-input bg-background mt-1 h-9 w-full rounded-lg border px-3 text-sm"
										>
											<option value="">Select {field.label}</option>
											{(fieldOptions?.[field.key] ?? field.options)?.map(option => (
												<option key={option} value={option}>
													{option}
												</option>
											))}
										</select>
									) : (
										<Input
											id={`${shortTitle}-${field.key}`}
											type={
												field.type === "number" ? "number" : field.type === "date" ? "date" : "text"
											}
											value={draft[field.key] ?? ""}
											readOnly={field.readOnly}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											placeholder={field.placeholder}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className="mt-1"
										/>
									)}
								</div>
							))}
						{setupStep !== "company" && !embeddedCreate ? (
							<div>
								<Label htmlFor={`${shortTitle}-status`}>Status</Label>
								<select
									id={`${shortTitle}-status`}
									value={draft.status}
									disabled={isSaving || isCompletingSetup}
									onChange={event => updateDraftValue("status", event.target.value)}
									className="border-input bg-background mt-1 h-9 w-full rounded-lg border px-3 text-sm"
								>
									{DEFAULT_STATUSES.filter(status => status !== "All").map(status => (
										<option key={status} value={status}>
											{status}
										</option>
									))}
								</select>
							</div>
						) : null}
					</div>
				)}

				{formError ? (
					<div className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm">
						{formError}
					</div>
				) : null}

				<DialogFooter>
					<Button type="button" variant="outline" onClick={closeRecordDialog}>
						{dialogMode === "view" ? "Close" : "Cancel"}
					</Button>
					{dialogMode !== "view" ? (
						<Button
							type="button"
							onClick={saveRecordDialog}
							disabled={isSaving || isCompletingSetup || isUploadingImage}
						>
							{isSaving || isCompletingSetup
								? "Saving…"
								: dialogMode === "edit"
									? "Save Changes"
									: `Add ${shortTitle}`}
						</Button>
					) : null}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)

	if (embeddedCreate) return recordDialog

	if (isOnboarding) {
		return (
			<main className="text-foreground min-h-screen bg-[image:var(--setup-background)] px-4 py-5 md:px-8 md:py-8">
				<div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
					<header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div className="flex items-center gap-3">
							<div className="bg-background rounded-2xl border p-2 shadow-sm">
								<Image src="/quanby.png" alt="Quanby" width={44} height={44} priority />
							</div>
							<div>
								<div className="text-foreground text-lg font-semibold">Quanby POS + Accounting</div>
								<div className="text-sm text-slate-600 dark:text-slate-300">
									Initial workspace setup
								</div>
							</div>
						</div>
						<div className="flex w-fit flex-wrap items-center gap-2">
							<Badge
								variant="outline"
								className="bg-background dark:border-border w-fit border-slate-200 text-slate-700 dark:text-slate-300"
							>
								Step {activeStepIndex + 1} of {SETUP_FLOW_STEPS.length}
							</Badge>
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => signOutMutation.mutate()}
								disabled={signOutMutation.isPending}
								className="dark:bg-card border-[#204888]/15 bg-white text-[#204888] shadow-sm hover:border-[#d72f35]/30 hover:bg-[#ff4040]/10 hover:text-[#d72f35] dark:text-blue-300 dark:hover:text-rose-400"
							>
								<HugeiconsIcon icon={LogoutIcon} className="size-4" />
								{signOutMutation.isPending ? "Logging out..." : "Log out"}
							</Button>
						</div>
					</header>

					<nav className="bg-background/95 dark:border-border overflow-x-auto rounded-2xl border border-slate-200 p-2 shadow-sm backdrop-blur">
						<div className="grid min-w-220 grid-cols-5 gap-2">
							{SETUP_FLOW_STEPS.map((step, index) => {
								const isActive = index === activeStepIndex
								const isDone = index < activeStepIndex
								return (
									<Link
										key={step.href}
										href={step.href}
										className={`rounded-xl border px-3 py-3 text-left transition ${
											isActive
												? "border-[#d72f35] bg-[#d72f35] text-white shadow-sm shadow-[#ff4040]/20"
												: isDone
													? "border-[#204888]/20 bg-[#204888]/10 text-[#204888] dark:text-blue-300"
													: "bg-background dark:border-border border-slate-200 text-slate-700 hover:bg-[#204888]/5 dark:text-slate-300"
										}`}
									>
										<div className="flex items-center gap-2">
											<span
												className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
													isActive
														? "dark:bg-card bg-white text-[#d72f35] dark:text-rose-400"
														: isDone
															? "bg-[#204888] text-white"
															: "dark:bg-muted/65 bg-slate-100 text-slate-500 dark:text-slate-400"
												}`}
											>
												{isDone ? (
													<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" />
												) : (
													index + 1
												)}
											</span>
											<span className="truncate text-sm font-semibold">{step.label}</span>
										</div>
										<div
											className={`mt-1 truncate text-xs ${
												isActive ? "text-white/85" : "text-slate-500 dark:text-slate-400"
											}`}
										>
											{step.title}
										</div>
									</Link>
								)
							})}
						</div>
					</nav>

					<section className="bg-background mx-auto w-full max-w-5xl rounded-3xl border shadow-2xl shadow-slate-900/10">
						<div className="border-b px-5 py-5 md:px-7">
							<div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
								<div>
									<Badge className="bg-[#204888] text-white hover:bg-[#204888]">
										Required setup
									</Badge>
									<h1 className="text-foreground mt-3 text-2xl font-semibold tracking-tight md:text-3xl">
										{title}
									</h1>
									<p className="mt-2 max-w-2xl text-sm text-slate-600 md:text-base dark:text-slate-300">
										{description}
									</p>
								</div>
							</div>
						</div>

						{!showOnboardingRecords ? (
							<div className="p-5 md:p-7">
								<div className="grid gap-4 sm:grid-cols-2">
									{fields
										.filter(field => field.visibleWhen?.(draft) ?? true)
										.map(field => (
											<div
												key={field.key}
												className={field.type === "textarea" ? "sm:col-span-2" : undefined}
											>
												<Label
													htmlFor={`onboarding-${shortTitle}-${field.key}`}
													className="dark:text-foreground text-slate-800"
												>
													{field.label}
													{field.required ? <span className="text-destructive"> *</span> : null}
												</Label>
												{field.type === "image" ? (
													<CompanyLogoUpload
														id={`onboarding-${shortTitle}-${field.key}`}
														value={draft[field.key] ?? ""}
														name={draft.tradeName || draft.legalName || "Company"}
														disabled={isSaving || isCompletingSetup}
														onChange={url => updateDraftValue(field.key, url)}
														onBusyChange={setIsUploadingImage}
													/>
												) : field.type === "textarea" ? (
													<Textarea
														id={`onboarding-${shortTitle}-${field.key}`}
														value={draft[field.key] ?? ""}
														readOnly={field.readOnly}
														disabled={field.readOnly}
														placeholder={field.placeholder}
														onChange={event => updateDraftValue(field.key, event.target.value)}
														className="bg-background! text-foreground! dark:border-border mt-1 min-h-20 rounded-2xl border-slate-200 placeholder:text-slate-400"
													/>
												) : field.type === "select" ? (
													<select
														id={`onboarding-${shortTitle}-${field.key}`}
														value={draft[field.key] ?? ""}
														onChange={event => updateDraftValue(field.key, event.target.value)}
														className="bg-background text-foreground dark:border-border mt-1 h-10 w-full rounded-2xl border border-slate-200 px-3 text-sm"
													>
														<option value="">Select {field.label}</option>
														{(fieldOptions?.[field.key] ?? field.options)?.map(option => (
															<option key={option} value={option}>
																{option}
															</option>
														))}
													</select>
												) : (
													<Input
														id={`onboarding-${shortTitle}-${field.key}`}
														readOnly={
															field.readOnly ||
															Boolean(
																selectedRecord &&
																setupStep === "accounts" &&
																["postingUse", "taxMapping", "requiredUse"].includes(field.key)
															)
														}
														type={
															field.type === "number"
																? "number"
																: field.type === "date"
																	? "date"
																	: "text"
														}
														value={draft[field.key] ?? ""}
														placeholder={field.placeholder}
														onChange={event => updateDraftValue(field.key, event.target.value)}
														className="bg-background! text-foreground! dark:border-border mt-1 h-10 rounded-2xl border-slate-200 placeholder:text-slate-400"
													/>
												)}
											</div>
										))}
									{setupStep !== "company" && !embeddedCreate ? (
										<div>
											<Label
												htmlFor={`onboarding-${shortTitle}-status`}
												className="dark:text-foreground text-slate-800"
											>
												Status
											</Label>
											<select
												id={`onboarding-${shortTitle}-status`}
												value={draft.status}
												onChange={event => updateDraftValue("status", event.target.value)}
												className="bg-background text-foreground dark:border-border mt-1 h-10 w-full rounded-2xl border border-slate-200 px-3 text-sm"
											>
												{DEFAULT_STATUSES.filter(status => status !== "All").map(status => (
													<option key={status} value={status}>
														{status}
													</option>
												))}
											</select>
										</div>
									) : null}
								</div>
							</div>
						) : null}

						{showOnboardingRecords ? (
							<div className="dark:border-border border-t border-slate-200 px-5 py-5 md:px-7">
								<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
									<div>
										<h2 className="text-foreground text-base font-semibold">
											Current {shortTitle} Records
										</h2>
										<p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
											Review the records that will be used for this setup step.
										</p>
									</div>
									<Button
										type="button"
										variant="outline"
										disabled={!canCreateRecord || isCompletingSetup}
										onClick={openCreate}
									>
										{`Add ${shortTitle}`}
									</Button>
								</div>

								<RecordTableViewport className="dark:border-border mt-4 rounded-2xl border border-slate-200">
									<table className="w-full min-w-230 text-sm">
										<thead className="bg-muted text-left text-slate-700 dark:text-slate-300">
											<tr>
												<th className="px-3 py-2 font-semibold">Reference</th>
												{columns.map(column => (
													<th key={column.key} className="px-3 py-2 font-semibold">
														{column.label}
													</th>
												))}
												<th className="px-3 py-2 font-semibold">Status</th>
												<th className="px-3 py-2 font-semibold">Actions</th>
											</tr>
										</thead>
										<tbody className="bg-background text-foreground">
											{rows.map(row => (
												<tr key={row.id} className="dark:border-border border-t border-slate-200">
													<td className="px-3 py-3 align-top font-medium">{row.referenceNo}</td>
													{columns.map(column => (
														<td key={column.key} className="px-3 py-3 align-top">
															<div
																className={
																	column.format === "currency"
																		? "font-medium whitespace-nowrap tabular-nums"
																		: "font-medium"
																}
															>
																{formatValue(row[column.key], column.format)}
															</div>
															{column.subKey ? (
																<div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
																	{formatValue(row[column.subKey])}
																</div>
															) : null}
														</td>
													))}
													<td className="px-3 py-3 align-top">
														<span
															className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
														>
															{row.status}
														</span>
													</td>
													<td className="px-3 py-3 align-top">
														<Button
															type="button"
															variant="outline"
															size="sm"
															className="mr-2 mb-1"
															disabled={isRowActionSaving || isCompletingSetup}
															aria-label={`Edit ${row.accountCode || row.code || row.referenceNo}`}
															onClick={() => openEdit(row)}
														>
															Edit
														</Button>
														<Button
															type="button"
															variant="outline"
															size="sm"
															disabled={isRowActionSaving || isCompletingSetup}
															onClick={() => deleteOnboardingRecord(row)}
															aria-label={`Delete ${row.accountCode || row.code || row.referenceNo}`}
														>
															Delete
														</Button>
													</td>
												</tr>
											))}
											{rows.length === 0 ? (
												<tr>
													<td
														colSpan={columns.length + 3}
														className="px-3 py-8 text-center text-slate-500 dark:text-slate-400"
													>
														No records yet.
													</td>
												</tr>
											) : null}
										</tbody>
									</table>
								</RecordTableViewport>
							</div>
						) : null}

						{formError ? (
							<div className="border-destructive/40 bg-destructive/5 text-destructive mx-5 mb-4 rounded-2xl border p-3 text-sm md:mx-7">
								{formError}
							</div>
						) : null}

						<footer className="bg-muted/30 flex flex-col-reverse gap-3 rounded-b-3xl border-t px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-7">
							<Button
								type="button"
								variant="outline"
								disabled={!previousStep || isCompletingSetup || isUploadingImage}
								onClick={() => previousStep && router.push(previousStep.href as never)}
							>
								<HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
								Previous
							</Button>
							{savedStepAt ? (
								<div className="text-sm font-medium text-[#204888] dark:text-blue-300">
									Saved {savedStepAt}
								</div>
							) : null}
							<Button
								type="button"
								size="lg"
								disabled={isCompletingSetup || isUploadingImage || isRowActionSaving}
								onClick={continueOnboarding}
							>
								{isCompletingSetup
									? nextStep
										? "Saving..."
										: "Completing Setup..."
									: nextStep
										? "Save and Continue"
										: "Finish Setup"}
								<HugeiconsIcon icon={ArrowRight01Icon} className="size-4" />
							</Button>
						</footer>
					</section>
				</div>
				{recordDialog}
			</main>
		)
	}

	return (
		<PsmsModulePage
			title={title}
			description={description}
			breadcrumbs={breadcrumbs}
			headerChildren={
				canCreateRecord ? (
					<Button type="button" onClick={openCreate}>
						Add {shortTitle}
					</Button>
				) : undefined
			}
		>
			<div className="space-y-4">
				{beforeContent}
				{!dialogMode && !pendingRowAction && (formError || rowActionError) ? (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm"
					>
						{formError || rowActionError}
					</div>
				) : null}

				{profileLayout && profileRecord ? (
					<section className="bg-card rounded-lg border p-5 sm:p-6">
						<div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
							<div className="flex min-w-0 items-center gap-3">
								<div className="bg-background text-foreground flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border text-lg font-semibold">
									{profileRecord.logoUrl ? (
										<Image
											src={profileRecord.logoUrl}
											alt={
												profileRecord.logoAlt ||
												`${profileRecord.tradeName || profileRecord.legalName} logo`
											}
											width={56}
											height={56}
											className="size-full object-contain p-1"
											unoptimized
										/>
									) : (
										String(profileRecord.tradeName || profileRecord.legalName || shortTitle)
											.split(/\s+/)
											.filter(Boolean)
											.slice(0, 2)
											.map(word => word[0]?.toUpperCase())
											.join("") || "CP"
									)}
								</div>
								<div className="min-w-0">
									<div className="flex flex-wrap items-center gap-2">
										<h2 className="text-foreground text-lg font-semibold break-words">
											{profileRecord.legalName}
										</h2>
										<span
											className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${getStatusChipClass(profileRecord.status)}`}
										>
											{profileRecord.status}
										</span>
									</div>
									<p className="text-muted-foreground mt-1 text-sm break-words">
										{profileRecord.tradeName}
									</p>
								</div>
							</div>
							<div className="flex shrink-0 flex-wrap gap-2">
								<Button type="button" variant="outline" onClick={() => openView(profileRecord)}>
									View Record
								</Button>
								<Button type="button" onClick={() => openEdit(profileRecord)}>
									Edit Profile
								</Button>
							</div>
						</div>
						<dl className="mt-6 grid gap-x-8 gap-y-5 border-t pt-5 sm:grid-cols-2 lg:grid-cols-3">
							{[
								"tin",
								"rdoCode",
								"businessTaxRegime",
								"issuingScope",
								"registeredEmail",
								"businessAddress",
							].map(fieldKey => (
								<div key={fieldKey} className="min-w-0">
									<dt className="text-muted-foreground text-xs">{fieldLabel(fieldKey)}</dt>
									<dd className="text-foreground mt-1 text-sm break-words">
										{profileRecord[fieldKey] || "—"}
									</dd>
								</div>
							))}
						</dl>
					</section>
				) : (
					<div className="bg-card min-w-0 rounded-lg border p-4">
						<div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
							{tabs.length > 0 ? (
								<div
									className="bg-muted flex w-fit max-w-full flex-wrap gap-1 rounded-lg p-1"
									role="group"
									aria-label={`${shortTitle} categories`}
								>
									{tabs.map(tab => (
										<button
											key={tab.value}
											type="button"
											aria-pressed={activeTab === tab.value}
											onClick={() => {
												setActiveTab(tab.value)
												setPage(1)
											}}
											className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${activeTab === tab.value ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
										>
											{tab.label}
										</button>
									))}
								</div>
							) : null}
							<div className="flex w-full flex-col gap-2 sm:ml-auto sm:w-auto sm:flex-row">
								<div className="relative w-full sm:w-64">
									<HugeiconsIcon
										icon={Search01Icon}
										className="text-muted-foreground pointer-events-none absolute top-2.5 left-3 size-4"
									/>
									<Input
										value={search}
										onChange={event => {
											setSearch(event.target.value)
											setPage(1)
										}}
										aria-label={`Search ${shortTitle.toLowerCase()}`}
										placeholder={`Search ${shortTitle.toLowerCase()}`}
										className="pl-9"
									/>
								</div>
								<select
									value={statusFilter}
									onChange={event => {
										setStatusFilter(event.target.value as (typeof DEFAULT_STATUSES)[number])
										setPage(1)
									}}
									aria-label="Filter by status"
									className="border-input bg-background h-9 rounded-md border px-3 text-sm"
								>
									{DEFAULT_STATUSES.map(status => (
										<option key={status} value={status}>
											{status === "All" ? "All statuses" : status}
										</option>
									))}
								</select>
							</div>
						</div>

						<ModuleTableShell className="mt-0 rounded-none border-0">
							<table className="w-full min-w-245 text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-3 py-2 font-semibold">Reference</th>
										{visibleColumns.map(column => (
											<th key={column.key} className="px-3 py-2 font-semibold">
												{column.label}
											</th>
										))}
										<th className="px-3 py-2 font-semibold">Status</th>
										<th className="px-3 py-2 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{pageRows.map(row => (
										<tr key={row.id} className="border-b last:border-0">
											<td className="px-3 py-3 align-top font-medium">{row.referenceNo}</td>
											{visibleColumns.map(column => (
												<td key={column.key} className="px-3 py-3 align-top">
													<div
														className={
															column.format === "currency"
																? "font-medium whitespace-nowrap tabular-nums"
																: "font-medium"
														}
													>
														{formatValue(row[column.key], column.format)}
													</div>
													{column.subKey ? (
														<div className="text-muted-foreground text-xs">
															{formatValue(row[column.subKey])}
														</div>
													) : null}
												</td>
											))}
											<td className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
												>
													{row.status}
												</span>
											</td>
											<td className="px-3 py-3 text-right align-top">
												<DataTableRowActions
													row={row}
													onView={openView}
													onEdit={openEdit}
													customActions={
														row.status === "Archived"
															? [
																	{
																		label: "Restore",
																		onClick: record => {
																			setRowActionError(null)
																			setPendingRowAction({ type: "restore", record })
																		},
																	},
																]
															: [
																	{
																		label: "Archive",
																		onClick: record => {
																			setRowActionError(null)
																			setPendingRowAction({ type: "archive", record })
																		},
																	},
																]
													}
												/>
											</td>
										</tr>
									))}
									{pageRows.length === 0 ? (
										<tr>
											<td
												colSpan={visibleColumns.length + 3}
												className="text-muted-foreground px-3 py-8 text-center"
											>
												No records match the current filters.
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</ModuleTableShell>

						<ModulePagination
							page={page}
							totalPages={totalPages}
							totalItems={filteredRows.length}
							onPageChange={setPage}
						/>
					</div>
				)}

				{linkedActions.length > 0 ? (
					<nav aria-label="Related pages" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
						{linkedActions.map(action => (
							<a
								key={action.href}
								href={action.href}
								className="text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
							>
								{action.label}
							</a>
						))}
					</nav>
				) : null}
			</div>

			{recordDialog}

			<Dialog
				open={pendingRowAction !== null}
				onOpenChange={open => {
					if (!open && !isRowActionSaving) {
						setPendingRowAction(null)
						setRowActionError(null)
					}
				}}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>
							{pendingRowAction?.type === "restore"
								? `Restore ${shortTitle}`
								: `Archive ${shortTitle}`}
						</DialogTitle>
						<DialogDescription>
							{pendingRowAction?.type === "restore"
								? restoredStatus === "Active"
									? "This will make the record available for active setup use again."
									: "This will move the record back to draft status."
								: "This will archive the record and remove it from active setup use."}
						</DialogDescription>
					</DialogHeader>
					{pendingRowAction ? (
						<div className="bg-muted/30 rounded-lg border p-3 text-sm">
							<div className="font-medium">{pendingRowAction.record.referenceNo}</div>
							<div className="text-muted-foreground mt-1">
								Current status: {pendingRowAction.record.status}
							</div>
						</div>
					) : null}
					{rowActionError ? (
						<div role="alert" className="text-destructive text-sm">
							{rowActionError}
						</div>
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setPendingRowAction(null)
								setRowActionError(null)
							}}
							disabled={isRowActionSaving}
						>
							Cancel
						</Button>
						<Button type="button" onClick={confirmPendingRowAction} disabled={isRowActionSaving}>
							{isRowActionSaving
								? "Saving..."
								: pendingRowAction?.type === "restore"
									? "Restore"
									: "Archive"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</PsmsModulePage>
	)
}
