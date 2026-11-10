"use client"

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type CSSProperties,
	type MouseEvent,
} from "react"
import { useTheme } from "next-themes"
import { toast } from "sonner"

import type { AuthSession } from "@repo/auth"
import {
	CompanyBiDefinitionResponseSchema,
	CompanyBiDefinitionSchema,
	createDefaultCompanyBiDefinition,
	type CompanyBiDefinitionResponse,
	type CompanyBiFilters,
	type CompanyBiRecordsQuery,
} from "@repo/contracts/company-bi"

import { AppSidebar } from "@/core/components/sidebar/app-sidebar"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Separator } from "@/core/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/core/components/ui/sidebar"
import type { SetupProgressState } from "@/core/lib/setup-progress"
import { ACCOUNTING_MODULES } from "@/features/accounting-fmis/accounting-modules"
import { SetupOnboardingProvider } from "@/app/(site)/(workspace)/accounting/components/setup-onboarding-context"
import shell from "@/app/(site)/(workspace)/workspace-shell.module.css"

import { BiRecordsDialog } from "../components/bi-records-dialog"
import { CompanyBiDashboardView } from "../components/company-bi-dashboard"
import { createCompanyBiEditorStore } from "../lib/company-bi-editor-store"
import { downloadCompanyBiExport, openCompanyBiPrintWindow } from "../lib/company-bi-export"
import styles from "./company-bi-design-preview.module.css"
import {
	companyBiPreviewRecords,
	companyBiPreviewSnapshot,
	type BiPreviewDataState,
} from "./company-bi-preview-data"

const STORAGE = "quanby:development:company-bi-preview:v1"
type SavedPreview = { response: CompanyBiDefinitionResponse; persistedActions: number }
type SaveMode = "success" | "failure" | "conflict"
const fresh = (): SavedPreview => ({
	response: {
		definition: createDefaultCompanyBiDefinition(),
		revision: 0,
		updatedAt: null,
		canEdit: true,
	},
	persistedActions: 0,
})

function readSaved(): SavedPreview {
	try {
		const value: unknown = JSON.parse(localStorage.getItem(STORAGE) ?? "null")
		if (value && typeof value === "object" && "response" in value && "persistedActions" in value) {
			const response = CompanyBiDefinitionResponseSchema.safeParse(value.response)
			if (
				response.success &&
				Number.isSafeInteger(value.persistedActions) &&
				Number(value.persistedActions) >= 0
			)
				return { response: response.data, persistedActions: Number(value.persistedActions) }
		}
	} catch {
		/* A missing or obsolete preview cache starts with a virtual preset. */
	}
	return fresh()
}

// Display props only. This object never creates, authenticates, or changes a session.
const displaySession = {
	session: {
		id: "bi-preview-display-only",
		userId: "bi-preview",
		token: "display-only",
		expiresAt: new Date("2099-01-01"),
		createdAt: new Date("2026-11-05"),
		updatedAt: new Date("2026-11-05"),
	},
	user: {
		id: "bi-preview",
		name: "Demo company admin",
		email: "preview@example.test",
		role: "accountant",
		isAdmin: true,
		companyId: "bi-preview-company",
		emailVerified: true,
		createdAt: new Date("2026-11-05"),
		updatedAt: new Date("2026-11-05"),
	},
} as AuthSession
const setup: SetupProgressState = {
	companyId: "bi-preview-company",
	isComplete: true,
	onboardingFinished: true,
	skippedSteps: [],
	setupSteps: { company: true, accounts: true, tax: true, template: true, opening: true },
	registeredBirForms: ["2550Q", "1601-C", "1702-RT"],
}
const allowedRoutes = [
	"/dashboard",
	"/accounting/source-documents",
	...ACCOUNTING_MODULES.map(module => `/accounting/${module.slug}`),
	"/accounting/bi-analytics",
	"/accounting/accounts-payable",
	"/accounting/receipts",
	"/shared/suppliers-directory",
]

/** Development-only interaction harness. All dashboard I/O is local, synthetic, and clearly labelled. */
export function CompanyBiDesignPreview() {
	const { resolvedTheme, setTheme } = useTheme()
	const [viewer, setViewer] = useState(false)
	const [saveMode, setSaveMode] = useState<SaveMode>("success")
	const [dataState, setDataState] = useState<BiPreviewDataState>("ready")
	const [persistedActions, setPersistedActions] = useState(0)
	const [attempts, setAttempts] = useState(0)
	const [filters, setFilters] = useState<CompanyBiFilters>({
		dateFrom: "2026-01-01",
		dateTo: "2026-11-05",
		granularity: "month",
	})
	const [records, setRecords] = useState<CompanyBiRecordsQuery | null>(null)
	const [refreshing, setRefreshing] = useState(false)
	const [exporting, setExporting] = useState(false)
	const viewerRef = useRef(viewer)
	const modeRef = useRef(saveMode)
	viewerRef.current = viewer
	modeRef.current = saveMode
	const [store] = useState(() =>
		createCompanyBiEditorStore({
			load: async () => ({ ...readSaved().response, canEdit: !viewerRef.current }),
			save: async (definition, expectedRevision) => {
				setAttempts(value => value + 1)
				await new Promise(resolve => setTimeout(resolve, 450))
				const mode = modeRef.current
				setSaveMode("success")
				if (mode === "failure")
					throw new Error(
						"Sample save failed. Your changes are retained. Retry saves only to this browser's preview cache."
					)
				const saved = readSaved()
				if (mode === "conflict") {
					const remote = {
						...saved,
						response: {
							...saved.response,
							revision: saved.response.revision + 1,
							updatedAt: new Date().toISOString(),
						},
					}
					localStorage.setItem(STORAGE, JSON.stringify(remote))
					throw Object.assign(new Error("Sample concurrent edit: reload the latest layout."), {
						status: 409,
					})
				}
				if (saved.response.revision !== expectedRevision)
					throw Object.assign(new Error("The sample dashboard changed in another tab."), {
						status: 409,
					})
				const response = {
					definition: CompanyBiDefinitionSchema.parse(definition),
					revision: expectedRevision + 1,
					updatedAt: new Date().toISOString(),
					canEdit: !viewerRef.current,
				}
				const next = { response, persistedActions: saved.persistedActions + 1 }
				localStorage.setItem(STORAGE, JSON.stringify(next))
				setPersistedActions(next.persistedActions)
				return response
			},
		})
	)
	const editor = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
	useEffect(() => {
		store.setActive(true)
		const saved = readSaved()
		setPersistedActions(saved.persistedActions)
		store.receive({ ...saved.response, canEdit: !viewerRef.current })
		const onStorage = (event: StorageEvent) => {
			if (event.key !== STORAGE) return
			const next = readSaved()
			setPersistedActions(next.persistedActions)
			store.receive({ ...next.response, canEdit: !viewerRef.current })
		}
		window.addEventListener("storage", onStorage)
		return () => {
			store.setActive(false)
			window.removeEventListener("storage", onStorage)
		}
	}, [store])
	useEffect(() => {
		store.receive({ ...readSaved().response, canEdit: !viewer })
	}, [store, viewer])
	const validDates = Boolean(
		filters.dateFrom && filters.dateTo && filters.dateFrom <= filters.dateTo
	)
	const safeFilters = validDates
		? filters
		: { ...filters, dateFrom: "2026-01-01", dateTo: "2026-11-05" }
	const snapshot = useMemo(
		() => companyBiPreviewSnapshot(safeFilters, dataState),
		[
			safeFilters.dateFrom,
			safeFilters.dateTo,
			safeFilters.branchId,
			safeFilters.granularity,
			dataState,
		]
	)
	const recordData = records ? companyBiPreviewRecords(records, dataState) : undefined
	function stopDisplayNavigation(event: MouseEvent<HTMLDivElement>) {
		const target = event.target as HTMLElement
		if (
			target.closest("[data-slot='sidebar']") &&
			target.closest("a, [aria-label^='Account menu'], [aria-label='Add source document']")
		) {
			event.preventDefault()
			event.stopPropagation()
			toast.info("Preview navigation is display only. Dashboard controls are interactive.")
		}
	}
	async function exportSample(action: "pdf" | "xlsx" | "print", widgetId?: string) {
		if (!editor.definition) return
		const format = action === "print" ? "pdf" : action
		let printWindow: Window | undefined
		setExporting(true)
		try {
			if (action === "print") printWindow = openCompanyBiPrintWindow()
			await downloadCompanyBiExport(
				{
					snapshot,
					widgetId,
					definition: widgetId
						? {
								widgets: editor.definition.widgets.filter(widget => widget.id === widgetId),
								layouts: { lg: editor.definition.layouts.lg.filter(item => item.i === widgetId) },
							}
						: editor.definition,
					revision: editor.committedRevision,
					generatedAt: snapshot.generatedAt,
					auditEntityId: "SAMPLE-DEVELOPMENT-PREVIEW-NO-SERVER-AUDIT",
					format,
				},
				printWindow
			)
		} catch (error) {
			printWindow?.close()
			toast.error(error instanceof Error ? error.message : "Sample export failed.")
		} finally {
			setExporting(false)
		}
	}
	return (
		<div className={`${shell.workspace} text-foreground font-sans`} data-bi-design-preview="">
			<SetupOnboardingProvider active={false} initialState={setup}>
				<SidebarProvider
					className={shell.workspace}
					style={{ "--sidebar-width": "18.5rem" } as CSSProperties}
					onClickCapture={stopDisplayNavigation}
				>
					<AppSidebar
						session={displaySession}
						allowedRoutes={allowedRoutes}
						workspaceSwitcher={null}
					/>
					<SidebarInset className={shell.inset}>
						<header className={shell.header}>
							<div className={shell.headerInner}>
								<div className={shell.context}>
									<SidebarTrigger className={shell.sidebarTrigger} />
									<Separator orientation="vertical" className="mr-1 hidden h-4 sm:block" />
									<div className={shell.pageContext}>
										<span className={shell.workspaceLabel}>Workspace</span>
										<span className={shell.crumbSlash}>/</span>
										<strong>BI Analytics</strong>
									</div>
								</div>
								<div className={shell.search}>
									<input
										className={styles.search}
										placeholder="Search pages, records, and more…"
										aria-label="Display-only workspace search"
										readOnly
										tabIndex={-1}
									/>
								</div>
								<div className={shell.actions}>
									<Badge variant="outline">Sample company</Badge>
									<Button
										variant="outline"
										size="sm"
										onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
									>
										Toggle theme
									</Button>
								</div>
							</div>
						</header>
						<aside className={styles.previewBanner} aria-label="Development preview controls">
							<div className={styles.previewIntro}>
								<strong>Development preview · sample data</strong>
								<span>
									Local browser sandbox. No company records or server writes. Sidebar navigation is
									display only.
								</span>
							</div>
							<div className={styles.controls}>
								<Button
									size="sm"
									variant={viewer ? "secondary" : "outline"}
									aria-pressed={viewer}
									disabled={editor.pending}
									onClick={() => setViewer(value => !value)}
								>
									{viewer ? "Viewer mode" : "Company admin"}
								</Button>
								<label>
									Next save
									<select
										value={saveMode}
										onChange={event => setSaveMode(event.target.value as SaveMode)}
										disabled={editor.status === "saving"}
									>
										<option value="success">Succeed</option>
										<option value="failure">Fail once</option>
										<option value="conflict">Revision conflict</option>
									</select>
								</label>
								<label>
									Data state
									<select
										value={dataState}
										onChange={event => setDataState(event.target.value as BiPreviewDataState)}
									>
										<option value="ready">Sample activity</option>
										<option value="zero">Genuine zero activity</option>
										<option value="unavailable">Missing account mapping</option>
										<option value="error">Failed request</option>
										<option value="loading">Loading</option>
									</select>
								</label>
								<div className={styles.diagnostics} role="status" data-testid="preview-save-count">
									<strong>{persistedActions}</strong> persisted actions
									<span>
										{attempts} attempts · revision {editor.committedRevision}
									</span>
								</div>
								<Button
									variant="ghost"
									size="sm"
									disabled={editor.pending}
									onClick={() => {
										localStorage.removeItem(STORAGE)
										setPersistedActions(0)
										setAttempts(0)
										void store.reload()
									}}
								>
									Reset preview
								</Button>
							</div>
							<p className={styles.previewHint}>
								Resize the browser or collapse the sidebar: persisted actions should stay unchanged.
								Create, move, resize, or remove a widget, then reload this page to check
								persistence. October includes signed returns and expense credits.
							</p>
						</aside>
						<main className={shell.content}>
							<CompanyBiDashboardView
								definition={editor.definition}
								snapshot={dataState === "loading" || dataState === "error" ? undefined : snapshot}
								filters={filters}
								onFiltersChange={next => {
									setFilters(next)
									setRecords(null)
								}}
								loading={dataState === "loading"}
								refreshing={refreshing}
								error={
									dataState === "error"
										? "Sample request failed. This is a simulated error, not a zero balance."
										: null
								}
								canEdit={!viewer && editor.canEdit}
								saveStatus={editor.status}
								saveError={editor.error}
								onCommit={store.commit}
								onRetrySave={store.retry}
								onDiscard={store.discard}
								onReload={() => void store.reload()}
								onRefresh={() => {
									setRefreshing(true)
									setTimeout(() => {
										setDataState("ready")
										setRefreshing(false)
									}, 500)
								}}
								onRecords={selection =>
									setRecords({ ...filters, ...selection, page: 1, pageSize: 6 })
								}
								onExport={(format, widgetId) => void exportSample(format, widgetId)}
								exporting={exporting}
							/>
						</main>
						<BiRecordsDialog
							input={records}
							data={recordData}
							loading={false}
							error={null}
							onClose={() => setRecords(null)}
							onPage={page => setRecords(value => (value ? { ...value, page } : null))}
							onRetry={() => {}}
						/>
					</SidebarInset>
				</SidebarProvider>
			</SetupOnboardingProvider>
		</div>
	)
}
