"use client"

import {
	SetupModulePage,
	type SetupRecord,
	type SetupRequirement,
} from "../components/setup-module-page"

const records: SetupRecord[] = [
	{
		id: "terminal-ho-01",
		referenceNo: "POS-2026-0001",
		status: "Active",
		terminalCode: "HO-POS-01",
		machineIdentificationNo: "MIN-HO-0001",
		serialNo: "SN-HO-0001",
		model: "Quanby Cloud POS",
		branch: "Head Office",
		permitToUseNo: "PTU-NCR-2026-00124",
		accreditationNo: "ACC-NCR-2026-00124",
		softwareVersion: "1.0.0",
		receiptSequence: "OR-HO 000001-999999, next 000006",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Primary production POS terminal.",
	},
	{
		id: "terminal-ho-02",
		referenceNo: "POS-2026-0002",
		status: "Active",
		terminalCode: "HO-POS-02",
		machineIdentificationNo: "MIN-HO-0002",
		serialNo: "SN-HO-0002",
		model: "Quanby Cloud POS",
		branch: "Head Office",
		permitToUseNo: "PTU-NCR-2026-00124",
		accreditationNo: "ACC-NCR-2026-00125",
		softwareVersion: "1.0.0",
		receiptSequence: "OR-HO 000001-999999, next 000006",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Secondary production POS terminal.",
	},
	{
		id: "terminal-ceb-01",
		referenceNo: "POS-2026-0003",
		status: "For Review",
		terminalCode: "CEB-POS-01",
		machineIdentificationNo: "MIN-CEB-0001",
		serialNo: "SN-CEB-0001",
		model: "Quanby Cloud POS",
		branch: "Cebu Branch",
		permitToUseNo: "PTU-VIS-2026-00039",
		accreditationNo: "ACC-VIS-2026-00039",
		softwareVersion: "1.0.0",
		receiptSequence: "OR-CEB 000001-999999, next 000006",
		onlineStatus: "Online",
		trainingMode: "Disabled",
		notes: "Compliance review before production launch.",
	},
	{
		id: "terminal-trn-01",
		referenceNo: "POS-2026-0004",
		status: "Archived",
		terminalCode: "TRN-POS-01",
		machineIdentificationNo: "MIN-TRN-0001",
		serialNo: "SN-TRN-0001",
		model: "Quanby Cloud POS",
		branch: "Training Branch",
		permitToUseNo: "TRAINING-ONLY",
		accreditationNo: "TRAINING-ONLY",
		softwareVersion: "0.9.8",
		receiptSequence: "Training only",
		onlineStatus: "Offline",
		trainingMode: "Enabled",
		notes: "Archived training terminal.",
	},
]

function terminalComplete(row: SetupRecord) {
	return [
		"terminalCode",
		"machineIdentificationNo",
		"serialNo",
		"model",
		"branch",
		"permitToUseNo",
		"accreditationNo",
		"softwareVersion",
		"receiptSequence",
	].every(key => row[key]?.trim())
}

function buildRequirements(rows: SetupRecord[]): SetupRequirement[] {
	const active = rows.filter(row => row.status === "Active")
	return [
		{
			label: "Active compliant terminal",
			detail: "At least one active terminal has all identity and BIR compliance fields.",
			met: active.some(terminalComplete),
		},
		{
			label: "Receipt sequence available",
			detail: "Active terminal has a valid OR/SI receipt sequence.",
			met: active.some(row => String(row.receiptSequence ?? "").includes("next")),
		},
		{
			label: "Unique terminal identity",
			detail: "Terminal code, MIN, and serial number are unique.",
			met:
				new Set(rows.map(row => row.terminalCode)).size === rows.length &&
				new Set(rows.map(row => row.machineIdentificationNo)).size === rows.length &&
				new Set(rows.map(row => row.serialNo)).size === rows.length,
		},
		{
			label: "Production terminals online",
			detail: "Active terminals are online and training mode is disabled.",
			met: active.every(row => row.onlineStatus === "Online" && row.trainingMode === "Disabled"),
		},
	]
}

export default function PosTerminalsPage() {
	return (
		<SetupModulePage
			title="POS Terminals"
			shortTitle="Terminal"
			description="Register terminal identity, serial numbers, accreditation, PTU details, receipt sequence, and online state."
			category="Setup"
			accessCapability="setup.pos_terminals"
			prefix="POS"
			records={records}
			columns={[
				{ key: "terminalCode", label: "Terminal", subKey: "branch" },
				{ key: "machineIdentificationNo", label: "MIN", subKey: "serialNo" },
				{ key: "model", label: "Model", subKey: "softwareVersion" },
				{ key: "receiptSequence", label: "Receipt Sequence" },
				{ key: "onlineStatus", label: "State", subKey: "trainingMode" },
			]}
			fields={[
				{ key: "terminalCode", label: "Terminal Code", required: true },
				{ key: "machineIdentificationNo", label: "Machine Identification No.", required: true },
				{ key: "serialNo", label: "Serial No.", required: true },
				{ key: "model", label: "Model", required: true },
				{
					key: "branch",
					label: "Branch",
					type: "select",
					required: true,
					options: ["Head Office", "Cebu Branch", "Davao Branch", "Training Branch"],
				},
				{ key: "permitToUseNo", label: "Permit To Use No.", required: true },
				{ key: "accreditationNo", label: "Accreditation No.", required: true },
				{ key: "softwareVersion", label: "Software Version", required: true },
				{ key: "receiptSequence", label: "Receipt Sequence", required: true },
				{
					key: "onlineStatus",
					label: "Online Status",
					type: "select",
					options: ["Online", "Offline"],
					required: true,
				},
				{
					key: "trainingMode",
					label: "Training Mode",
					type: "select",
					options: ["Disabled", "Enabled"],
					required: true,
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
					label: "Sequences",
					value: String(
						rows.filter(row => String(row.receiptSequence ?? "").includes("next")).length
					),
					detail: "Terminals with active receipt sequence details.",
				},
			]}
			requirements={buildRequirements}
			previewSections={[
				{
					title: "Terminal Identity",
					fields: ["terminalCode", "machineIdentificationNo", "serialNo", "model", "branch"],
				},
				{
					title: "Compliance",
					fields: ["permitToUseNo", "accreditationNo", "softwareVersion", "receiptSequence"],
				},
				{ title: "State", fields: ["onlineStatus", "trainingMode", "notes"] },
			]}
			validationNotes={[
				"Terminal code, MIN, serial number, model, branch, PTU, accreditation, and sequence are required.",
				"Terminal code, MIN, and serial number must be unique.",
				"Disabled or incomplete terminals cannot post sales.",
			]}
			auditEvents={[
				"Register, edit, activate, archive, and restore terminal.",
				"Receipt sequence and online-state changes.",
				"Blocked sales posting caused by terminal setup issues.",
			]}
			seedNotes={[
				"Seed includes active Head Office terminals and branch/training examples.",
				"Seed terminals include serial, model, accreditation, PTU, and sequence data.",
				"Receipt sequences are seeded for sales invoice and official receipt documents.",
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
					note: "Sales consume terminal receipt sequences.",
				},
				{
					label: "Z Reading",
					href: "/accounting/z-reading",
					note: "Terminals are closed by business date.",
				},
			]}
			defaultDraft={{
				status: "Draft",
				model: "Quanby Cloud POS",
				softwareVersion: "1.0.0",
				onlineStatus: "Online",
				trainingMode: "Disabled",
			}}
			validateDraft={(draft, rows) => {
				const duplicate = rows.some(
					row =>
						row.id !== draft.id &&
						(row.terminalCode === draft.terminalCode ||
							row.machineIdentificationNo === draft.machineIdentificationNo ||
							row.serialNo === draft.serialNo)
				)
				if (duplicate) return "Terminal code, MIN, and serial number must be unique."
				return null
			}}
		/>
	)
}
