"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import Image from "next/image"
import { usePathname, useRouter } from "next/navigation"
import {
	ArrowLeft01Icon,
	ArrowRight01Icon,
	CheckmarkCircle02Icon,
	LogoutIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import type { AppCapability } from "@repo/contracts"
import { BRAND_NAME } from "@repo/contracts/product-identity"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { DirectorySummaryCard } from "@/core/components/directory-summary-card"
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
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { Textarea } from "@/core/components/ui/textarea"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { SETUP_FLOW_STEPS } from "@/core/lib/setup-progress"
import { authClient } from "@/services/better-auth/auth-client"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { useSignOutMutation } from "@/features/auth/api/session.hooks"
import { ModulePagination, ModuleTableShell } from "@/features/gam/components/module-primitives"

import { CompanyLogoUpload } from "./company-logo-upload"
import {
	CompanyRegisteredTaxesEditor,
	CompanyRegisteredTaxesPreview,
} from "./company-registered-taxes"
import { SetupLoadingSkeleton } from "./setup-loading-skeleton"
import { useSetupOnboardingMode, useSetupProgress } from "./setup-onboarding-context"
import tableStyles from "./setup-record-table.module.css"
import { SetupStepNavigation, SkipSetupStepButton } from "./setup-step-navigation"

export type SetupRecord = {
	id: string
	referenceNo: string
	status: string
	[key: string]: string
}

export type SetupLoadResult =
	SetupRecord[] | { records: SetupRecord[]; managedFields?: Partial<SetupRecord> }

export type SetupRecordsContext = {
	records: SetupRecord[]
	refreshRecords: () => Promise<SetupRecord[]>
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
	type?:
		"text" | "textarea" | "select" | "number" | "date" | "image" | "registered-taxes" | "checkbox"
	required?: boolean
	requiredForLive?: boolean
	readOnly?: boolean
	options?: readonly string[]
	/** Words shown for a stored option value, such as an RDO code's office. */
	optionLabels?: Readonly<Record<string, string>>
	createOptions?: readonly string[]
	placeholder?: string
	helpText?: string
	fullWidth?: boolean
	/** [saved] is the stored record while one is open, so a field can stay put while it is edited. */
	visibleWhen?: (draft: SetupRecord, saved?: SetupRecord | null) => boolean
	/** Shown under the field in the record window; follows what is being entered. */
	hint?: (draft: SetupRecord) => string | undefined
	/** The value is worked out from the other fields, so it can be read but not typed. */
	lockedWhen?: (draft: SetupRecord) => boolean
	keepVisibleWhileEditing?: boolean
}

export type SetupFormSection = {
	id: string
	title: string
	description: string
	fields: readonly string[]
}

/**
 * A shorter profile form for first-time setup: `needed` is asked, `onFile` is
 * shown as a summary while it is complete (and asked otherwise), and whatever is
 * left goes to `optional`. `profileOnly` fields are kept for the full profile;
 * setup saves their stored value unchanged and shows one only to correct it.
 */
export type SetupOnboardingLayout = {
	description: string
	needed: SetupFormSection
	onFile: SetupFormSection
	sections: readonly SetupFormSection[]
	optional: Omit<SetupFormSection, "fields">
	profileOnly: readonly string[]
}

type ProfileFormSection = SetupFormSection & { kind?: "on-file" | "optional" }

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
	formSections?: readonly SetupFormSection[]
	onboardingLayout?: SetupOnboardingLayout
	metrics: (records: SetupRecord[]) => SetupMetric[]
	requirements: SetupRequirement[] | ((records: SetupRecord[]) => SetupRequirement[])
	previewSections: SetupPreviewSection[]
	validationNotes: readonly string[]
	auditEvents: readonly string[]
	seedNotes: readonly string[]
	linkedActions?: readonly { label: string; href: string; note: string }[]
	formDescription?: string
	beforeContent?: ReactNode | ((context: SetupRecordsContext) => ReactNode)
	profileLayout?: boolean
	showOnboardingRecords?: boolean
	responsiveTable?: boolean
	defaultDraft?: Partial<SetupRecord>
	onboardingDefaultDraft?: Partial<SetupRecord>
	maxRecords?: number
	validateDraft?: (draft: SetupRecord, rows: SetupRecord[]) => string | null
	getReadinessIssues?: (record: SetupRecord) => Record<string, string>
	deriveDraft?: (draft: SetupRecord, changedKey?: string) => SetupRecord
	canArchive?: (record: SetupRecord, rows: SetupRecord[]) => string | null
	initialLoad?: () => Promise<SetupLoadResult>
	onSave?: (draft: SetupRecord, mode: "create" | "edit") => Promise<string | null>
	onArchive?: (record: SetupRecord) => Promise<string | null>
	onRestore?: (record: SetupRecord) => Promise<string | null>
	restoreStatus?: "Draft" | "Active"
	fieldOptions?: Record<string, string[]>
}

const DEFAULT_STATUSES = ["All", "Draft", "Active", "For Review", "Archived"] as const
const PAGE_SIZE = 10
export function SetupOnboardingShell({
	title,
	description,
	children,
	maxWidth = "max-w-5xl",
	busy = false,
}: {
	title: string
	description: string
	children: ReactNode
	maxWidth?: string
	busy?: boolean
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
		<main className="text-foreground dark:bg-background min-h-screen bg-slate-50 px-4 py-5 md:px-8 md:py-8">
			<div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
				<header className="flex justify-end">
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

				<SetupStepNavigation disabled={busy} />

				<section
					className={`mx-auto w-full ${maxWidth} bg-background overflow-clip rounded-3xl border shadow-2xl shadow-slate-900/10`}
				>
					<div className="border-b px-5 py-5 md:px-7">
						<div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
							<div>
								<Badge className="bg-[#204888] text-white hover:bg-[#204888]">
									Workspace setup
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
	formSections = [],
	onboardingLayout,
	metrics,
	previewSections,
	linkedActions = [],
	formDescription,
	beforeContent,
	profileLayout = false,
	showOnboardingRecords = false,
	responsiveTable = false,
	defaultDraft,
	onboardingDefaultDraft,
	maxRecords,
	validateDraft,
	getReadinessIssues,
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
	const setupProgress = useSetupProgress()
	const pathname = usePathname()
	const router = useRouter()
	const signOutMutation = useSignOutMutation()
	const pageDescription = (isOnboarding && onboardingLayout?.description) || description
	const draftDefaults = isOnboarding ? (onboardingDefaultDraft ?? defaultDraft) : defaultDraft
	const draftCompanyId = useRef(setupProgress.state.companyId)
	if (!draftCompanyId.current && setupProgress.state.companyId)
		draftCompanyId.current = setupProgress.state.companyId
	const retainedDraft =
		isOnboarding && setupStep === "company" ? setupProgress.drafts.company : undefined
	const typedForm =
		isOnboarding && (setupStep === "company" || setupStep === "tax") ? setupStep : null
	const typedValues = (typedForm ? setupProgress.typed?.[typedForm] : undefined) as
		SetupRecord | undefined
	// A tax code is typed in a dialog, so its draft returns only when that dialog opens.
	const typedProfile = typedForm === "company" ? typedValues : undefined
	const [hasMounted, setHasMounted] = useState(false)
	const [recordsLoading, setRecordsLoading] = useState(Boolean(initialLoad))
	const profileReadSucceeded = useRef(!initialLoad)
	const recordsLoadError = useRef<string | null>(null)
	const currentRole = extractAppRoleOrDefault(session?.user)
	const [rows, setRows] = useState<SetupRecord[]>(() => (initialLoad ? [] : records))
	const [managedFields, setManagedFields] = useState<Partial<SetupRecord>>({})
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
		retainedDraft
			? ({ ...retainedDraft } as SetupRecord)
			: deriveDraft
				? deriveDraft({ ...makeDraft(fields, draftDefaults), ...typedProfile })
				: { ...makeDraft(fields, draftDefaults), ...typedProfile }
	)
	const [formError, setFormError] = useState<string | null>(null)
	const [focusField, setFocusField] = useState<string | null>(null)
	const [savedStepAt, setSavedStepAt] = useState<string | null>(null)
	const [rowActionError, setRowActionError] = useState<string | null>(null)
	const [isCompletingSetup, setIsCompletingSetup] = useState(false)
	const [isSaving, setIsSaving] = useState(false)
	const [isUploadingImage, setIsUploadingImage] = useState(false)
	const [isRowActionSaving, setIsRowActionSaving] = useState(false)
	const persistedRecordModule = setupStep === "accounts" || setupStep === "tax" ? setupStep : null
	const restoredStatus = restoreStatus ?? (persistedRecordModule ? "Active" : "Draft")
	const mutationPending = useRef(false)
	const onboardingContinuePending = useRef(false)
	const onboardingCompanyId = useRef(setupProgress.state.companyId)
	onboardingCompanyId.current = setupProgress.state.companyId
	const onboardingMounted = useRef(true)
	const snapshotRevision = useRef(0)
	useEffect(() => {
		onboardingMounted.current = true
		return () => {
			onboardingMounted.current = false
		}
	}, [])

	useRealtimeRefresh(
		async () => {
			if (!initialLoad || mutationPending.current) return
			const revision = snapshotRevision.current
			const loaded = await initialLoad()
			if (!mutationPending.current && revision === snapshotRevision.current)
				setRows(applyLoadResult(loaded))
		},
		{ enabled: Boolean(initialLoad) && !isSaving && !isCompletingSetup && !isRowActionSaving }
	)

	const breadcrumbs = [
		{ label: "Dashboard", href: "/dashboard" },
		{ label: BRAND_NAME, href: "/accounting" },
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
	const summaryMetrics = metrics(rows)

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

	function readinessIssues(record: SetupRecord): Record<string, string> {
		if (!getReadinessIssues) return {}
		const issues = { ...getReadinessIssues(record) }
		for (const field of fields) {
			if (!(field.visibleWhen?.(record) ?? true) || field.readOnly) continue
			const value = String(record[field.key] ?? "").trim()
			if (field.required && !value) issues[field.key] ??= `${field.label} is required.`
			if (value && field.options && !field.options.includes(value))
				issues[field.key] ??= `Choose a valid ${field.label.toLowerCase()}.`
		}
		return issues
	}
	const draftIssues = readinessIssues(draft)
	const profileIssues = profileRecord ? readinessIssues(profileRecord) : {}
	const selectedIssues = selectedRecord ? readinessIssues(selectedRecord) : {}

	useEffect(() => {
		if (!focusField || dialogMode !== "edit") return
		const target = document.getElementById(`${shortTitle.replace(/\s+/g, "-")}-${focusField}`)
		if (!target) return
		target.scrollIntoView({ block: "center" })
		target.focus({ preventScroll: true })
		setFocusField(null)
	}, [focusField, dialogMode, shortTitle])

	function applyLoadResult(result: SetupLoadResult) {
		const staleLoadError = recordsLoadError.current
		recordsLoadError.current = null
		if (staleLoadError) setFormError(current => (current === staleLoadError ? null : current))
		if (Array.isArray(result)) {
			setManagedFields({})
			return result
		}
		// Server-managed values may fill locked fields without creating a company record
		// or replacing editable taxpayer details and retained onboarding drafts.
		setManagedFields(
			Object.fromEntries(
				Object.entries(result.managedFields ?? {}).filter(
					([key, value]) => fieldByKey.get(key)?.readOnly && typeof value === "string"
				)
			)
		)
		return result.records
	}

	async function refreshRecords() {
		if (!initialLoad) throw new Error("Saved records cannot be reloaded on this page.")
		if (mutationPending.current)
			throw new Error("Another setup change is being saved. Retry loading the saved records.")
		const revision = ++snapshotRevision.current
		const loaded = await initialLoad()
		if (mutationPending.current || revision !== snapshotRevision.current)
			throw new Error("Setup changed while records were loading. Retry loading the saved records.")
		const loadedRecords = applyLoadResult(loaded)
		setRows(loadedRecords)
		return loadedRecords
	}

	const renderedBeforeContent =
		typeof beforeContent === "function"
			? beforeContent({ records: rows, refreshRecords })
			: beforeContent

	function fieldValue(key: string, record: SetupRecord) {
		return fieldByKey.get(key)?.readOnly && Object.hasOwn(managedFields, key)
			? (managedFields[key] ?? "")
			: (record[key] ?? "")
	}

	function recordValue(key: string, record: SetupRecord) {
		const value = fieldValue(key, record)
		const field = fieldByKey.get(key)
		if (field?.type === "registered-taxes") return <CompanyRegisteredTaxesPreview value={value} />
		return field?.optionLabels?.[value] ?? value
	}

	const maxRecordsMessage =
		maxRecords === 1
			? `${shortTitle} is limited to one record. Edit the existing profile instead.`
			: `${shortTitle} is limited to ${maxRecords} records.`

	useEffect(() => {
		setHasMounted(true)
	}, [])

	useEffect(() => {
		if (isOnboarding && setupStep === "company" && !recordsLoading && profileReadSucceeded.current)
			setupProgress.storeDraft("company", draft, draftCompanyId.current)
	}, [draft, isOnboarding, setupStep, recordsLoading, setupProgress.storeDraft])

	useEffect(() => {
		if (!initialLoad) return
		let active = true
		const revision = snapshotRevision.current
		initialLoad()
			.then(loaded => {
				if (!active || revision !== snapshotRevision.current) return
				profileReadSucceeded.current = true
				// Render only records returned for the authenticated company.
				const loadedRecords = applyLoadResult(loaded)
				setRows(loadedRecords)
				if (isOnboarding && profileLayout && loadedRecords[0]) {
					setSelectedRecord(loadedRecords[0])
					if (!retainedDraft) {
						const loadedDraft = { ...loadedRecords[0], ...typedProfile }
						setDraft(deriveDraft ? deriveDraft(loadedDraft) : loadedDraft)
					}
				}
			})
			.catch(error => {
				if (active) {
					const message = error instanceof Error ? error.message : "Unable to load records."
					recordsLoadError.current = message
					setFormError(message)
				}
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
		// Edits to a saved tax code belong to that record, not to the new one being typed.
		if (typedForm === "company" || (typedForm && !selectedRecord))
			setupProgress.keepTyped?.(typedForm, { [key]: value })
		setDraft(current => {
			const next = { ...current, [key]: value }
			return deriveDraft ? deriveDraft(next, key) : next
		})
	}

	function fieldLabel(key: string) {
		return fieldByKey.get(key)?.label ?? key
	}

	function profileFieldComplete(field: SetupFormField, record: SetupRecord) {
		const value = String(record[field.key] ?? "").trim()
		return Boolean(
			value &&
			(field.key !== "businessTaxRegime" || value !== "Unconfigured") &&
			!readinessIssues(record)[field.key]
		)
	}

	function renderReadinessSummary(
		record: SetupRecord,
		issues: Record<string, string>,
		idPrefix?: string
	) {
		const entries = Object.entries(issues)
		if (!entries.length) return null
		return (
			<div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900/70 dark:bg-red-950/25 dark:text-red-200">
				<p className="text-sm font-semibold" aria-live="polite">
					{entries.length} {entries.length === 1 ? "detail needs" : "details need"} attention
				</p>
				<p className="mt-1 text-xs leading-5">
					Complete the highlighted company details for setup and live invoicing. Optional COR
					references can remain empty. Invoice numbering and other setup steps are configured
					separately.
				</p>
				<div className="mt-3 flex flex-wrap gap-2">
					{entries.map(([key, message]) => {
						const field = fieldByKey.get(key)
						if (!field || field.readOnly || !(field.visibleWhen?.(record) ?? true))
							return (
								<p key={key} className="w-full text-xs leading-5">
									{message}
								</p>
							)
						return (
							<button
								type="button"
								key={key}
								className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 dark:hover:bg-red-900/40"
								title={message}
								onClick={() => {
									if (!idPrefix) {
										openEdit(rows.find(row => row.id === record.id) ?? record)
										setFocusField(key)
										return
									}
									const target = document.getElementById(`${idPrefix}-${key}`)
									target?.scrollIntoView({ block: "center" })
									target?.focus({ preventScroll: true })
								}}
							>
								{field.label}
							</button>
						)
					})}
				</div>
			</div>
		)
	}

	function optionsForField(field: SetupFormField, current?: string) {
		const options =
			!selectedRecord && dialogMode !== "edit" && field.createOptions
				? field.createOptions
				: (fieldOptions?.[field.key] ?? field.options)
		// A value saved before a list existed stays selectable, so nothing on file is lost.
		if (field.optionLabels && current && options && !options.includes(current))
			return [current, ...options]
		return options
	}

	/** Stored values such as "no" or "micro" read as words; the value itself never changes. */
	function displayValue(value: string) {
		return value === "Unconfigured" ? "Not set yet" : value.charAt(0).toUpperCase() + value.slice(1)
	}

	function profileFormSections(): ProfileFormSection[] {
		if (!isOnboarding || !onboardingLayout) return [...formSections]
		const { needed, onFile, sections, optional, profileOnly } = onboardingLayout
		// Group by what was saved, not by what is being typed, so fields never move mid-entry.
		const saved = selectedRecord
			? deriveDraft
				? deriveDraft({ ...selectedRecord })
				: selectedRecord
			: null
		const complete = new Set(
			onFile.fields.filter(key => {
				const field = fieldByKey.get(key)
				return Boolean(saved && field && profileFieldComplete(field, saved))
			})
		)
		const asked = [...onFile.fields.filter(key => !complete.has(key)), ...needed.fields]
		const placed = new Set([
			...asked,
			...onFile.fields,
			...sections.flatMap(section => [...section.fields]),
		])
		return [
			{ ...needed, fields: asked },
			...(complete.size ? [{ ...onFile, kind: "on-file" as const, fields: [...complete] }] : []),
			...sections,
			{
				...optional,
				kind: "optional",
				fields: formSections
					.flatMap(section => [...section.fields])
					.filter(
						key => !placed.has(key) && (!profileOnly.includes(key) || Boolean(draftIssues[key]))
					),
			},
		]
	}

	function renderOnFileSummary(keys: readonly string[]) {
		return (
			<dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
				{keys.map(key => (
					<div
						key={key}
						className={fieldByKey.get(key)?.type === "textarea" ? "sm:col-span-2" : "min-w-0"}
					>
						<dt className="text-xs text-slate-500 dark:text-slate-400">{fieldLabel(key)}</dt>
						<dd className="text-foreground mt-1 text-sm font-medium break-words">
							{displayValue(fieldValue(key, draft)) || "Not provided"}
						</dd>
					</div>
				))}
			</dl>
		)
	}

	function renderProfileField(field: SetupFormField, idPrefix: string) {
		const id = `${idPrefix}-${field.key}`
		const issue = draftIssues[field.key]
		const describedBy =
			[field.helpText && `${id}-help`, issue && `${id}-error`].filter(Boolean).join(" ") ||
			undefined
		const disabled = isSaving || isCompletingSetup || isUploadingImage
		const inputClass = `h-11 rounded-md px-3 text-sm shadow-none placeholder:text-slate-500 dark:placeholder:text-slate-400 ${issue ? "border-red-400 bg-red-50/50 focus-visible:border-red-500 focus-visible:ring-red-500/15 dark:border-red-700 dark:bg-red-950/20" : "border-slate-200 bg-white focus-visible:border-[#204888] focus-visible:ring-[#204888]/10 dark:border-border dark:bg-background"}`
		return (
			<div
				key={field.key}
				className={
					field.fullWidth ||
					field.type === "textarea" ||
					field.type === "image" ||
					field.key === "businessStyle"
						? "sm:col-span-2"
						: "min-w-0"
				}
			>
				<Label
					htmlFor={id}
					className={`mb-2 block text-[13px] font-medium ${issue ? "text-red-700 dark:text-red-300" : "text-slate-700 dark:text-slate-200"}`}
				>
					{field.label}
					{field.required ? (
						<span className="ml-1 text-[#d72f35]" aria-hidden="true">
							*
						</span>
					) : null}
					{field.requiredForLive ? (
						<span
							className={`ml-2 text-[10px] font-medium ${issue ? "text-red-700 dark:text-red-300" : "text-slate-500 dark:text-slate-400"}`}
						>
							Required for live use
						</span>
					) : null}
					{field.readOnly ? (
						<span className="ml-2 text-[10px] font-normal tracking-wide text-slate-500 uppercase dark:text-slate-400">
							Automatic
						</span>
					) : null}
				</Label>
				{field.type === "registered-taxes" ? (
					<CompanyRegisteredTaxesEditor
						id={id}
						invalid={Boolean(issue)}
						value={fieldValue(field.key, draft)}
						disabled={disabled || field.readOnly}
						onChange={value => updateDraftValue(field.key, value)}
					/>
				) : field.type === "image" ? (
					<CompanyLogoUpload
						id={id}
						value={fieldValue(field.key, draft)}
						name={draft.tradeName || draft.legalName || "Company"}
						disabled={disabled}
						onChange={url => updateDraftValue(field.key, url)}
						onBusyChange={setIsUploadingImage}
					/>
				) : field.type === "checkbox" ? (
					<input
						id={id}
						type="checkbox"
						aria-label={field.label}
						className="border-input accent-primary size-4"
						checked={fieldValue(field.key, draft) === "Yes"}
						disabled={disabled || field.readOnly}
						onChange={event => updateDraftValue(field.key, event.target.checked ? "Yes" : "No")}
					/>
				) : field.type === "textarea" ? (
					<Textarea
						id={id}
						value={fieldValue(field.key, draft)}
						placeholder={field.placeholder}
						readOnly={field.readOnly}
						disabled={disabled || field.readOnly}
						required={field.required}
						aria-invalid={issue ? true : undefined}
						aria-describedby={describedBy}
						onChange={event => updateDraftValue(field.key, event.target.value)}
						className={`${inputClass} min-h-24 resize-y py-3`}
					/>
				) : field.type === "select" ? (
					<select
						id={id}
						value={fieldValue(field.key, draft)}
						disabled={disabled || field.readOnly}
						required={field.required}
						aria-invalid={issue ? true : undefined}
						aria-describedby={describedBy}
						onChange={event => updateDraftValue(field.key, event.target.value)}
						className={`${inputClass} text-foreground w-full border outline-none focus-visible:ring-4`}
					>
						<option value="">Select {field.label.toLowerCase()}</option>
						{optionsForField(field, fieldValue(field.key, draft))?.map(option => (
							<option key={option} value={option}>
								{field.optionLabels?.[option] ?? displayValue(option)}
							</option>
						))}
					</select>
				) : (
					<div className="relative">
						<Input
							id={id}
							type={
								field.type === "number"
									? "number"
									: field.type === "date"
										? "date"
										: field.key === "registeredEmail"
											? "email"
											: field.key === "registeredPhone"
												? "tel"
												: "text"
							}
							value={fieldValue(field.key, draft)}
							readOnly={field.readOnly}
							disabled={disabled || field.readOnly}
							required={field.required}
							placeholder={field.placeholder}
							aria-invalid={issue ? true : undefined}
							aria-describedby={describedBy}
							onChange={event => updateDraftValue(field.key, event.target.value)}
							className={`${inputClass} ${field.readOnly ? "bg-slate-50 text-slate-500" : ""}`}
						/>
					</div>
				)}
				{issue ? (
					<p
						id={`${id}-error`}
						className="mt-2 text-xs leading-5 font-medium text-red-700 dark:text-red-300"
					>
						{issue}
					</p>
				) : null}
				{field.helpText ? (
					<p
						id={`${id}-help`}
						className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400"
					>
						{field.helpText}
					</p>
				) : null}
			</div>
		)
	}

	function renderSectionFields(section: SetupFormSection, idPrefix: string) {
		return (
			<div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
				{section.fields
					.map(key => fieldByKey.get(key))
					.filter((field): field is SetupFormField =>
						Boolean(
							field &&
							((field.visibleWhen?.(draft) ?? true) ||
								(field.keepVisibleWhileEditing &&
									selectedRecord &&
									(field.visibleWhen?.(selectedRecord) ?? true)))
						)
					)
					.map(field => renderProfileField(field, idPrefix))}
			</div>
		)
	}

	function renderProfileForm(idPrefix: string, showRail = false) {
		idPrefix = idPrefix.replace(/\s+/g, "-")
		const requiredFields = fields.filter(
			field => (field.required || field.requiredForLive) && (field.visibleWhen?.(draft) ?? true)
		)
		const completedFields = requiredFields.filter(field =>
			profileFieldComplete(field, draft)
		).length
		const sections = profileFormSections()
		const compact = isOnboarding && Boolean(onboardingLayout)
		return (
			<div
				className={
					showRail
						? "grid items-start gap-6 lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8"
						: "min-w-0"
				}
			>
				{showRail ? (
					<aside className="lg:sticky lg:top-6">
						<div className="overflow-hidden rounded-2xl border border-[#204888]/10 bg-[#152b4d] p-5 text-white shadow-sm">
							<div className="text-[10px] font-semibold tracking-[0.18em] text-blue-200 uppercase">
								Company setup
							</div>
							<h2 className="mt-3 text-xl font-semibold tracking-tight">Company details</h2>
							<p className="mt-2 text-xs leading-5 text-slate-300">
								{compact
									? "These details are printed on your invoices, as the BIR requires."
									: "These details appear on your invoices, tax forms, and financial reports."}
							</p>
							<div className="mt-6 flex items-baseline justify-between text-xs">
								<span className="text-slate-300">Required fields</span>
								<span className="font-semibold tabular-nums">
									{completedFields}
									<span className="font-normal text-slate-400"> / {requiredFields.length}</span>
								</span>
							</div>
							<div
								role="progressbar"
								aria-label="Company details entered"
								aria-valuemin={0}
								aria-valuemax={requiredFields.length}
								aria-valuenow={completedFields}
								className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15"
							>
								<div
									className="h-full rounded-full bg-white transition-[width] motion-reduce:transition-none"
									style={{
										width: `${requiredFields.length ? (completedFields / requiredFields.length) * 100 : 0}%`,
									}}
								/>
							</div>
						</div>
						<nav
							aria-label="Company profile sections"
							className="mt-3 grid grid-cols-2 gap-1 lg:grid-cols-1"
						>
							{sections.map((section, index) => {
								const required = section.fields
									.map(key => fieldByKey.get(key))
									.filter((field): field is SetupFormField =>
										Boolean(
											field &&
											(field.required || field.requiredForLive) &&
											(field.visibleWhen?.(draft) ?? true)
										)
									)
								const issueCount = section.fields.filter(key => draftIssues[key]).length
								const complete =
									!issueCount &&
									required.length > 0 &&
									required.every(field => profileFieldComplete(field, draft))
								return (
									<a
										key={section.id}
										href={`#${idPrefix}-${section.id}`}
										className="text-foreground dark:hover:bg-card group flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-medium transition-colors hover:bg-white hover:text-[#204888] focus-visible:outline-2 focus-visible:outline-[#204888] dark:hover:text-blue-200"
									>
										<span
											className={`flex size-7 shrink-0 items-center justify-center rounded-lg border text-[11px] ${issueCount ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300" : complete ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "dark:border-border dark:bg-card border-slate-200 bg-white text-slate-500 dark:text-slate-400"}`}
										>
											{complete ? (
												<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" />
											) : (
												`0${index + 1}`
											)}
										</span>
										{section.title}
										{issueCount ? (
											<span className="ml-auto text-xs text-red-700 dark:text-red-300">
												{issueCount}
											</span>
										) : null}
									</a>
								)
							})}
						</nav>
					</aside>
				) : null}
				<div className="min-w-0 space-y-5">
					{compact ? null : renderReadinessSummary(draft, draftIssues, idPrefix)}
					{sections.map((section, index) => (
						<section
							key={section.id}
							id={`${idPrefix}-${section.id}`}
							aria-labelledby={`${idPrefix}-${section.id}-title`}
							className={`dark:bg-card scroll-mt-6 overflow-hidden rounded-lg border bg-white shadow-[0_2px_8px_-4px_rgba(15,23,42,0.10)] ${section.fields.some(key => draftIssues[key]) ? "border-red-200 dark:border-red-900/70" : "dark:border-border border-slate-200/90"}`}
						>
							<div className="dark:border-border flex items-start gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
								<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#204888]/7 text-xs font-semibold text-[#204888] dark:text-blue-300">
									0{index + 1}
								</span>
								<div>
									<h2
										id={`${idPrefix}-${section.id}-title`}
										className="dark:text-foreground text-base font-semibold tracking-tight text-[#152b4d]"
									>
										{section.title}
									</h2>
									{section.fields.some(key => draftIssues[key]) ? (
										<p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300">
											{section.fields.filter(key => draftIssues[key]).length} to complete or correct
										</p>
									) : null}
									<p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
										{section.description}
									</p>
								</div>
							</div>
							<div className="p-5 sm:p-6">
								{section.kind === "on-file" ? renderOnFileSummary(section.fields) : null}
								{section.kind ? (
									<details
										open={section.fields.some(key => draftIssues[key]) || undefined}
										className={section.kind === "on-file" ? "mt-5" : undefined}
									>
										<summary className="w-fit cursor-pointer rounded-md py-1 text-sm font-medium text-[#204888] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#204888] dark:text-blue-300">
											{section.kind === "on-file"
												? "Change these details"
												: "Show optional details"}
										</summary>
										<div className="mt-4">{renderSectionFields(section, idPrefix)}</div>
									</details>
								) : (
									renderSectionFields(section, idPrefix)
								)}
							</div>
						</section>
					))}
				</div>
			</div>
		)
	}

	function openCreate() {
		if (!canCreateRecord) {
			setRowActionError(maxRecordsMessage)
			return
		}
		resetDraft()
		if (showOnboardingRecords)
			setDraft(current => ({
				...current,
				accountCode: "",
				accountName: "",
				code: "",
				name: "",
				...typedValues,
			}))
		setDialogMode("create")
	}

	function openEdit(record: SetupRecord) {
		setFocusField(null)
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
					setRows(applyLoadResult(await initialLoad()))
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
		if (setupStep === "company" && initialLoad && !profileReadSucceeded.current) {
			setFormError(
				"Reload this page before saving. Your existing company profile could not be loaded."
			)
			return false
		}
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
					setRows(applyLoadResult(await initialLoad()))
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

		if (setupStep === "company") setupProgress.clearDraft("company")
		if (typedForm && !editing) setupProgress.clearTyped?.(typedForm)
		void setupProgress.refresh()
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
		const saved = await saveDraft()
		if (saved && setupStep === "company") toast.success("Company profile saved successfully.")
	}

	async function continueOnboarding() {
		if (onboardingContinuePending.current || mutationPending.current) return
		const sourceCompanyId = setupProgress.state.companyId
		const current = () =>
			onboardingMounted.current &&
			(!persistedRecordModule || onboardingCompanyId.current === sourceCompanyId)
		onboardingContinuePending.current = true
		setIsCompletingSetup(true)
		try {
			const emptyRecordDraft = persistedRecordModule && !selectedRecord && !draftHasInput(draft)
			if (!emptyRecordDraft) {
				const didSave = await saveDraft({
					closeDialog: false,
					skipEmptyDraftIfComplete: true,
					resetAfterSave: Boolean(persistedRecordModule && !selectedRecord),
				})
				if (!didSave || !current()) return
				setIsCompletingSetup(true)
			}

			if (persistedRecordModule) {
				const readiness = await setupProgress.refresh()
				if (!current()) return
				if (!readiness?.companyId || readiness.companyId !== sourceCompanyId) {
					setFormError("Unable to verify this company’s setup readiness. Reload before continuing.")
					return
				}
				if (!readiness.setupSteps[persistedRecordModule]) {
					setFormError(
						persistedRecordModule === "accounts"
							? "Chart of Accounts is not ready. Create or activate an account with Posting Account set to Yes, or use Skip for now. Saved drafts do not complete this step."
							: "Tax Configuration is not ready. Create or activate the sales tax codes required by this company’s Business Tax Registration, or use Skip for now. Saved drafts do not complete this step."
					)
					return
				}
				setFormError(null)
			}

			if (nextStep) {
				router.push(nextStep.href as never)
				return
			}

			const response = await fetch("/api/v1/setup/finish-onboarding", {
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
			if (current())
				setFormError(
					persistedRecordModule
						? "Unable to verify this company’s setup readiness. Reload before continuing."
						: "Unable to finish setup. Please try again."
				)
		} finally {
			onboardingContinuePending.current = false
			if (onboardingMounted.current) setIsCompletingSetup(false)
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
			<SetupLoadingSkeleton
				variant={
					profileLayout
						? "profile"
						: setupStep === "tax"
							? "tax"
							: setupStep === "accounts"
								? "accounts"
								: "table"
				}
				mode={isOnboarding ? "onboarding" : "workspace"}
				title={title}
				description={pageDescription}
				breadcrumbs={breadcrumbs}
			/>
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
			<DialogContent
				className={
					profileLayout
						? "max-h-[90vh] gap-0 overflow-y-auto rounded-lg p-0 sm:max-w-6xl"
						: "max-h-[90vh] overflow-y-auto sm:max-w-3xl"
				}
			>
				<DialogHeader
					className={
						profileLayout && dialogMode === "view"
							? "dark:border-border dark:via-background border-b border-slate-200 bg-gradient-to-br from-slate-50 via-white to-blue-50 px-6 py-7 text-left sm:px-8 dark:from-slate-950 dark:to-slate-900"
							: profileLayout
								? "border-b px-6 py-5"
								: undefined
					}
				>
					{profileLayout && dialogMode === "view" && selectedRecord ? (
						<div className="flex items-start gap-4 pr-7 sm:gap-5">
							<div className="dark:border-border dark:bg-card flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white text-xl font-semibold text-[#204888] shadow-sm sm:size-20">
								{selectedRecord.logoUrl ? (
									<Image
										src={selectedRecord.logoUrl}
										alt={
											selectedRecord.logoAlt ||
											`${selectedRecord.tradeName || selectedRecord.legalName} logo`
										}
										width={80}
										height={80}
										className="size-full object-contain p-2"
										unoptimized
									/>
								) : (
									String(selectedRecord.tradeName || selectedRecord.legalName || "Company")
										.split(/\s+/)
										.filter(Boolean)
										.slice(0, 2)
										.map(word => word[0]?.toUpperCase())
										.join("")
								)}
							</div>
							<div className="min-w-0 flex-1">
								<p className="text-xs font-semibold tracking-[0.16em] text-[#204888] uppercase dark:text-blue-300">
									Company profile
								</p>
								<DialogTitle className="dark:text-foreground mt-2 text-xl leading-tight font-semibold tracking-tight break-words text-[#152b4d] sm:text-2xl">
									{selectedRecord.tradeName || selectedRecord.legalName || "Company profile"}
								</DialogTitle>
								<DialogDescription className="mt-1 break-words">
									{selectedRecord.legalName && selectedRecord.legalName !== selectedRecord.tradeName
										? selectedRecord.legalName
										: selectedRecord.referenceNo}
								</DialogDescription>
								<div className="mt-4 flex flex-wrap gap-2 text-xs">
									<span className="dark:border-border dark:bg-card dark:text-muted-foreground rounded-full border border-slate-200 bg-white px-3 py-1.5 text-slate-600">
										{selectedRecord.referenceNo}
									</span>
									{selectedRecord.tin ? (
										<span className="dark:border-border dark:bg-card dark:text-muted-foreground rounded-full border border-slate-200 bg-white px-3 py-1.5 text-slate-600">
											TIN {selectedRecord.tin}
										</span>
									) : null}
									<span className="rounded-full bg-blue-100 px-3 py-1.5 font-medium text-[#204888] dark:bg-blue-950 dark:text-blue-200">
										{selectedRecord.status}
									</span>
								</div>
							</div>
						</div>
					) : (
						<>
							<DialogTitle className={profileLayout ? "text-lg font-semibold" : undefined}>
								{dialogMode === "view"
									? `View ${shortTitle}`
									: dialogMode === "edit"
										? `Edit ${shortTitle}`
										: `Add ${shortTitle}`}
							</DialogTitle>
							<DialogDescription>
								{dialogMode === "view"
									? selectedRecord?.referenceNo
									: (formDescription ?? "Fields marked with * are required.")}
							</DialogDescription>
						</>
					)}
				</DialogHeader>

				{dialogMode === "view" && selectedRecord ? (
					<div
						className={
							profileLayout
								? "dark:bg-background grid gap-4 bg-slate-50 p-4 sm:grid-cols-2 sm:p-6"
								: "grid gap-4"
						}
					>
						{profileLayout ? (
							<div className="sm:col-span-2">
								{renderReadinessSummary(selectedRecord, selectedIssues)}
							</div>
						) : (
							renderReadinessSummary(selectedRecord, selectedIssues)
						)}
						{previewSections
							.filter(section => !profileLayout || section.title !== "Company Identity")
							.map((section, index) => (
								<div
									key={section.title}
									className={
										profileLayout
											? `dark:border-border dark:bg-card rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${section.title === "BIR Registration" || section.title === "Registered Taxes" ? "sm:col-span-2" : ""}`
											: "rounded-lg border p-4"
									}
								>
									<h3
										className={
											profileLayout
												? "dark:text-foreground flex items-center gap-3 text-base font-semibold text-[#152b4d]"
												: "font-semibold"
										}
									>
										{profileLayout ? (
											<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-semibold text-[#204888] dark:bg-blue-950 dark:text-blue-200">
												{String(index + 1).padStart(2, "0")}
											</span>
										) : null}
										{section.title}
									</h3>
									<div
										className={
											profileLayout
												? "mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2"
												: "mt-3 grid gap-3 sm:grid-cols-2"
										}
									>
										{section.fields
											.filter(
												fieldKey =>
													(fieldByKey
														.get(fieldKey)
														?.visibleWhen?.(selectedRecord, selectedRecord) ??
														true) &&
													(!profileLayout || fieldKey !== "logoUrl")
											)
											.map(fieldKey => {
												const field = fields.find(item => item.key === fieldKey)
												return (
													<div
														key={fieldKey}
														className={`${field?.fullWidth || field?.type === "textarea" || field?.type === "registered-taxes" ? "sm:col-span-2" : ""} ${selectedIssues[fieldKey] ? "rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/20" : ""}`}
													>
														<div className="text-muted-foreground text-xs font-medium">
															{field?.label ?? fieldKey}
														</div>
														<div className="mt-1 text-sm font-medium break-words">
															{recordValue(fieldKey, selectedRecord) || "-"}
														</div>
														{selectedIssues[fieldKey] ? (
															<p className="mt-2 text-xs leading-5 text-red-700 dark:text-red-300">
																{selectedIssues[fieldKey]}
															</p>
														) : null}
													</div>
												)
											})}
									</div>
								</div>
							))}
					</div>
				) : profileLayout && formSections.length ? (
					<div className="dark:bg-background bg-slate-50 p-4 sm:p-6">
						{renderProfileForm(shortTitle, true)}
					</div>
				) : (
					<div className="grid gap-4 sm:grid-cols-2">
						{fields
							.filter(field => field.visibleWhen?.(draft, selectedRecord) ?? true)
							.map(field => (
								<div
									key={field.key}
									className={
										field.fullWidth || field.type === "textarea" ? "sm:col-span-2" : undefined
									}
								>
									<Label htmlFor={`${shortTitle}-${field.key}`}>
										{field.label}
										{field.required ? <span className="text-destructive"> *</span> : null}
									</Label>
									{field.type === "registered-taxes" ? (
										<CompanyRegisteredTaxesEditor
											id={`${shortTitle}-${field.key}`}
											value={fieldValue(field.key, draft)}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											onChange={value => updateDraftValue(field.key, value)}
										/>
									) : field.type === "image" ? (
										<CompanyLogoUpload
											id={`${shortTitle}-${field.key}`}
											value={fieldValue(field.key, draft)}
											name={draft.tradeName || draft.legalName || "Company"}
											disabled={isSaving || isCompletingSetup}
											onChange={url => updateDraftValue(field.key, url)}
											onBusyChange={setIsUploadingImage}
										/>
									) : field.type === "checkbox" ? (
										<input
											id={`${shortTitle}-${field.key}`}
											type="checkbox"
											aria-label={field.label}
											className="border-input accent-primary mt-1 size-4"
											checked={fieldValue(field.key, draft) === "Yes"}
											disabled={isSaving || isCompletingSetup || field.readOnly}
											onChange={event =>
												updateDraftValue(field.key, event.target.checked ? "Yes" : "No")
											}
										/>
									) : field.type === "textarea" ? (
										<Textarea
											id={`${shortTitle}-${field.key}`}
											value={fieldValue(field.key, draft)}
											placeholder={field.placeholder}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className="mt-1"
										/>
									) : field.type === "select" ? (
										<select
											id={`${shortTitle}-${field.key}`}
											value={fieldValue(field.key, draft)}
											aria-describedby={
												field.hint?.(draft) ? `${shortTitle}-${field.key}-hint` : undefined
											}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className="border-input bg-background mt-1 h-9 w-full rounded-lg border px-3 text-sm"
										>
											<option value="">Select {field.label}</option>
											{optionsForField(field, fieldValue(field.key, draft))?.map(option => (
												<option key={option} value={option}>
													{field.optionLabels?.[option] ?? option}
												</option>
											))}
										</select>
									) : (
										<Input
											id={`${shortTitle}-${field.key}`}
											type={
												field.type === "number" ? "number" : field.type === "date" ? "date" : "text"
											}
											value={fieldValue(field.key, draft)}
											aria-describedby={
												field.hint?.(draft) ? `${shortTitle}-${field.key}-hint` : undefined
											}
											readOnly={field.readOnly || field.lockedWhen?.(draft)}
											disabled={field.readOnly || isSaving || isCompletingSetup}
											placeholder={field.placeholder}
											onChange={event => updateDraftValue(field.key, event.target.value)}
											className={field.lockedWhen?.(draft) ? "bg-muted mt-1" : "mt-1"}
										/>
									)}
									{field.hint?.(draft) ? (
										<p
											id={`${shortTitle}-${field.key}-hint`}
											className="text-muted-foreground mt-1.5 text-xs leading-5"
										>
											{field.hint(draft)}
										</p>
									) : null}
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

				<DialogFooter
					className={
						profileLayout
							? "dark:bg-card sticky bottom-0 z-10 rounded-b-2xl bg-white px-6 py-4"
							: undefined
					}
				>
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
			<main className="text-foreground dark:bg-background min-h-screen bg-slate-50 px-4 py-5 md:px-8 md:py-8">
				<div className="mx-auto flex w-full max-w-7xl flex-col gap-5">
					<header className="flex justify-end">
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

					<SetupStepNavigation
						disabled={isSaving || isCompletingSetup || isUploadingImage || isRowActionSaving}
					/>

					<section
						className={
							profileLayout
								? "mx-auto w-full max-w-6xl pb-2"
								: "bg-background mx-auto w-full max-w-5xl rounded-3xl border shadow-2xl shadow-slate-900/10"
						}
					>
						<div className={profileLayout ? "pt-4 pb-7 sm:pt-6" : "border-b px-5 py-5 md:px-7"}>
							<div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
								<div>
									{profileLayout ? (
										<p className="text-[11px] font-semibold tracking-[0.18em] text-[#204888] uppercase dark:text-blue-300">
											Your business workspace
										</p>
									) : (
										<Badge className="bg-[#204888] text-white hover:bg-[#204888]">
											Workspace setup
										</Badge>
									)}
									<h1
										className={
											profileLayout
												? "dark:text-foreground mt-2 text-3xl font-semibold tracking-tight text-[#152b4d] md:text-4xl"
												: "text-foreground mt-3 text-2xl font-semibold tracking-tight md:text-3xl"
										}
									>
										{title}
									</h1>
									<p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
										{pageDescription}
									</p>
								</div>
								{profileLayout ? (
									<p className="shrink-0 text-xs text-slate-600 md:pt-8 dark:text-slate-400">
										<span className="text-[#d72f35]">*</span> Required information
									</p>
								) : null}
							</div>
						</div>

						{renderedBeforeContent ? (
							<div className="px-5 pt-5 md:px-7">{renderedBeforeContent}</div>
						) : null}

						{!showOnboardingRecords && profileLayout && formSections.length ? (
							renderProfileForm(`onboarding-${shortTitle}`, true)
						) : !showOnboardingRecords ? (
							<div className="p-5 md:p-7">
								<div className="grid gap-4 sm:grid-cols-2">
									{fields
										.filter(field => field.visibleWhen?.(draft) ?? true)
										.map(field => (
											<div
												key={field.key}
												className={
													field.fullWidth || field.type === "textarea" ? "sm:col-span-2" : undefined
												}
											>
												<Label
													htmlFor={`onboarding-${shortTitle}-${field.key}`}
													className="dark:text-foreground text-slate-800"
												>
													{field.label}
													{field.required ? <span className="text-destructive"> *</span> : null}
												</Label>
												{field.type === "registered-taxes" ? (
													<CompanyRegisteredTaxesEditor
														id={`onboarding-${shortTitle}-${field.key}`}
														value={fieldValue(field.key, draft)}
														disabled={field.readOnly || isSaving || isCompletingSetup}
														onChange={value => updateDraftValue(field.key, value)}
													/>
												) : field.type === "image" ? (
													<CompanyLogoUpload
														id={`onboarding-${shortTitle}-${field.key}`}
														value={fieldValue(field.key, draft)}
														name={draft.tradeName || draft.legalName || "Company"}
														disabled={isSaving || isCompletingSetup}
														onChange={url => updateDraftValue(field.key, url)}
														onBusyChange={setIsUploadingImage}
													/>
												) : field.type === "checkbox" ? (
													<input
														id={`onboarding-${shortTitle}-${field.key}`}
														type="checkbox"
														aria-label={field.label}
														className="border-input accent-primary mt-1 size-4"
														checked={fieldValue(field.key, draft) === "Yes"}
														disabled={field.readOnly}
														onChange={event =>
															updateDraftValue(field.key, event.target.checked ? "Yes" : "No")
														}
													/>
												) : field.type === "textarea" ? (
													<Textarea
														id={`onboarding-${shortTitle}-${field.key}`}
														value={fieldValue(field.key, draft)}
														readOnly={field.readOnly}
														disabled={field.readOnly}
														placeholder={field.placeholder}
														onChange={event => updateDraftValue(field.key, event.target.value)}
														className="bg-background! text-foreground! dark:border-border mt-1 min-h-20 rounded-2xl border-slate-200 placeholder:text-slate-400"
													/>
												) : field.type === "select" ? (
													<select
														id={`onboarding-${shortTitle}-${field.key}`}
														value={fieldValue(field.key, draft)}
														onChange={event => updateDraftValue(field.key, event.target.value)}
														className="bg-background text-foreground dark:border-border mt-1 h-10 w-full rounded-2xl border border-slate-200 px-3 text-sm"
													>
														<option value="">Select {field.label}</option>
														{optionsForField(field, fieldValue(field.key, draft))?.map(option => (
															<option key={option} value={option}>
																{field.optionLabels?.[option] ?? option}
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
														value={fieldValue(field.key, draft)}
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

								<RecordTableViewport
									label={`${title} records`}
									className={`dark:border-border mt-4 rounded-2xl border border-slate-200 ${responsiveTable ? tableStyles.viewport : ""}`}
								>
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
													<td data-label="Reference" className="px-3 py-3 align-top font-medium">
														{row.referenceNo}
													</td>
													{columns.map(column => (
														<td
															key={column.key}
															data-label={column.label}
															className="px-3 py-3 align-top"
														>
															<div>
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
															</div>
														</td>
													))}
													<td data-label="Status" className="px-3 py-3 align-top">
														<span
															className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
														>
															{row.status}
														</span>
													</td>
													<td data-label="Actions" className="px-3 py-3 align-top">
														<RowActionsMenu
															label={`Actions for ${row.accountCode || row.code || row.referenceNo}`}
														>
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
														</RowActionsMenu>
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

						{formError && !profileLayout ? (
							<div className="border-destructive/40 bg-destructive/5 text-destructive mx-5 mb-4 rounded-2xl border p-3 text-sm md:mx-7">
								{formError}
							</div>
						) : null}

						<footer
							className={
								profileLayout
									? "dark:border-border dark:bg-card/95 sticky bottom-4 z-20 mt-6 flex flex-col-reverse gap-3 rounded-2xl border border-slate-200 bg-white/95 px-5 py-4 shadow-[0_8px_32px_-12px_rgba(15,23,42,0.2)] backdrop-blur-md sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
									: "bg-muted/30 flex flex-col-reverse gap-3 rounded-b-3xl border-t px-5 py-4 sm:flex-row sm:items-center sm:justify-between md:px-7"
							}
						>
							{profileLayout && formError ? (
								<p
									role="alert"
									className="border-destructive/20 bg-destructive/5 text-destructive order-last w-full rounded-xl border px-3 py-2.5 text-sm sm:order-first"
								>
									{formError}
								</p>
							) : null}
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
							) : typedValues ? (
								<p className="text-muted-foreground text-xs">Draft saved on this device</p>
							) : null}
							{setupStep ? (
								<SkipSetupStepButton
									step={setupStep}
									disabled={isSaving || isCompletingSetup || isUploadingImage || isRowActionSaving}
								/>
							) : null}
							<Button
								type="button"
								size="lg"
								disabled={isCompletingSetup || isUploadingImage || isRowActionSaving}
								onClick={continueOnboarding}
								className={
									profileLayout
										? "h-11 rounded-xl bg-[#204888] px-5 text-white hover:bg-[#173764]"
										: undefined
								}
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
				canCreateRecord && !profileLayout ? (
					<Button type="button" onClick={openCreate}>
						Add {shortTitle}
					</Button>
				) : undefined
			}
		>
			<div className="space-y-4">
				{renderedBeforeContent}
				{!profileLayout && summaryMetrics.length > 0 ? (
					<section
						aria-label={`${shortTitle} overview`}
						className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4"
					>
						{summaryMetrics.map(metric => (
							<DirectorySummaryCard
								key={metric.label}
								label={metric.label}
								value={metric.value}
								description={metric.detail}
								icon={metric.icon}
							/>
						))}
					</section>
				) : null}
				{!dialogMode && !pendingRowAction && (formError || rowActionError) ? (
					<div
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive rounded-lg border p-3 text-sm"
					>
						{formError || rowActionError}
					</div>
				) : null}

				{profileLayout && profileRecord ? (
					<div className="space-y-5">
						<section className="dark:border-border dark:bg-card overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
							<div className="h-1 bg-[#204888]" />
							<div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
								<div className="flex min-w-0 items-center gap-4">
									<div className="dark:border-border dark:bg-background flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-2xl font-semibold text-[#204888] dark:text-blue-300">
										{profileRecord.logoUrl ? (
											<Image
												src={profileRecord.logoUrl}
												alt={
													profileRecord.logoAlt ||
													`${profileRecord.tradeName || profileRecord.legalName} logo`
												}
												width={80}
												height={80}
												className="size-full object-contain p-2"
												unoptimized
											/>
										) : (
											String(
												profileRecord.tradeName || profileRecord.legalName || "Company Profile"
											)
												.split(/\s+/)
												.filter(Boolean)
												.slice(0, 2)
												.map(word => word[0]?.toUpperCase())
												.join("")
										)}
									</div>
									<div className="min-w-0">
										<p className="mb-1 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
											Your company
										</p>
										<h2 className="dark:text-foreground text-xl font-semibold tracking-tight break-words text-[#152b4d] sm:text-2xl">
											{profileRecord.legalName || "Complete your company profile"}
										</h2>
										<div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
											{profileRecord.tradeName ? <span>{profileRecord.tradeName}</span> : null}
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${getStatusChipClass(profileRecord.status)}`}
											>
												{profileRecord.status}
											</span>
										</div>
									</div>
								</div>
								<div className="flex shrink-0 gap-2">
									<Button
										type="button"
										variant="outline"
										className="h-10 rounded-md px-4"
										onClick={() => openView(profileRecord)}
									>
										View Record
									</Button>
									<Button
										type="button"
										className="h-10 rounded-md bg-[#204888] px-4 text-white hover:bg-[#173764]"
										onClick={() => openEdit(profileRecord)}
									>
										Edit Profile
									</Button>
								</div>
							</div>
							<dl className="dark:border-border dark:bg-background/40 grid gap-4 border-t border-slate-200 bg-slate-50/60 px-5 py-4 sm:grid-cols-2 sm:px-6 xl:grid-cols-4">
								{["tin", "rdoCode", "businessTaxRegime", "issuingScope"].map(key => (
									<div key={key}>
										<dt className="text-[13px] text-slate-500 dark:text-slate-400">
											{fieldLabel(key)}
										</dt>
										<dd className="mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
											{fieldValue(key, profileRecord) || "Not provided"}
										</dd>
									</div>
								))}
							</dl>
						</section>
						{renderReadinessSummary(profileRecord, profileIssues)}
						<div className="min-w-0">
							<div className="min-w-0 space-y-6">
								{formSections.map((section, index) => (
									<section
										key={section.id}
										id={`profile-overview-${section.id}`}
										className={`dark:bg-card scroll-mt-6 overflow-hidden rounded-lg border bg-white ${section.fields.some(key => profileIssues[key]) ? "border-red-200 dark:border-red-900/70" : "dark:border-border border-slate-200"}`}
									>
										<div className="dark:border-border flex items-center gap-3 border-b border-slate-200 px-5 py-3 sm:px-6">
											<span className="flex size-7 items-center justify-center rounded-lg bg-[#204888]/7 text-[11px] font-semibold text-[#204888] dark:text-blue-300">
												0{index + 1}
											</span>
											<h3 className="dark:text-foreground text-base font-semibold text-[#152b4d]">
												{section.title}
											</h3>
											{section.fields.some(key => profileIssues[key]) ? (
												<span className="ml-auto text-xs font-medium text-red-700 dark:text-red-300">
													Needs attention
												</span>
											) : null}
										</div>
										<dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2 sm:px-6">
											{section.fields
												.filter(key => key !== "logoUrl")
												.filter(key => fieldByKey.get(key)?.visibleWhen?.(profileRecord) ?? true)
												.map(key => (
													<div
														key={key}
														className={`min-w-0 ${fieldByKey.get(key)?.fullWidth || fieldByKey.get(key)?.type === "textarea" ? "sm:col-span-2" : ""} ${profileIssues[key] ? "rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-900 dark:bg-red-950/20" : ""}`}
													>
														<dt className="text-[13px] text-slate-500 dark:text-slate-400">
															{fieldLabel(key)}
														</dt>
														<dd className="mt-1 text-sm leading-relaxed break-words text-slate-700 dark:text-slate-200">
															{recordValue(key, profileRecord) || (
																<span className="text-slate-500 dark:text-slate-400">
																	Not provided
																</span>
															)}
															{profileIssues[key] ? (
																<p className="mt-2 text-xs leading-5 text-red-700 dark:text-red-300">
																	{profileIssues[key]}
																</p>
															) : null}
														</dd>
													</div>
												))}
										</dl>
									</section>
								))}
							</div>
						</div>
					</div>
				) : profileLayout ? (
					<section className="dark:border-border dark:bg-card rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
						<div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#204888]/7 text-sm font-semibold text-[#204888] dark:text-blue-300">
							01
						</div>
						<h2 className="mt-5 text-xl font-semibold tracking-tight">
							Let’s introduce your company
						</h2>
						<p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500">
							Add your registered business details to personalize invoices and keep your reports
							consistent.
						</p>
						<Button
							type="button"
							className="mt-6 h-11 rounded-xl bg-[#204888] px-5 text-white hover:bg-[#173764]"
							onClick={openCreate}
						>
							Set up company profile
						</Button>
					</section>
				) : (
					<section
						aria-labelledby="setup-records-heading"
						data-page-enter-item=""
						data-page-enter-role="card"
						className="bg-card min-w-0 overflow-hidden rounded-xl border p-4 shadow-sm"
					>
						<div className="-mx-4 -mt-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
							<div className="min-w-0 space-y-1">
								<h2 id="setup-records-heading" className="text-base font-semibold tracking-tight">
									{shortTitle} records
								</h2>
								<p className="text-muted-foreground text-sm">
									Review your records and use the filters to find what you need.
								</p>
							</div>
							<span className="bg-muted text-muted-foreground rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums">
								{filteredRows.length} {filteredRows.length === 1 ? "record" : "records"}
							</span>
						</div>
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

						<ModuleTableShell
							className={`mt-0 rounded-none border-0 ${responsiveTable ? tableStyles.viewport : ""}`}
						>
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
											<td data-label="Reference" className="px-3 py-3 align-top font-medium">
												{row.referenceNo}
											</td>
											{visibleColumns.map(column => (
												<td
													key={column.key}
													data-label={column.label}
													className="px-3 py-3 align-top"
												>
													<div>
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
													</div>
												</td>
											))}
											<td data-label="Status" className="px-3 py-3 align-top">
												<span
													className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusChipClass(row.status)}`}
												>
													{row.status}
												</span>
											</td>
											<td data-label="Actions" className="px-3 py-3 text-right align-top">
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
					</section>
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
