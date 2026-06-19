"use client"

import { useEffect, useState } from "react"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

async function loadTerminals(): Promise<SetupRecord[]> {
	const res = await fetch("/api/v1/pos-terminals")
	if (!res.ok) return []
	const data = (await res.json()) as { records?: SetupRecord[] }
	return (data.records ?? []).map(makeRecord)
}

async function saveTerminal(draft: SetupRecord, mode: "create" | "edit"): Promise<string | null> {
	const res = await fetch("/api/v1/pos-terminals", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ ...draft, mode }),
	})
	const data = (await res.json()) as { message?: string }
	if (!res.ok) return data.message ?? "Failed to save terminal."
	return null
}

async function archiveTerminal(record: SetupRecord): Promise<string | null> {
	return saveTerminal({ ...record, status: "Archived" }, "edit")
}

function makeRecord(base: SetupRecord): SetupRecord {
	// API returns real booleans but SetupRecord types all values as string.
	// String() coercion handles both "true" (string) and true (runtime boolean).
	const exhausted =
		String(base.invoiceSeriesExhausted) === "true" ||
		(Number(base.sequenceNext) > 0 && Number(base.sequenceNext) > Number(base.sequenceEnd))
	const nearlyExhausted =
		String(base.invoiceSeriesNearlyExhausted) === "true" ||
		(!exhausted &&
			Number(base.sequenceNext) > 0 &&
			Number(base.sequenceEnd) > 0 &&
			Number(base.sequenceNext) >= Number(base.sequenceEnd) * 0.9)

	const rawSeries =
		(base.invoiceSeries as string | undefined) ??
		seriesDisplay(
			base.sequencePrefix ?? "",
			base.sequenceStart ?? "",
			base.sequenceEnd ?? "",
			base.sequenceNext ?? ""
		)

	const invoiceSeries = exhausted
		? `${rawSeries} [EXHAUSTED]`
		: nearlyExhausted
			? `${rawSeries} [LOW]`
			: rawSeries

	return {
		...base,
		invoiceSeries,
		// SetupRecord uses [key: string]: string — booleans must be stringified.
		invoiceSeriesExhausted: String(exhausted),
		invoiceSeriesNearlyExhausted: String(nearlyExhausted),
	}
}

const records: SetupRecord[] = [
	makeRecord({
		id: "terminal-ho-01",
		referenceNo: "POS-2026-0001",
		status: "Active",
		terminalCode: "HO-POS-01",
		machineIdentificationNo: "MIN-HO-0001",
		serialNo: "SN-HO-0001",
		model: "Quanby Cloud POS",
		branch: "Head Office",
		branchStatus: "Active",
		permitToUseNo: "PTU-NCR-2026-00124",
		accreditationNo: "ACC-NCR-2026-00124",
		softwareVersion: "1.0.0",
		seriesAtpNo: "ATP-NCR-2026-00124",
		seriesPtuNo: "PTU-NCR-2026-00124",
		sequencePrefix: "OR-HO",
		sequenceStart: "1",
		sequenceEnd: "999999",
		sequenceNext: "6",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Primary production POS terminal.",
	}),
	makeRecord({
		id: "terminal-ho-02",
		referenceNo: "POS-2026-0002",
		status: "Active",
		terminalCode: "HO-POS-02",
		machineIdentificationNo: "MIN-HO-0002",
		serialNo: "SN-HO-0002",
		model: "Quanby Cloud POS",
		branch: "Head Office",
		branchStatus: "Active",
		permitToUseNo: "PTU-NCR-2026-00124",
		accreditationNo: "ACC-NCR-2026-00125",
		softwareVersion: "1.0.0",
		sequencePrefix: "OR-HO",
		sequenceStart: "1",
		sequenceEnd: "999999",
		sequenceNext: "6",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Secondary production POS terminal.",
	}),
	makeRecord({
		id: "terminal-ceb-01",
		referenceNo: "POS-2026-0003",
		status: "For Review",
		terminalCode: "CEB-POS-01",
		machineIdentificationNo: "MIN-CEB-0001",
		serialNo: "SN-CEB-0001",
		model: "Quanby Cloud POS",
		branch: "Cebu Branch",
		branchStatus: "Active",
		permitToUseNo: "PTU-VIS-2026-00039",
		accreditationNo: "ACC-VIS-2026-00039",
		softwareVersion: "1.0.0",
		sequencePrefix: "OR-CEB",
		sequenceStart: "1",
		sequenceEnd: "999999",
		sequenceNext: "6",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Compliance review before production launch.",
	}),
	makeRecord({
		id: "terminal-dvo-01",
		referenceNo: "POS-2026-0004",
		status: "For Review",
		terminalCode: "DVO-POS-01",
		machineIdentificationNo: "MIN-DVO-0001",
		serialNo: "SN-DVO-0001",
		model: "Quanby Cloud POS",
		branch: "Davao Branch",
		branchStatus: "For Review",
		permitToUseNo: "PTU-MIN-2026-00021",
		accreditationNo: "ACC-MIN-2026-00021",
		softwareVersion: "1.0.0",
		sequencePrefix: "OR-DVO",
		sequenceStart: "1",
		sequenceEnd: "999999",
		sequenceNext: "6",
		onlineStatus: "Offline",
		trainingMode: "Disabled",
		notes: "Awaiting branch compliance approval before activation.",
	}),
	makeRecord({
		id: "terminal-trn-01",
		referenceNo: "POS-2026-0005",
		status: "Archived",
		terminalCode: "TRN-POS-01",
		machineIdentificationNo: "MIN-TRN-0001",
		serialNo: "SN-TRN-0001",
		model: "Quanby Cloud POS",
		branch: "Training Branch",
		branchStatus: "Archived",
		permitToUseNo: "TRAINING-ONLY",
		accreditationNo: "TRAINING-ONLY",
		softwareVersion: "0.9.8",
		sequencePrefix: "TRN",
		sequenceStart: "1",
		sequenceEnd: "9999",
		sequenceNext: "1",
		onlineStatus: "Disabled",
		trainingMode: "Enabled",
		notes: "Archived training terminal. Not used in production.",
	}),
]

function seriesDisplay(prefix: string, start: string, end: string, next: string) {
	if (!prefix || !start || !end || !next) return "-"
	const pad = (n: string) => String(n).padStart(6, "0")
	return `${prefix} ${pad(start)}-${pad(end)}, next ${pad(next)}`
}

function terminalCompliant(row: SetupRecord) {
	const hasIdentity = [
		"terminalCode",
		"machineIdentificationNo",
		"serialNo",
		"model",
		"branch",
		"permitToUseNo",
		"accreditationNo",
		"softwareVersion",
	].every(key => row[key]?.trim())
	const hasInvoiceSeries =
		Boolean(row.sequencePrefix?.trim()) &&
		Number(row.sequenceStart) > 0 &&
		Number(row.sequenceEnd) > 0 &&
		Number(row.sequenceNext) >= Number(row.sequenceStart) &&
		Number(row.sequenceNext) <= Number(row.sequenceEnd)
	return hasIdentity && hasInvoiceSeries
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Active compliant terminal",
			detail: "At least one active terminal has all identity and BIR compliance fields.",
			met: active.some(terminalCompliant),
		},
		{
			label: "Active invoice series",
			detail: "Active terminal has a non-exhausted invoice series with prefix, start, end, and next number within range.",
			met: active.some(
				row =>
					Boolean(row.sequencePrefix?.trim()) && Number(row.sequenceNext) <= Number(row.sequenceEnd)
			),
		},
		{
			label: "Unique terminal identity",
			detail: "Terminal code, MIN, and serial number are unique across all records.",
			met:
				new Set(rows.map(row => row.terminalCode)).size === rows.length &&
				new Set(rows.map(row => row.machineIdentificationNo)).size === rows.length &&
				new Set(rows.map(row => row.serialNo)).size === rows.length,
		},
		{
			label: "Production terminals ready",
			detail: "Active terminals are online and training mode is disabled.",
			met:
				active.length > 0 &&
				active.every(row => row.onlineStatus !== "Disabled" && row.trainingMode === "Disabled"),
		},
	]
}

export default function PosTerminalsPage() {
	const [branchOptions, setBranchOptions] = useState<string[]>([])

	useEffect(() => {
		fetch("/api/v1/branches")
			.then(res => (res.ok ? res.json() : { records: [] }))
			.then((data: { records?: SetupRecord[] }) => {
				const names = (data.records ?? []).map(r => r.name).filter((n): n is string => !!n)
				setBranchOptions(names)
			})
			.catch(() => {})
	}, [])

	return (
		<SetupModulePage
			title="POS Terminals"
			shortTitle="Terminal"
			description="Register terminal identity, serial numbers, accreditation, PTU, invoice series, and online state for sales posting."
			category="Optional"
			accessCapability="setup.pos_terminals"
			prefix="POS"
			records={records}
			columns={[
				{ key: "terminalCode", label: "Terminal", subKey: "branch" },
				{ key: "machineIdentificationNo", label: "MIN", subKey: "serialNo" },
				{ key: "model", label: "Model", subKey: "softwareVersion" },
				{ key: "invoiceSeries", label: "Invoice Series" },
				{ key: "onlineStatus", label: "State", subKey: "trainingMode" },
			]}
			fields={[
				{
					key: "terminalCode",
					label: "Terminal Code",
					required: true,
					placeholder: "e.g. HO-POS-03",
				},
				{
					key: "machineIdentificationNo",
					label: "Machine Identification No. (MIN)",
					required: true,
					placeholder: "e.g. MIN-HO-0003",
				},
				{ key: "serialNo", label: "Serial No.", required: true, placeholder: "e.g. SN-HO-0003" },
				{ key: "model", label: "Model", required: true, placeholder: "e.g. Quanby Cloud POS" },
				{
					key: "branch",
					label: "Branch",
					type: "select",
					required: true,
				},
				{ key: "permitToUseNo", label: "Permit To Use No.", required: true },
				{ key: "accreditationNo", label: "Accreditation No.", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true, placeholder: "1.0.0" },
				{
					key: "seriesAtpNo",
					label: "ATP No. (Authority to Print)",
					placeholder: "e.g. ATP-NCR-2026-00124",
				},
				{
					key: "seriesPtuNo",
					label: "PTU No. (BIR Form 1906)",
					placeholder: "e.g. PTU-NCR-2026-00124",
				},
				{
					key: "sequencePrefix",
					label: "Invoice Series Prefix",
					required: true,
					placeholder: "e.g. SI-HO",
				},
				{
					key: "sequenceStart",
					label: "Series Start No.",
					type: "number",
					required: true,
					placeholder: "1",
				},
				{
					key: "sequenceEnd",
					label: "Series End No.",
					type: "number",
					required: true,
					placeholder: "999999",
				},
				{
					key: "sequenceNext",
					label: "Next Invoice No.",
					type: "number",
					required: true,
					placeholder: "1",
				},
				{
					key: "onlineStatus",
					label: "Online Status",
					type: "select",
					required: true,
					options: ["Online", "Offline", "Disabled"],
				},
				{
					key: "trainingMode",
					label: "Training Mode",
					type: "select",
					required: true,
					options: ["Disabled", "Enabled"],
				},
				{ key: "notes", label: "Notes", type: "textarea" },
			]}
			metrics={rows => [
				{ label: "Terminals", value: String(rows.length), detail: "Total POS terminal records." },
				{
					label: "Active",
					value: String(rows.filter(row => row.status === "Active").length),
					detail: "Terminals available for sales posting.",
				},
				{
					label: "Online",
					value: String(
						rows.filter(row => row.status === "Active" && row.onlineStatus === "Online").length
					),
					detail: "Active terminals reporting online.",
				},
				{
					label: "Series",
					value: String(
						rows.filter(
							row =>
								Boolean(row.sequencePrefix?.trim()) &&
								Number(row.sequenceNext) <= Number(row.sequenceEnd)
						).length
					),
					detail: "Terminals with valid active invoice series.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Terminal Identity",
					fields: ["terminalCode", "machineIdentificationNo", "serialNo", "model", "branch"],
				},
				{
					title: "BIR Compliance",
					fields: ["permitToUseNo", "accreditationNo", "softwareVersion", "seriesAtpNo", "seriesPtuNo"],
				},
				{
					title: "Invoice Series",
					fields: ["sequencePrefix", "sequenceStart", "sequenceEnd", "sequenceNext"],
				},
				{ title: "State and Notes", fields: ["onlineStatus", "trainingMode", "notes"] },
			]}
			validationNotes={[
				"Terminal code, MIN, and serial number must each be unique.",
				"Invoice series next number must be within the approved start–end range.",
				"Active terminals must have a valid, non-exhausted invoice series.",
				"Disabled, archived, or incomplete terminals cannot post sales.",
				"Terminals must be assigned to an active branch.",
			]}
			auditEvents={[
				"Registration, edit, activate, archive, and restore terminal.",
				"Invoice series range, next-number, and ATP/PTU reference changes.",
				"Online-state and training-mode updates.",
			]}
			seedNotes={[
				"Seed includes two active Head Office terminals with valid invoice series.",
				"Seed includes Cebu and Davao For Review terminals.",
				"Seed includes an archived Training terminal for status coverage.",
			]}
			linkedActions={[
				{
					label: "Branch Setup",
					href: "/accounting/branch-setup",
					note: "Terminals must be assigned to active branches.",
				},
				{
					label: "Sales Invoice / OR",
					href: "/accounting/sales-invoice-official-receipt",
					note: "Sales consume terminal invoice series.",
				},
				{
					label: "Z Reading",
					href: "/accounting/z-reading",
					note: "Terminal invoice series close on the business date.",
				},
			]}
			initialLoad={loadTerminals}
			onSave={saveTerminal}
			onArchive={archiveTerminal}
			fieldOptions={{ branch: branchOptions }}
			defaultDraft={{
				status: "Draft",
				model: "Quanby Cloud POS",
				softwareVersion: "1.0.0",
				onlineStatus: "Online",
				trainingMode: "Disabled",
				sequenceStart: "1",
				sequenceEnd: "999999",
				sequenceNext: "1",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row =>
						row.id !== draft.id &&
						(row.terminalCode === draft.terminalCode ||
							row.machineIdentificationNo === draft.machineIdentificationNo ||
							row.serialNo === draft.serialNo)
				)
				if (duplicate) return "Terminal code, MIN, and serial number must each be unique."

				const start = Number(draft.sequenceStart)
				const end = Number(draft.sequenceEnd)
				const next = Number(draft.sequenceNext)
				if (draft.sequenceStart && draft.sequenceEnd && draft.sequenceNext) {
					if (start <= 0 || end <= 0 || next <= 0)
						return "Invoice series numbers must be positive integers."
					if (end <= start) return "Series end must be greater than start."
					if (next < start) return "Next invoice number must be within the start–end range."
					if (next > end)
						return draft.status === "Active"
							? "Invoice series is exhausted. Update the end number or create a new series before activating."
							: "Next invoice number must be within the start–end range."
				}

				if (draft.status === "Active") {
					if (!draft.sequencePrefix?.trim())
						return "An active terminal must have an invoice series prefix."
					if (!draft.sequenceStart || !draft.sequenceEnd || !draft.sequenceNext)
						return "An active terminal must have a complete invoice series range."
					if (draft.invoiceSeriesExhausted === "true")
						return "Invoice series is exhausted. Update the end number or create a new series before activating."
					if (draft.onlineStatus === "Disabled")
						return "An active terminal cannot have a Disabled online status."
				}

				return null
			}}
		/>
	)
}
