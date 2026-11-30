"use client"

import { useEffect, useMemo, useState } from "react"
import { BookOpen, ClipboardList, NoteIcon, SettingsIcon } from "@hugeicons/core-free-icons"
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
import { Textarea } from "@/core/components/ui/textarea"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { canAccessAnyCapability, extractAppRoleOrDefault } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard } from "@/features/gam/components/module-primitives"
import {
	useCreateIntegrationConfigMutation,
	useDeactivateIntegrationConfigMutation,
	useIntegrationApiLogsQuery,
	useIntegrationConfigsQuery,
	useTestIntegrationConnectionMutation,
	useUpdateIntegrationConfigMutation,
	type IntegrationApiLog,
	type IntegrationConfig,
} from "@/features/governance/api/use-integration-capabilities"
import {
	useCreateReferenceTableEntryMutation as useCreateReferenceTableEntryMutationFromSystemConfig,
	useCreateSystemConfigEntryMutation as useCreateSystemConfigEntryMutationFromSystemConfig,
	useDeactivateReferenceTableEntryMutation as useDeactivateReferenceTableEntryMutationFromSystemConfig,
	useDeleteSystemConfigEntryMutation as useDeleteSystemConfigEntryMutationFromSystemConfig,
	useReferenceTableEntriesQuery as useReferenceTableEntriesQueryFromSystemConfig,
	useSystemConfigEntriesQuery as useSystemConfigEntriesQueryFromSystemConfig,
	useUpdateReferenceTableEntryMutation as useUpdateReferenceTableEntryMutationFromSystemConfig,
	useUpdateSystemConfigEntryMutation as useUpdateSystemConfigEntryMutationFromSystemConfig,
	type ReferenceTableEntry,
	type SystemConfigEntry,
} from "@/features/governance/api/use-system-configurability"

const AUTH_METHOD_OPTIONS: IntegrationConfig["authMethod"][] = [
	"none",
	"api_key",
	"basic",
	"bearer",
	"oauth2",
]

type SystemConfigFormState = {
	id: number | null
	configKey: string
	configGroup: string
	label: string
	configValue: string
	description: string
}

type ReferenceEntryFormState = {
	id: number | null
	tableName: string
	entryCode: string
	entryLabel: string
	sortOrder: string
	isActive: boolean
}

type IntegrationFormState = {
	id: number | null
	systemName: string
	endpointUrl: string
	authMethod: IntegrationConfig["authMethod"]
	authConfigText: string
	isActive: boolean
}

function getErrorMessage(error: unknown) {
	return getApiErrorMessage(error, "Unable to save your governance settings.")
}

function formatDateTime(value: string | null) {
	if (!value) return "—"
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

function getSyncBadgeClass(status: string | null) {
	if (status === "Success")
		return "bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300"
	if (status === "Failed") return "bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300"
	return "bg-slate-200 dark:bg-muted text-slate-700 dark:text-slate-300"
}

function formatAuthMethodLabel(value: IntegrationConfig["authMethod"]) {
	return value
		.split("_")
		.map(segment => segment.charAt(0).toUpperCase() + segment.slice(1))
		.join(" ")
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
		<div className="bg-background max-w-full min-w-0 rounded-xl border p-4 shadow-sm">
			<div className="mb-4 space-y-1">
				<h3 className="dark:text-foreground text-base font-semibold text-slate-900">{title}</h3>
				<p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>
			</div>
			{children}
		</div>
	)
}

function buildEmptySystemConfigForm(): SystemConfigFormState {
	return {
		id: null,
		configKey: "",
		configGroup: "",
		label: "",
		configValue: "",
		description: "",
	}
}

function buildEmptyReferenceEntryForm(): ReferenceEntryFormState {
	return {
		id: null,
		tableName: "",
		entryCode: "",
		entryLabel: "",
		sortOrder: "0",
		isActive: true,
	}
}

function buildEmptyIntegrationForm(): IntegrationFormState {
	return {
		id: null,
		systemName: "",
		endpointUrl: "",
		authMethod: "none",
		authConfigText: "{}",
		isActive: true,
	}
}

function parseAuthConfigText(text: string) {
	const trimmed = text.trim()
	if (!trimmed) return {}

	try {
		const parsed = JSON.parse(trimmed)
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			throw new Error("Auth config must be a JSON object.")
		}
		return parsed as Record<string, unknown>
	} catch {
		throw new Error("Auth config must be valid JSON object syntax.")
	}
}

function SystemConfigEntriesTable({
	rows,
	onEdit,
	onDelete,
}: {
	rows: SystemConfigEntry[]
	onEdit: (row: SystemConfigEntry) => void
	onDelete: (row: SystemConfigEntry) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="w-full min-w-[640px] border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Key</th>
						<th className="px-4 py-3">Group</th>
						<th className="px-4 py-3">Label</th>
						<th className="px-4 py-3">Value</th>
						<th className="px-4 py-3">Updated</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center">
								No system configuration entries match the current filters.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b">
								<td className="px-4 py-3 font-mono text-xs">{row.configKey}</td>
								<td className="px-4 py-3">{row.configGroup ?? "—"}</td>
								<td className="px-4 py-3 font-medium">{row.label ?? "—"}</td>
								<td className="max-w-60 truncate px-4 py-3">{row.configValue ?? "—"}</td>
								<td className="text-muted-foreground px-4 py-3">{formatDateTime(row.updatedAt)}</td>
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

function ReferenceEntriesTable({
	rows,
	onEdit,
	onDeactivate,
}: {
	rows: ReferenceTableEntry[]
	onEdit: (row: ReferenceTableEntry) => void
	onDeactivate: (row: ReferenceTableEntry) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="w-full min-w-[640px] border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">Table</th>
						<th className="px-4 py-3">Code</th>
						<th className="px-4 py-3">Label</th>
						<th className="px-4 py-3">Sort Order</th>
						<th className="px-4 py-3">Status</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center">
								No reference entries match the current filters.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b">
								<td className="px-4 py-3 font-medium">{row.tableName}</td>
								<td className="px-4 py-3 font-mono text-xs">{row.entryCode}</td>
								<td className="px-4 py-3">{row.entryLabel}</td>
								<td className="px-4 py-3">{row.sortOrder}</td>
								<td className="px-4 py-3">
									<Badge className={getStatusBadgeClass(row.isActive)}>
										{row.isActive ? "Active" : "Inactive"}
									</Badge>
								</td>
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

function IntegrationConfigsTable({
	rows,
	onEdit,
	onDeactivate,
	onTest,
}: {
	rows: IntegrationConfig[]
	onEdit: (row: IntegrationConfig) => void
	onDeactivate: (row: IntegrationConfig) => void
	onTest: (row: IntegrationConfig) => void
}) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="w-full min-w-[640px] border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">System</th>
						<th className="px-4 py-3">Endpoint</th>
						<th className="px-4 py-3">Auth</th>
						<th className="px-4 py-3">Last Sync</th>
						<th className="px-4 py-3">Status</th>
						<th className="px-4 py-3 text-center">Actions</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center">
								No integration connectors match the current filters.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b">
								<td className="px-4 py-3 font-medium">{row.systemName}</td>
								<td className="max-w-70 truncate px-4 py-3">{row.endpointUrl}</td>
								<td className="px-4 py-3">{formatAuthMethodLabel(row.authMethod)}</td>
								<td className="px-4 py-3">
									<div className="space-y-1">
										<Badge className={getSyncBadgeClass(row.lastSyncStatus)}>
											{row.lastSyncStatus ?? "Not yet tested"}
										</Badge>
										<div className="text-muted-foreground text-xs">
											{formatDateTime(row.lastSyncAt)}
										</div>
									</div>
								</td>
								<td className="px-4 py-3">
									<Badge className={getStatusBadgeClass(row.isActive)}>
										{row.isActive ? "Active" : "Inactive"}
									</Badge>
								</td>
								<td className="px-4 py-3 text-center">
									<DataTableRowActions
										row={row}
										onEdit={onEdit}
										customActions={[
											{ label: "Test Connection", onClick: onTest },
											...(row.isActive ? [{ label: "Deactivate", onClick: onDeactivate }] : []),
										]}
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

function IntegrationLogsTable({ rows }: { rows: IntegrationApiLog[] }) {
	return (
		<RecordTableViewport className="rounded-lg border">
			<table className="w-full min-w-[640px] border-collapse text-sm">
				<thead>
					<tr className="bg-muted/40 border-b text-left">
						<th className="px-4 py-3">System</th>
						<th className="px-4 py-3">Direction</th>
						<th className="px-4 py-3">Status Code</th>
						<th className="px-4 py-3">Latency</th>
						<th className="px-4 py-3">Called At</th>
						<th className="px-4 py-3">Summary</th>
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={6} className="text-muted-foreground px-4 py-8 text-center">
								No integration log entries match the current filters.
							</td>
						</tr>
					) : (
						rows.map(row => (
							<tr key={row.id} className="hover:bg-muted/30 border-b">
								<td className="px-4 py-3 font-medium">{row.systemName}</td>
								<td className="px-4 py-3 capitalize">{row.direction}</td>
								<td className="px-4 py-3">{row.statusCode ?? "—"}</td>
								<td className="px-4 py-3">{row.durationMs ? `${row.durationMs} ms` : "—"}</td>
								<td className="text-muted-foreground px-4 py-3">{formatDateTime(row.calledAt)}</td>
								<td className="max-w-80 truncate px-4 py-3">{row.payloadSummary ?? "—"}</td>
							</tr>
						))
					)}
				</tbody>
			</table>
		</RecordTableViewport>
	)
}

export default function SettingsPage() {
	const { data: session, isPending: isSessionLoading } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const canManageSystemConfig = canAccessAnyCapability(currentRole, [
		"module.accounting.system-configurability" as AppCapability,
	])
	const canManageIntegrations = canAccessAnyCapability(currentRole, [
		"module.accounting.integration-capabilities" as AppCapability,
	])

	const [activeTab, setActiveTab] = useState<"system-configuration" | "integration-capabilities">(
		"system-configuration"
	)
	const [configSearch, setConfigSearch] = useState("")
	const [configGroupFilter, setConfigGroupFilter] = useState("all")
	const [referenceSearch, setReferenceSearch] = useState("")
	const [referenceTableFilter, setReferenceTableFilter] = useState("all")
	const [integrationSearch, setIntegrationSearch] = useState("")
	const [logSearch, setLogSearch] = useState("")
	const [logIntegrationFilter, setLogIntegrationFilter] = useState("all")

	const [systemConfigForm, setSystemConfigForm] = useState<SystemConfigFormState>(
		buildEmptySystemConfigForm()
	)
	const [referenceEntryForm, setReferenceEntryForm] = useState<ReferenceEntryFormState>(
		buildEmptyReferenceEntryForm()
	)
	const [integrationForm, setIntegrationForm] = useState<IntegrationFormState>(
		buildEmptyIntegrationForm()
	)

	useEffect(() => {
		if (!canManageSystemConfig && canManageIntegrations) {
			setActiveTab("integration-capabilities")
		}
	}, [canManageIntegrations, canManageSystemConfig])

	const configQueryEnabled = !isSessionLoading && canManageSystemConfig
	const integrationQueryEnabled = !isSessionLoading && canManageIntegrations

	const systemConfigEntriesQuery = useSystemConfigEntriesQueryFromSystemConfig(
		undefined,
		configQueryEnabled
	)
	const referenceEntriesQuery = useReferenceTableEntriesQueryFromSystemConfig(
		undefined,
		configQueryEnabled
	)
	const integrationConfigsQuery = useIntegrationConfigsQuery(undefined, integrationQueryEnabled)
	const integrationLogsQuery = useIntegrationApiLogsQuery(undefined, integrationQueryEnabled)

	const createSystemConfigMutation = useCreateSystemConfigEntryMutationFromSystemConfig()
	const updateSystemConfigMutation = useUpdateSystemConfigEntryMutationFromSystemConfig()
	const deleteSystemConfigMutation = useDeleteSystemConfigEntryMutationFromSystemConfig()

	const createReferenceEntryMutation = useCreateReferenceTableEntryMutationFromSystemConfig()
	const updateReferenceEntryMutation = useUpdateReferenceTableEntryMutationFromSystemConfig()
	const deactivateReferenceEntryMutation =
		useDeactivateReferenceTableEntryMutationFromSystemConfig()

	const createIntegrationConfigMutation = useCreateIntegrationConfigMutation()
	const updateIntegrationConfigMutation = useUpdateIntegrationConfigMutation()
	const deactivateIntegrationConfigMutation = useDeactivateIntegrationConfigMutation()
	const testIntegrationConnectionMutation = useTestIntegrationConnectionMutation()

	const systemConfigEntries = systemConfigEntriesQuery.data ?? []
	const referenceEntries = referenceEntriesQuery.data ?? []
	const integrationConfigs = integrationConfigsQuery.data ?? []
	const integrationLogs = integrationLogsQuery.data ?? []

	const availableConfigGroups = useMemo(() => {
		return Array.from(
			new Set(
				systemConfigEntries
					.map(row => row.configGroup)
					.filter((value): value is string => Boolean(value?.trim()))
			)
		).sort((left, right) => left.localeCompare(right))
	}, [systemConfigEntries])

	const availableReferenceTables = useMemo(() => {
		return Array.from(new Set(referenceEntries.map(row => row.tableName))).sort((left, right) =>
			left.localeCompare(right)
		)
	}, [referenceEntries])

	const filteredSystemConfigEntries = useMemo(() => {
		return systemConfigEntries.filter(row => {
			const matchesGroup = configGroupFilter === "all" || row.configGroup === configGroupFilter
			const matchesSearch =
				configSearch.trim().length === 0 ||
				[row.configKey, row.configGroup ?? "", row.label ?? "", row.configValue ?? ""]
					.join(" ")
					.toLowerCase()
					.includes(configSearch.trim().toLowerCase())
			return matchesGroup && matchesSearch
		})
	}, [configGroupFilter, configSearch, systemConfigEntries])

	const filteredReferenceEntries = useMemo(() => {
		return referenceEntries.filter(row => {
			const matchesTable = referenceTableFilter === "all" || row.tableName === referenceTableFilter
			const matchesSearch =
				referenceSearch.trim().length === 0 ||
				[row.tableName, row.entryCode, row.entryLabel]
					.join(" ")
					.toLowerCase()
					.includes(referenceSearch.trim().toLowerCase())
			return matchesTable && matchesSearch
		})
	}, [referenceEntries, referenceSearch, referenceTableFilter])

	const filteredIntegrationConfigs = useMemo(() => {
		const needle = integrationSearch.trim().toLowerCase()
		if (!needle) return integrationConfigs
		return integrationConfigs.filter(row =>
			[row.systemName, row.endpointUrl, row.authMethod].join(" ").toLowerCase().includes(needle)
		)
	}, [integrationConfigs, integrationSearch])

	const filteredIntegrationLogs = useMemo(() => {
		return integrationLogs.filter(row => {
			const matchesIntegration =
				logIntegrationFilter === "all" || String(row.integrationId) === logIntegrationFilter
			const matchesSearch =
				logSearch.trim().length === 0 ||
				[row.systemName, row.payloadSummary ?? "", row.direction]
					.join(" ")
					.toLowerCase()
					.includes(logSearch.trim().toLowerCase())
			return matchesIntegration && matchesSearch
		})
	}, [integrationLogs, logIntegrationFilter, logSearch])

	const isInitialLoading =
		(configQueryEnabled &&
			(systemConfigEntriesQuery.isLoading || referenceEntriesQuery.isLoading)) ||
		(integrationQueryEnabled &&
			(integrationConfigsQuery.isLoading || integrationLogsQuery.isLoading))
	const pageError =
		systemConfigEntriesQuery.error ??
		referenceEntriesQuery.error ??
		integrationConfigsQuery.error ??
		integrationLogsQuery.error

	function resetSystemConfigForm() {
		setSystemConfigForm(buildEmptySystemConfigForm())
	}

	function resetReferenceEntryForm() {
		setReferenceEntryForm(buildEmptyReferenceEntryForm())
	}

	function resetIntegrationForm() {
		setIntegrationForm(buildEmptyIntegrationForm())
	}

	async function handleSystemConfigSubmit() {
		if (!systemConfigForm.configKey.trim()) {
			toast.error("Config key is required.")
			return
		}

		try {
			if (systemConfigForm.id) {
				await updateSystemConfigMutation.mutateAsync({
					id: systemConfigForm.id,
					configKey: systemConfigForm.configKey.trim(),
					configGroup: systemConfigForm.configGroup.trim() || null,
					label: systemConfigForm.label.trim() || null,
					configValue: systemConfigForm.configValue.trim() || null,
					description: systemConfigForm.description.trim() || null,
				})
				toast.success(`Updated config entry ${systemConfigForm.configKey.trim()}.`)
			} else {
				await createSystemConfigMutation.mutateAsync({
					configKey: systemConfigForm.configKey.trim(),
					configGroup: systemConfigForm.configGroup.trim() || undefined,
					label: systemConfigForm.label.trim() || undefined,
					configValue: systemConfigForm.configValue.trim() || undefined,
					description: systemConfigForm.description.trim() || undefined,
				})
				toast.success(`Created config entry ${systemConfigForm.configKey.trim()}.`)
			}
			resetSystemConfigForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeleteSystemConfig(row: SystemConfigEntry) {
		if (!window.confirm(`Delete configuration entry ${row.configKey}?`)) return
		try {
			await deleteSystemConfigMutation.mutateAsync({ id: row.id })
			toast.success(`Deleted config entry ${row.configKey}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleReferenceEntrySubmit() {
		if (
			!referenceEntryForm.tableName.trim() ||
			!referenceEntryForm.entryCode.trim() ||
			!referenceEntryForm.entryLabel.trim()
		) {
			toast.error("Table name, entry code, and label are required.")
			return
		}

		try {
			const payload = {
				tableName: referenceEntryForm.tableName.trim(),
				entryCode: referenceEntryForm.entryCode.trim(),
				entryLabel: referenceEntryForm.entryLabel.trim(),
				sortOrder: Number(referenceEntryForm.sortOrder || 0),
				isActive: referenceEntryForm.isActive,
			}
			if (referenceEntryForm.id) {
				await updateReferenceEntryMutation.mutateAsync({ id: referenceEntryForm.id, ...payload })
				toast.success(`Updated reference entry ${payload.entryCode}.`)
			} else {
				await createReferenceEntryMutation.mutateAsync(payload)
				toast.success(`Created reference entry ${payload.entryCode}.`)
			}
			resetReferenceEntryForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeactivateReferenceEntry(row: ReferenceTableEntry) {
		if (!window.confirm(`Deactivate reference entry ${row.entryCode}?`)) return
		try {
			await deactivateReferenceEntryMutation.mutateAsync({ id: row.id })
			toast.success(`Deactivated reference entry ${row.entryCode}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleIntegrationSubmit() {
		if (!integrationForm.systemName.trim() || !integrationForm.endpointUrl.trim()) {
			toast.error("System name and endpoint URL are required.")
			return
		}

		let authConfig: Record<string, unknown>
		try {
			authConfig = parseAuthConfigText(integrationForm.authConfigText)
		} catch (error) {
			toast.error(getErrorMessage(error))
			return
		}

		try {
			const payload = {
				systemName: integrationForm.systemName.trim(),
				endpointUrl: integrationForm.endpointUrl.trim(),
				authMethod: integrationForm.authMethod,
				authConfig,
				isActive: integrationForm.isActive,
			}
			if (integrationForm.id) {
				await updateIntegrationConfigMutation.mutateAsync({ id: integrationForm.id, ...payload })
				toast.success(`Updated integration ${payload.systemName}.`)
			} else {
				await createIntegrationConfigMutation.mutateAsync(payload)
				toast.success(`Created integration ${payload.systemName}.`)
			}
			resetIntegrationForm()
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleDeactivateIntegration(row: IntegrationConfig) {
		if (!window.confirm(`Deactivate integration ${row.systemName}?`)) return
		try {
			await deactivateIntegrationConfigMutation.mutateAsync({ id: row.id })
			toast.success(`Deactivated integration ${row.systemName}.`)
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	async function handleTestIntegration(row: IntegrationConfig) {
		try {
			const result = await testIntegrationConnectionMutation.mutateAsync({ id: row.id })
			if (result.status === "success") {
				toast.success(result.message)
			} else {
				toast.error(result.message)
			}
		} catch (error) {
			toast.error(getErrorMessage(error))
		}
	}

	if (isSessionLoading || isInitialLoading) {
		return (
			<PsmsModulePage
				title="Settings"
				description="Manage system-level accounting configuration, reference tables, and integration connectors."
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	if (!canManageSystemConfig && !canManageIntegrations) {
		return (
			<PsmsModulePage
				title="Settings"
				description="Manage system-level accounting configuration, reference tables, and integration connectors."
			>
				<div className="text-muted-foreground bg-background space-y-3 rounded-lg border p-8 text-sm">
					<p>
						You need either the `module.accounting.system-configurability` or
						`module.accounting.integration-capabilities` capability to access governance settings.
					</p>
					<p>
						<a className="text-primary underline" href="/settings/branches">
							Branch invoice series
						</a>
					</p>
				</div>
			</PsmsModulePage>
		)
	}

	if (pageError) {
		return (
			<PsmsModulePage
				title="Settings"
				description="Manage system-level accounting configuration, reference tables, and integration connectors."
			>
				<div className="min-w-0 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm wrap-anywhere text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
					{getErrorMessage(pageError)}
				</div>
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Settings"
			description="Manage system-level accounting configuration, reference tables, and integration connectors."
		>
			<div className="max-w-full min-w-0 space-y-4">
				<p className="text-sm">
					<a className="text-primary underline" href="/settings/branches">
						Branch invoice series
					</a>
				</p>
				<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
					{canManageSystemConfig ? (
						<>
							<ModuleMetricCard
								label="Config Entries"
								value={systemConfigEntries.length}
								icon={<HugeiconsIcon icon={SettingsIcon} className="size-5" />}
								onClick={() => setActiveTab("system-configuration")}
								active={activeTab === "system-configuration"}
							/>
							<ModuleMetricCard
								label="Active References"
								value={referenceEntries.filter(row => row.isActive).length}
								icon={<HugeiconsIcon icon={BookOpen} className="size-5" />}
								onClick={() => setActiveTab("system-configuration")}
								active={activeTab === "system-configuration"}
							/>
						</>
					) : null}
					{canManageIntegrations ? (
						<>
							<ModuleMetricCard
								label="Active Connectors"
								value={integrationConfigs.filter(row => row.isActive).length}
								icon={<HugeiconsIcon icon={ClipboardList} className="size-5" />}
								onClick={() => setActiveTab("integration-capabilities")}
								active={activeTab === "integration-capabilities"}
							/>
							<ModuleMetricCard
								label="API Log Events"
								value={integrationLogs.length}
								icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
								onClick={() => setActiveTab("integration-capabilities")}
								active={activeTab === "integration-capabilities"}
							/>
						</>
					) : null}
				</div>

				<Tabs
					className="max-w-full min-w-0"
					value={activeTab}
					onValueChange={value => setActiveTab(value as typeof activeTab)}
				>
					<TabsList
						className={`grid h-auto min-h-9 w-full min-w-0 gap-2 ${
							canManageSystemConfig && canManageIntegrations ? "grid-cols-2" : "grid-cols-1"
						}`}
					>
						{canManageSystemConfig ? (
							<TabsTrigger
								value="system-configuration"
								className="h-auto min-w-0 px-2 py-2 text-center whitespace-normal"
							>
								System Configuration
							</TabsTrigger>
						) : null}
						{canManageIntegrations ? (
							<TabsTrigger
								value="integration-capabilities"
								className="h-auto min-w-0 px-2 py-2 text-center whitespace-normal"
							>
								Integration Capabilities
							</TabsTrigger>
						) : null}
					</TabsList>

					{canManageSystemConfig ? (
						<TabsContent value="system-configuration" className="mt-4 min-w-0 space-y-4">
							<div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
								<SectionCard
									title={systemConfigForm.id ? "Edit Config Entry" : "Create Config Entry"}
									description="Use config entries for cross-cutting system behaviors and environment-aware labels."
								>
									<div className="grid min-w-0 gap-3">
										<Input
											value={systemConfigForm.configKey}
											onChange={event =>
												setSystemConfigForm(prev => ({ ...prev, configKey: event.target.value }))
											}
											placeholder="Config key"
										/>
										<Input
											value={systemConfigForm.configGroup}
											onChange={event =>
												setSystemConfigForm(prev => ({ ...prev, configGroup: event.target.value }))
											}
											placeholder="Config group"
										/>
										<Input
											value={systemConfigForm.label}
											onChange={event =>
												setSystemConfigForm(prev => ({ ...prev, label: event.target.value }))
											}
											placeholder="Label"
										/>
										<Input
											value={systemConfigForm.configValue}
											onChange={event =>
												setSystemConfigForm(prev => ({ ...prev, configValue: event.target.value }))
											}
											placeholder="Config value"
										/>
										<Textarea
											value={systemConfigForm.description}
											onChange={event =>
												setSystemConfigForm(prev => ({ ...prev, description: event.target.value }))
											}
											placeholder="Description"
											rows={4}
										/>
										<div className="flex flex-wrap gap-2">
											<Button type="button" onClick={() => void handleSystemConfigSubmit()}>
												{systemConfigForm.id ? "Update Config Entry" : "Create Config Entry"}
											</Button>
											<Button type="button" variant="outline" onClick={resetSystemConfigForm}>
												Reset
											</Button>
										</div>
									</div>
								</SectionCard>

								<SectionCard
									title="System Config Entries"
									description="Search by key, group, label, or value to keep operational settings tidy and discoverable."
								>
									<div className="mb-4 grid gap-3 md:grid-cols-2">
										<Input
											value={configSearch}
											onChange={event => setConfigSearch(event.target.value)}
											placeholder="Search config entries"
										/>
										<select
											value={configGroupFilter}
											onChange={event => setConfigGroupFilter(event.target.value)}
											className="bg-background h-9 w-full min-w-0 rounded-lg border px-3 text-sm"
										>
											<option value="all">All groups</option>
											{availableConfigGroups.map(group => (
												<option key={group} value={group}>
													{group}
												</option>
											))}
										</select>
									</div>
									<SystemConfigEntriesTable
										rows={filteredSystemConfigEntries}
										onEdit={row =>
											setSystemConfigForm({
												id: row.id,
												configKey: row.configKey,
												configGroup: row.configGroup ?? "",
												label: row.label ?? "",
												configValue: row.configValue ?? "",
												description: row.description ?? "",
											})
										}
										onDelete={handleDeleteSystemConfig}
									/>
								</SectionCard>
							</div>

							<div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
								<SectionCard
									title={referenceEntryForm.id ? "Edit Reference Entry" : "Create Reference Entry"}
									description="Reference tables keep repeatable dropdown values and code lists out of hard-coded UI."
								>
									<div className="grid min-w-0 gap-3">
										<Input
											value={referenceEntryForm.tableName}
											onChange={event =>
												setReferenceEntryForm(prev => ({ ...prev, tableName: event.target.value }))
											}
											placeholder="Table name"
										/>
										<Input
											value={referenceEntryForm.entryCode}
											onChange={event =>
												setReferenceEntryForm(prev => ({ ...prev, entryCode: event.target.value }))
											}
											placeholder="Entry code"
										/>
										<Input
											value={referenceEntryForm.entryLabel}
											onChange={event =>
												setReferenceEntryForm(prev => ({ ...prev, entryLabel: event.target.value }))
											}
											placeholder="Entry label"
										/>
										<Input
											type="number"
											value={referenceEntryForm.sortOrder}
											onChange={event =>
												setReferenceEntryForm(prev => ({ ...prev, sortOrder: event.target.value }))
											}
											placeholder="Sort order"
										/>
										<label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
											<input
												type="checkbox"
												checked={referenceEntryForm.isActive}
												onChange={event =>
													setReferenceEntryForm(prev => ({
														...prev,
														isActive: event.target.checked,
													}))
												}
											/>
											Active reference entry
										</label>
										<div className="flex flex-wrap gap-2">
											<Button type="button" onClick={() => void handleReferenceEntrySubmit()}>
												{referenceEntryForm.id
													? "Update Reference Entry"
													: "Create Reference Entry"}
											</Button>
											<Button type="button" variant="outline" onClick={resetReferenceEntryForm}>
												Reset
											</Button>
										</div>
									</div>
								</SectionCard>

								<SectionCard
									title="Reference Table Entries"
									description="Filter common lookup values and deactivate obsolete codes without breaking history."
								>
									<div className="mb-4 grid gap-3 md:grid-cols-2">
										<Input
											value={referenceSearch}
											onChange={event => setReferenceSearch(event.target.value)}
											placeholder="Search reference entries"
										/>
										<select
											value={referenceTableFilter}
											onChange={event => setReferenceTableFilter(event.target.value)}
											className="bg-background h-9 w-full min-w-0 rounded-lg border px-3 text-sm"
										>
											<option value="all">All tables</option>
											{availableReferenceTables.map(tableName => (
												<option key={tableName} value={tableName}>
													{tableName}
												</option>
											))}
										</select>
									</div>
									<ReferenceEntriesTable
										rows={filteredReferenceEntries}
										onEdit={row =>
											setReferenceEntryForm({
												id: row.id,
												tableName: row.tableName,
												entryCode: row.entryCode,
												entryLabel: row.entryLabel,
												sortOrder: String(row.sortOrder),
												isActive: row.isActive,
											})
										}
										onDeactivate={handleDeactivateReferenceEntry}
									/>
								</SectionCard>
							</div>
						</TabsContent>
					) : null}

					{canManageIntegrations ? (
						<TabsContent value="integration-capabilities" className="mt-4 min-w-0 space-y-4">
							<div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
								<SectionCard
									title={integrationForm.id ? "Edit Integration" : "Create Integration"}
									description="Store connector metadata, auth settings, and endpoint references for cross-system syncs."
								>
									<div className="grid min-w-0 gap-3">
										<Input
											value={integrationForm.systemName}
											onChange={event =>
												setIntegrationForm(prev => ({ ...prev, systemName: event.target.value }))
											}
											placeholder="System name"
										/>
										<Input
											value={integrationForm.endpointUrl}
											onChange={event =>
												setIntegrationForm(prev => ({ ...prev, endpointUrl: event.target.value }))
											}
											placeholder="https://example.gov/api"
										/>
										<select
											value={integrationForm.authMethod}
											onChange={event =>
												setIntegrationForm(prev => ({
													...prev,
													authMethod: event.target.value as IntegrationConfig["authMethod"],
												}))
											}
											className="bg-background h-9 w-full min-w-0 rounded-lg border px-3 text-sm"
										>
											{AUTH_METHOD_OPTIONS.map(option => (
												<option key={option} value={option}>
													{formatAuthMethodLabel(option)}
												</option>
											))}
										</select>
										<Textarea
											value={integrationForm.authConfigText}
											onChange={event =>
												setIntegrationForm(prev => ({
													...prev,
													authConfigText: event.target.value,
												}))
											}
											placeholder='{"apiKey":"..."}'
											rows={6}
										/>
										<label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
											<input
												type="checkbox"
												checked={integrationForm.isActive}
												onChange={event =>
													setIntegrationForm(prev => ({
														...prev,
														isActive: event.target.checked,
													}))
												}
											/>
											Active connector
										</label>
										<div className="flex flex-wrap gap-2">
											<Button type="button" onClick={() => void handleIntegrationSubmit()}>
												{integrationForm.id ? "Update Integration" : "Create Integration"}
											</Button>
											<Button type="button" variant="outline" onClick={resetIntegrationForm}>
												Reset
											</Button>
										</div>
									</div>
								</SectionCard>

								<SectionCard
									title="Integration Connectors"
									description="Maintain active connectors and run quick configuration validation without leaving the settings workbench."
								>
									<div className="mb-4">
										<Input
											value={integrationSearch}
											onChange={event => setIntegrationSearch(event.target.value)}
											placeholder="Search integrations"
										/>
									</div>
									<IntegrationConfigsTable
										rows={filteredIntegrationConfigs}
										onEdit={row =>
											setIntegrationForm({
												id: row.id,
												systemName: row.systemName,
												endpointUrl: row.endpointUrl,
												authMethod: row.authMethod,
												authConfigText: JSON.stringify(row.authConfig ?? {}, null, 2),
												isActive: row.isActive,
											})
										}
										onDeactivate={handleDeactivateIntegration}
										onTest={handleTestIntegration}
									/>
								</SectionCard>
							</div>

							<SectionCard
								title="Integration API Logs"
								description="Review recent sync attempts, response codes, and message summaries to spot connector issues early."
							>
								<div className="mb-4 grid gap-3 md:grid-cols-2">
									<Input
										value={logSearch}
										onChange={event => setLogSearch(event.target.value)}
										placeholder="Search logs"
									/>
									<select
										value={logIntegrationFilter}
										onChange={event => setLogIntegrationFilter(event.target.value)}
										className="bg-background h-9 w-full min-w-0 rounded-lg border px-3 text-sm"
									>
										<option value="all">All integrations</option>
										{integrationConfigs.map(row => (
											<option key={row.id} value={String(row.id)}>
												{row.systemName}
											</option>
										))}
									</select>
								</div>
								<IntegrationLogsTable rows={filteredIntegrationLogs} />
							</SectionCard>
						</TabsContent>
					) : null}
				</Tabs>
			</div>
		</PsmsModulePage>
	)
}
