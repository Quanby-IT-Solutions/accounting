"use client"

import { useCallback, useState } from "react"

import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	SetupModulePage,
	type SetupRecord,
} from "@/app/(site)/(workspace)/accounting/components/setup-module-page"

type RegistryResponse = { records?: Array<Record<string, unknown>>; message?: string }

// Invoice series are read-only on this form and have their own registry. Sending
// an old snapshot alongside a terminal edit could replace newer series settings.
const TERMINAL_FIELDS = [
	"id",
	"referenceNo",
	"status",
	"terminalCode",
	"branch",
	"machineIdentificationNo",
	"serialNo",
	"model",
	"softwareVersion",
	"permitToUseNo",
	"accreditationNo",
	"trainingMode",
	"onlineStatus",
	"notes",
] as const

async function saveTerminal(record: SetupRecord, mode: "create" | "edit") {
	try {
		const response = await fetch("/api/v1/pos-terminals", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				...Object.fromEntries(TERMINAL_FIELDS.map(key => [key, record[key]])),
				mode,
			}),
		})
		const payload = (await response.json()) as RegistryResponse
		return response.ok ? null : getApiErrorMessage(payload, "Unable to save this terminal.")
	} catch (error) {
		return error instanceof Error ? error.message : "Unable to save this terminal."
	}
}

export function PosTerminalsManager() {
	const [branches, setBranches] = useState<string[]>([])
	const loadTerminals = useCallback(async (): Promise<SetupRecord[]> => {
		const [terminalsResponse, branchesResponse] = await Promise.all([
			fetch("/api/v1/pos-terminals", { cache: "no-store" }),
			fetch("/api/v1/branches", { cache: "no-store" }),
		])
		const [terminals, branchPayload] = await Promise.all([
			terminalsResponse.json() as Promise<RegistryResponse>,
			branchesResponse.json() as Promise<RegistryResponse>,
		])
		if (!terminalsResponse.ok || !branchesResponse.ok)
			throw new Error(
				getApiErrorMessage(
					!terminalsResponse.ok ? terminals : branchPayload,
					"Unable to load your company terminal registry."
				)
			)
		setBranches(
			(branchPayload.records ?? [])
				.filter(branch => branch.status === "Active")
				.map(branch => String(branch.name ?? ""))
		)
		return (terminals.records ?? []).map(
			record =>
				Object.fromEntries(
					Object.entries(record).map(([key, value]) => [
						key,
						value === null || value === undefined ? "" : String(value),
					])
				) as SetupRecord
		)
	}, [])

	return (
		<SetupModulePage
			title="POS Terminals"
			shortTitle="POS Terminal"
			description="Maintain your company terminal registry, registration details, training mode, and assigned invoice series."
			category="Optional"
			accessCapability="setup.pos_terminals"
			prefix="POS"
			records={[]}
			initialLoad={loadTerminals}
			columns={[
				{ key: "terminalCode", label: "Terminal", subKey: "branch" },
				{ key: "machineIdentificationNo", label: "Machine / MIN", subKey: "serialNo" },
				{ key: "invoiceSeries", label: "Assigned Invoice Series" },
				{ key: "trainingMode", label: "Training Mode", subKey: "onlineStatus" },
				{ key: "softwareVersion", label: "Software Version" },
			]}
			fields={[
				{ key: "terminalCode", label: "Terminal Code", required: true },
				{ key: "branch", label: "Branch", type: "select", required: true, options: branches },
				{
					key: "machineIdentificationNo",
					label: "Machine Identification Number (MIN)",
					required: true,
				},
				{ key: "serialNo", label: "Serial Number", required: true },
				{ key: "model", label: "Model" },
				{ key: "softwareVersion", label: "Software Version" },
				{ key: "permitToUseNo", label: "Permit to Use Number" },
				{ key: "accreditationNo", label: "Accreditation Number" },
				{
					key: "trainingMode",
					type: "select",
					label: "Training Mode",
					options: ["Enabled", "Disabled"],
					required: true,
				},
				{
					key: "onlineStatus",
					type: "select",
					label: "Connection Status",
					options: ["Online", "Offline"],
					required: true,
				},
				{ key: "invoiceSeries", label: "Assigned Invoice Series", readOnly: true },
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			fieldOptions={{ branch: branches }}
			defaultDraft={{ status: "Draft", trainingMode: "Enabled", onlineStatus: "Offline" }}
			formDescription="Enter the terminal's actual registration details. New terminals start in training mode. Invoice series are shown from saved document-series assignments."
			onSave={saveTerminal}
			onArchive={record => saveTerminal({ ...record, status: "Archived" }, "edit")}
			onRestore={record => saveTerminal({ ...record, status: "Draft" }, "edit")}
			validateDraft={(draft, records) => {
				const existing = records.find(record => record.id === draft.id)
				if (!branches.includes(draft.branch ?? "") && draft.branch !== existing?.branch)
					return "Select an active branch from your company registry."
				if (
					records.some(
						record =>
							record.id !== draft.id &&
							["terminalCode", "machineIdentificationNo", "serialNo"].some(
								key => record[key] === draft[key]?.trim()
							)
					)
				)
					return "Terminal code, MIN, and serial number must each be unique."
				if (
					draft.status === "Active" &&
					draft.trainingMode === "Disabled" &&
					["permitToUseNo", "accreditationNo", "softwareVersion"].some(key => !draft[key]?.trim())
				)
					return "Production terminals require actual permit, accreditation, and software version details. Keep training mode enabled until registration is complete."
				return null
			}}
			metrics={records => [
				{
					label: "Saved Terminals",
					value: String(records.length),
					detail: "Saved in your company registry",
				},
				{
					label: "Active",
					value: String(records.filter(record => record.status === "Active").length),
					detail: "Active terminal records",
				},
				{
					label: "Training Mode",
					value: String(records.filter(record => record.trainingMode === "Enabled").length),
					detail: "Terminals configured for training",
				},
				{
					label: "Online",
					value: String(records.filter(record => record.onlineStatus === "Online").length),
					detail: "Recorded connection state",
				},
			]}
			requirements={[]}
			previewSections={[
				{
					title: "Terminal Registry",
					fields: ["terminalCode", "branch", "machineIdentificationNo", "serialNo", "model"],
				},
				{
					title: "Registration and Operation",
					fields: [
						"permitToUseNo",
						"accreditationNo",
						"softwareVersion",
						"invoiceSeries",
						"trainingMode",
						"onlineStatus",
						"notes",
					],
				},
			]}
			validationNotes={[]}
			auditEvents={[]}
			seedNotes={[]}
		/>
	)
}
