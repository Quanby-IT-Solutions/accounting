"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	Cancel01Icon,
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { WorkflowRibbon } from "@/features/workflow/components/workflow-ribbon"

/* ─── Types ─── */

type PermitStatus = "Draft" | "Submitted" | "Under Review" | "For Payment" | "Approved" | "Denied"

type PermitType =
	| "Business Permit"
	| "Building Permit"
	| "Barangay Clearance"
	| "Sanitary Permit"
	| "Fire Safety Clearance"
	| "Zoning Clearance"
	| "Environmental Compliance"
	| "Occupancy Permit"

type Requirement = {
	id: string
	name: string
	submitted: boolean
	remarks: string
}

type PermitRecord = {
	id: string
	controlNo: string
	permitType: PermitType
	applicantName: string
	applicantAddress: string
	contactNumber: string
	businessName: string
	businessAddress: string
	purpose: string
	assessedFee: string
	status: PermitStatus
	requirements: Requirement[]
	processedBy: string
	approvedBy: string
	remarks: string
	validFrom: string
	validUntil: string
	createdAt: string
}

/* ─── Constants ─── */

const PERMIT_TYPES: PermitType[] = [
	"Business Permit",
	"Building Permit",
	"Barangay Clearance",
	"Sanitary Permit",
	"Fire Safety Clearance",
	"Zoning Clearance",
	"Environmental Compliance",
	"Occupancy Permit",
]

const REQUIREMENTS_MAP: Record<PermitType, string[]> = {
	"Business Permit": [
		"Barangay Clearance",
		"DTI/SEC Registration",
		"Lease Contract / Land Title",
		"Community Tax Certificate",
		"Fire Safety Inspection Certificate",
		"Sanitary Permit",
		"SSS/PhilHealth/Pag-IBIG Certification",
	],
	"Building Permit": [
		"Lot Plan / Survey Plan",
		"Architectural Plans",
		"Structural Plans",
		"Electrical Plans",
		"Sanitary/Plumbing Plans",
		"Land Title / Deed of Sale",
		"Tax Declaration",
		"Barangay Clearance",
	],
	"Barangay Clearance": ["Valid Government ID", "Proof of Residency", "Community Tax Certificate"],
	"Sanitary Permit": [
		"Health Certificates of Employees",
		"Water Analysis Report",
		"Pest Control Certificate",
		"Business Permit (if renewal)",
	],
	"Fire Safety Clearance": [
		"Fire Safety Inspection Report",
		"Building Plans",
		"Occupancy Permit",
		"Fire Insurance Policy",
	],
	"Zoning Clearance": [
		"Location Plan / Vicinity Map",
		"Land Title / Tax Declaration",
		"Barangay Clearance",
		"Letter of Intent",
	],
	"Environmental Compliance": [
		"Environmental Impact Statement",
		"Project Description",
		"Location Map",
		"Barangay Resolution",
		"DENR Clearance",
	],
	"Occupancy Permit": [
		"Building Permit",
		"Certificate of Completion",
		"Fire Safety Clearance",
		"As-Built Plans",
		"Electrical Inspection Certificate",
	],
}

const CURRENT_YEAR = new Date().getFullYear()

const EMPTY_BASIC_FORM = {
	permitType: "Business Permit" as PermitType,
	applicantName: "",
	applicantAddress: "",
	contactNumber: "",
	businessName: "",
	businessAddress: "",
	purpose: "",
	assessedFee: "0",
	approvedBy: "",
	remarks: "",
	validFrom: `${CURRENT_YEAR}-01-01`,
	validUntil: `${CURRENT_YEAR}-12-31`,
}

/* ─── Helpers ─── */

function formatCurrency(value: number) {
	return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)
}

function formatDateTime(value: string) {
	return new Date(value).toLocaleString("en-PH", {
		year: "numeric",
		month: "short",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	})
}

function formatDate(value: string) {
	return new Date(value).toLocaleDateString("en-PH", {
		year: "numeric",
		month: "long",
		day: "numeric",
	})
}

function extractName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" && name.trim().length > 0 ? name.trim() : null
}

let permitCounter = 11
function generateControlNo(permitType: PermitType) {
	const prefix = permitType
		.split(" ")
		.map(w => w[0])
		.join("")
		.toUpperCase()
	return `${prefix}-${CURRENT_YEAR}-${String(permitCounter++).padStart(4, "0")}`
}

function buildRequirements(permitType: PermitType): Requirement[] {
	return (REQUIREMENTS_MAP[permitType] || []).map((name, i) => ({
		id: `req-${i + 1}`,
		name,
		submitted: false,
		remarks: "",
	}))
}

/* ─── Seed data ─── */

const PERMIT_SEED_DATA: PermitRecord[] = [
	{
		id: "seed-permit-1",
		controlNo: "BP-2026-0001",
		permitType: "Business Permit",
		applicantName: "Maria Clara Santos",
		applicantAddress: "123 Rizal St., Brgy. San Jose, Quezon City",
		contactNumber: "0917-123-4567",
		businessName: "Clara's Sari-Sari Store",
		businessAddress: "123 Rizal St., Brgy. San Jose, Quezon City",
		purpose: "New Business Registration — Retail (Sari-Sari Store)",
		assessedFee: "3500",
		status: "Draft",
		requirements: [
			{ id: "r1a", name: "Barangay Clearance", submitted: true, remarks: "Verified" },
			{ id: "r1b", name: "DTI/SEC Registration", submitted: true, remarks: "" },
			{
				id: "r1c",
				name: "Lease Contract / Land Title",
				submitted: false,
				remarks: "Pending notarization",
			},
			{ id: "r1d", name: "Community Tax Certificate", submitted: true, remarks: "" },
			{ id: "r1e", name: "Fire Safety Inspection Certificate", submitted: false, remarks: "" },
			{ id: "r1f", name: "Sanitary Permit", submitted: false, remarks: "" },
			{ id: "r1g", name: "SSS/PhilHealth/Pag-IBIG Certification", submitted: false, remarks: "" },
		],
		processedBy: "Juan Dela Cruz",
		approvedBy: "",
		remarks: "",
		validFrom: "2026-01-01",
		validUntil: "2026-12-31",
		createdAt: new Date("2026-01-05T08:00:00").toISOString(),
	},
	{
		id: "seed-permit-2",
		controlNo: "BP-2026-0002",
		permitType: "Business Permit",
		applicantName: "Roberto Garcia",
		applicantAddress: "456 Mabini Ave., Brgy. Poblacion, Makati City",
		contactNumber: "0918-234-5678",
		businessName: "Garcia Hardware & Construction Supplies",
		businessAddress: "456 Mabini Ave., Brgy. Poblacion, Makati City",
		purpose: "Business Permit Renewal — Hardware & Construction Supplies",
		assessedFee: "12500",
		status: "Submitted",
		requirements: [
			{ id: "r2a", name: "Barangay Clearance", submitted: true, remarks: "" },
			{ id: "r2b", name: "DTI/SEC Registration", submitted: true, remarks: "" },
			{ id: "r2c", name: "Lease Contract / Land Title", submitted: true, remarks: "" },
			{ id: "r2d", name: "Community Tax Certificate", submitted: true, remarks: "" },
			{ id: "r2e", name: "Fire Safety Inspection Certificate", submitted: true, remarks: "" },
			{ id: "r2f", name: "Sanitary Permit", submitted: true, remarks: "" },
			{ id: "r2g", name: "SSS/PhilHealth/Pag-IBIG Certification", submitted: true, remarks: "" },
		],
		processedBy: "Ana Reyes",
		approvedBy: "",
		remarks: "All documents complete",
		validFrom: "2026-01-01",
		validUntil: "2026-12-31",
		createdAt: new Date("2026-01-08T09:30:00").toISOString(),
	},
	{
		id: "seed-permit-3",
		controlNo: "BuP-2026-0003",
		permitType: "Building Permit",
		applicantName: "Engr. Antonio Villanueva",
		applicantAddress: "789 Bonifacio St., Brgy. Marikina Heights, Marikina City",
		contactNumber: "0919-345-6789",
		businessName: "Villanueva Residence — 2-Storey",
		businessAddress: "Lot 5 Block 3, Phase 2, Greenfields Subdivision, Marikina City",
		purpose: "New Construction — Two-Storey Residential Dwelling",
		assessedFee: "25000",
		status: "Under Review",
		requirements: [
			{ id: "r3a", name: "Lot Plan / Survey Plan", submitted: true, remarks: "" },
			{ id: "r3b", name: "Architectural Plans", submitted: true, remarks: "" },
			{ id: "r3c", name: "Structural Plans", submitted: true, remarks: "" },
			{ id: "r3d", name: "Electrical Plans", submitted: true, remarks: "" },
			{ id: "r3e", name: "Sanitary/Plumbing Plans", submitted: true, remarks: "" },
			{ id: "r3f", name: "Land Title / Deed of Sale", submitted: true, remarks: "" },
			{ id: "r3g", name: "Tax Declaration", submitted: true, remarks: "" },
			{ id: "r3h", name: "Barangay Clearance", submitted: true, remarks: "" },
		],
		processedBy: "Pedro Cruz",
		approvedBy: "",
		remarks: "Structural plans under engineering review",
		validFrom: "2026-02-01",
		validUntil: "2027-01-31",
		createdAt: new Date("2026-01-12T10:00:00").toISOString(),
	},
	{
		id: "seed-permit-4",
		controlNo: "BC-2026-0004",
		permitType: "Barangay Clearance",
		applicantName: "Elena Fernandez",
		applicantAddress: "22 Sampaguita St., Brgy. Pinyahan, Quezon City",
		contactNumber: "0920-456-7890",
		businessName: "N/A",
		businessAddress: "N/A",
		purpose: "Barangay Clearance for Employment Requirement",
		assessedFee: "150",
		status: "Approved",
		requirements: [
			{ id: "r4a", name: "Valid Government ID", submitted: true, remarks: "" },
			{ id: "r4b", name: "Proof of Residency", submitted: true, remarks: "" },
			{ id: "r4c", name: "Community Tax Certificate", submitted: true, remarks: "" },
		],
		processedBy: "Kap. Ricardo Bautista",
		approvedBy: "Kap. Ricardo Bautista",
		remarks: "Good moral character certified",
		validFrom: "2026-01-15",
		validUntil: "2026-07-15",
		createdAt: new Date("2026-01-15T08:00:00").toISOString(),
	},
	{
		id: "seed-permit-5",
		controlNo: "SP-2026-0005",
		permitType: "Sanitary Permit",
		applicantName: "Lourdes Tan",
		applicantAddress: "88 Mango Ave., Brgy. Commonwealth, Quezon City",
		contactNumber: "0921-567-8901",
		businessName: "Lourdes Catering Services",
		businessAddress: "88 Mango Ave., Brgy. Commonwealth, Quezon City",
		purpose: "Sanitary Permit for Food Catering Business",
		assessedFee: "5000",
		status: "For Payment",
		requirements: [
			{
				id: "r5a",
				name: "Health Certificates of Employees",
				submitted: true,
				remarks: "8 employees certified",
			},
			{ id: "r5b", name: "Water Analysis Report", submitted: true, remarks: "" },
			{ id: "r5c", name: "Pest Control Certificate", submitted: true, remarks: "" },
			{ id: "r5d", name: "Business Permit (if renewal)", submitted: true, remarks: "" },
		],
		processedBy: "Dr. Carlos Mendoza",
		approvedBy: "",
		remarks: "Passed sanitary inspection — awaiting fee payment",
		validFrom: "2026-01-01",
		validUntil: "2026-12-31",
		createdAt: new Date("2026-01-18T09:00:00").toISOString(),
	},
	{
		id: "seed-permit-6",
		controlNo: "FSC-2026-0006",
		permitType: "Fire Safety Clearance",
		applicantName: "Manuel Aquino",
		applicantAddress: "55 Katipunan Rd., Brgy. Loyola Heights, Quezon City",
		contactNumber: "0922-678-9012",
		businessName: "Aquino Commercial Building",
		businessAddress: "55 Katipunan Rd., Brgy. Loyola Heights, Quezon City",
		purpose: "Fire Safety Inspection Certificate for Commercial Building",
		assessedFee: "8000",
		status: "Denied",
		requirements: [
			{
				id: "r6a",
				name: "Fire Safety Inspection Report",
				submitted: true,
				remarks: "Failed — insufficient fire exits",
			},
			{ id: "r6b", name: "Building Plans", submitted: true, remarks: "" },
			{ id: "r6c", name: "Occupancy Permit", submitted: true, remarks: "" },
			{ id: "r6d", name: "Fire Insurance Policy", submitted: false, remarks: "Not submitted" },
		],
		processedBy: "FO3 Ernesto Ramos",
		approvedBy: "",
		remarks: "Denied — incomplete fire exits on 3rd floor and missing fire insurance policy",
		validFrom: "2026-01-01",
		validUntil: "2026-12-31",
		createdAt: new Date("2026-01-20T10:00:00").toISOString(),
	},
	{
		id: "seed-permit-7",
		controlNo: "ZC-2026-0007",
		permitType: "Zoning Clearance",
		applicantName: "Patricia Gomez",
		applicantAddress: "10 Magsaysay Blvd., Brgy. Diliman, Quezon City",
		contactNumber: "0923-789-0123",
		businessName: "Gomez Mixed-Use Development",
		businessAddress: "Lot 12 Block 7, Congressional Ave., Quezon City",
		purpose: "Zoning Clearance for Mixed-Use Commercial-Residential Development",
		assessedFee: "15000",
		status: "Under Review",
		requirements: [
			{ id: "r7a", name: "Location Plan / Vicinity Map", submitted: true, remarks: "" },
			{ id: "r7b", name: "Land Title / Tax Declaration", submitted: true, remarks: "" },
			{ id: "r7c", name: "Barangay Clearance", submitted: true, remarks: "" },
			{ id: "r7d", name: "Letter of Intent", submitted: true, remarks: "" },
		],
		processedBy: "Arch. Beatriz Navarro",
		approvedBy: "",
		remarks: "Under zoning compliance review — checking against CLUP",
		validFrom: "2026-02-01",
		validUntil: "2027-01-31",
		createdAt: new Date("2026-01-22T08:30:00").toISOString(),
	},
	{
		id: "seed-permit-8",
		controlNo: "EC-2026-0008",
		permitType: "Environmental Compliance",
		applicantName: "Engr. Fernando Cruz",
		applicantAddress: "15 Aurora Blvd., Brgy. Cubao, Quezon City",
		contactNumber: "0924-890-1234",
		businessName: "Cruz Industrial Warehouse",
		businessAddress: "Industrial Park, Brgy. Bagumbayan, Taguig City",
		purpose: "Environmental Compliance Certificate for Industrial Warehouse Operation",
		assessedFee: "20000",
		status: "Submitted",
		requirements: [
			{ id: "r8a", name: "Environmental Impact Statement", submitted: true, remarks: "" },
			{ id: "r8b", name: "Project Description", submitted: true, remarks: "" },
			{ id: "r8c", name: "Location Map", submitted: true, remarks: "" },
			{
				id: "r8d",
				name: "Barangay Resolution",
				submitted: false,
				remarks: "Pending barangay session",
			},
			{ id: "r8e", name: "DENR Clearance", submitted: false, remarks: "Application in process" },
		],
		processedBy: "Diana Santos",
		approvedBy: "",
		remarks: "Awaiting barangay resolution and DENR clearance",
		validFrom: "2026-03-01",
		validUntil: "2027-02-28",
		createdAt: new Date("2026-01-25T09:00:00").toISOString(),
	},
	{
		id: "seed-permit-9",
		controlNo: "OP-2026-0009",
		permitType: "Occupancy Permit",
		applicantName: "Cristina Reyes",
		applicantAddress: "77 Shaw Blvd., Brgy. Wack-Wack, Mandaluyong City",
		contactNumber: "0925-901-2345",
		businessName: "Reyes Office Tower",
		businessAddress: "77 Shaw Blvd., Brgy. Wack-Wack, Mandaluyong City",
		purpose: "Occupancy Permit for Newly Constructed 5-Storey Office Building",
		assessedFee: "35000",
		status: "Approved",
		requirements: [
			{ id: "r9a", name: "Building Permit", submitted: true, remarks: "" },
			{ id: "r9b", name: "Certificate of Completion", submitted: true, remarks: "" },
			{ id: "r9c", name: "Fire Safety Clearance", submitted: true, remarks: "" },
			{ id: "r9d", name: "As-Built Plans", submitted: true, remarks: "" },
			{ id: "r9e", name: "Electrical Inspection Certificate", submitted: true, remarks: "" },
		],
		processedBy: "Engr. Marco Pascual",
		approvedBy: "Engr. Carlos Villanueva",
		remarks: "All inspections passed — occupancy approved",
		validFrom: "2026-02-01",
		validUntil: "2031-01-31",
		createdAt: new Date("2026-01-28T10:00:00").toISOString(),
	},
	{
		id: "seed-permit-10",
		controlNo: "BP-2026-0010",
		permitType: "Business Permit",
		applicantName: "Jose Rizal Jr.",
		applicantAddress: "99 Taft Ave., Brgy. Malate, Manila",
		contactNumber: "0926-012-3456",
		businessName: "Noli Restaurant & Bar",
		businessAddress: "99 Taft Ave., Brgy. Malate, Manila",
		purpose: "New Business Registration — Restaurant & Bar",
		assessedFee: "18500",
		status: "Draft",
		requirements: [
			{ id: "r10a", name: "Barangay Clearance", submitted: true, remarks: "" },
			{ id: "r10b", name: "DTI/SEC Registration", submitted: true, remarks: "" },
			{ id: "r10c", name: "Lease Contract / Land Title", submitted: true, remarks: "" },
			{ id: "r10d", name: "Community Tax Certificate", submitted: false, remarks: "" },
			{ id: "r10e", name: "Fire Safety Inspection Certificate", submitted: false, remarks: "" },
			{ id: "r10f", name: "Sanitary Permit", submitted: false, remarks: "" },
			{ id: "r10g", name: "SSS/PhilHealth/Pag-IBIG Certification", submitted: false, remarks: "" },
		],
		processedBy: "Ana Reyes",
		approvedBy: "",
		remarks: "",
		validFrom: "2026-01-01",
		validUntil: "2026-12-31",
		createdAt: new Date("2026-02-01T08:00:00").toISOString(),
	},
]

/* ─── Page Component ─── */

export default function Page() {
	const { data: session } = authClient.useSession()
	const processedByName = extractName(session?.user) ?? "Permits Staff"

	const {
		value: records,
		setValue: setRecords,
		isHydrating: isLoading,
	} = useGamCollectionState<PermitRecord[]>({
		moduleKey: "permits",
		collectionKey: "rows",
		initialValue: [],
	})

	const seededRef = useRef(false)
	useEffect(() => {
		if (isLoading || seededRef.current) return
		if (records.length === 0) {
			seededRef.current = true
			setRecords(PERMIT_SEED_DATA)
		}
	}, [isLoading, records, setRecords])

	const [statusFilter, setStatusFilter] = useState<PermitStatus>("Draft")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [requirements, setRequirements] = useState<Requirement[]>([])
	const [formError, setFormError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)

	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editId, setEditId] = useState<string | null>(null)
	const [editBasicForm, setEditBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [editRequirements, setEditRequirements] = useState<Requirement[]>([])
	const [editError, setEditError] = useState<string | null>(null)
	const [editActiveTab, setEditActiveTab] = useState("basic")

	const [viewRecord, setViewRecord] = useState<PermitRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)

	useEffect(() => {
		setRequirements(buildRequirements(basicForm.permitType))
	}, [basicForm.permitType])

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			submitted: records.filter(r => r.status === "Submitted").length,
			underReview: records.filter(r => r.status === "Under Review").length,
			forPayment: records.filter(r => r.status === "For Payment").length,
			approved: records.filter(r => r.status === "Approved").length,
			denied: records.filter(r => r.status === "Denied").length,
		}),
		[records]
	)

	const filteredRecords = useMemo(() => {
		return records.filter(r => {
			const matchStatus = r.status === statusFilter
			const text =
				`${r.controlNo} ${r.applicantName} ${r.businessName} ${r.permitType}`.toLowerCase()
			const matchSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchStatus && matchSearch
		})
	}, [records, statusFilter, search])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	function openCreateModal() {
		const form = {
			...EMPTY_BASIC_FORM,
			permitType: "Business Permit" as PermitType,
		}
		setBasicForm(form)
		setRequirements(buildRequirements(form.permitType))
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		const form = {
			...EMPTY_BASIC_FORM,
			permitType: "Business Permit" as PermitType,
		}
		setBasicForm(form)
		setRequirements(buildRequirements(form.permitType))
		setFormError(null)
		setActiveTab("basic")
	}

	async function createPermit() {
		setFormError(null)
		if (basicForm.applicantName.trim().length === 0) {
			setFormError("Applicant Name is required.")
			setActiveTab("basic")
			return false
		}
		if (basicForm.applicantAddress.trim().length === 0) {
			setFormError("Applicant Address is required.")
			setActiveTab("basic")
			return false
		}
		setIsSaving(true)
		try {
			const newRecord: PermitRecord = {
				id: crypto.randomUUID(),
				controlNo: generateControlNo(basicForm.permitType),
				permitType: basicForm.permitType,
				applicantName: basicForm.applicantName.trim(),
				applicantAddress: basicForm.applicantAddress.trim(),
				contactNumber: basicForm.contactNumber.trim(),
				businessName: basicForm.businessName.trim(),
				businessAddress: basicForm.businessAddress.trim(),
				purpose: basicForm.purpose.trim(),
				assessedFee: basicForm.assessedFee,
				status: "Draft",
				requirements,
				processedBy: processedByName,
				approvedBy: "",
				remarks: basicForm.remarks.trim(),
				validFrom: basicForm.validFrom,
				validUntil: basicForm.validUntil,
				createdAt: new Date().toISOString(),
			}
			setRecords(prev => [...prev, newRecord])
			return true
		} finally {
			setIsSaving(false)
		}
	}

	function openEditModal(record: PermitRecord) {
		setEditId(record.id)
		setEditBasicForm({
			permitType: record.permitType,
			applicantName: record.applicantName,
			applicantAddress: record.applicantAddress,
			contactNumber: record.contactNumber,
			businessName: record.businessName,
			businessAddress: record.businessAddress,
			purpose: record.purpose,
			assessedFee: record.assessedFee,
			approvedBy: record.approvedBy,
			remarks: record.remarks,
			validFrom: record.validFrom,
			validUntil: record.validUntil,
		})
		setEditRequirements(record.requirements.map(r => ({ ...r })))
		setEditError(null)
		setEditActiveTab("basic")
		setIsEditOpen(true)
	}

	async function saveEditedPermit() {
		if (!editId) return
		setEditError(null)
		if (editBasicForm.applicantName.trim().length === 0) {
			setEditError("Applicant Name is required.")
			setEditActiveTab("basic")
			return
		}
		setRecords(prev =>
			prev.map(r =>
				r.id === editId
					? {
							...r,
							permitType: editBasicForm.permitType,
							applicantName: editBasicForm.applicantName.trim(),
							applicantAddress: editBasicForm.applicantAddress.trim(),
							contactNumber: editBasicForm.contactNumber.trim(),
							businessName: editBasicForm.businessName.trim(),
							businessAddress: editBasicForm.businessAddress.trim(),
							purpose: editBasicForm.purpose.trim(),
							assessedFee: editBasicForm.assessedFee,
							requirements: editRequirements,
							remarks: editBasicForm.remarks.trim(),
							validFrom: editBasicForm.validFrom,
							validUntil: editBasicForm.validUntil,
						}
					: r
			)
		)
		setIsEditOpen(false)
	}

	function submitRecord(id: string) {
		setRecords(prev => prev.map(r => (r.id === id ? { ...r, status: "Submitted" } : r)))
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(r => r.id !== id))
	}

	/* ─── Sub-components ─── */

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Permit Application"
			onCreate={openCreateModal}
			storyTitle="Permits User Stories"
			story="As permits staff, I want to process permit and clearance applications so that citizens can obtain required permits efficiently."
			regulatoryBasis="Local permitting and clearance workflows are handled within prescribed processing timelines."
			acceptanceChecks={[
				"Staff can create permit applications with applicant details, requirements checklist, and assessed fees.",
				"Status workflow: Draft → Submitted → Under Review → For Payment → Approved / Denied.",
				"Metric cards show totals per status.",
				"Table is searchable and paginable.",
			]}
		/>
	)

	function PermitForm({
		form,
		setForm,
		reqs,
		setReqs,
		error,
		tabValue,
		onTabChange,
	}: {
		form: typeof EMPTY_BASIC_FORM
		setForm: React.Dispatch<React.SetStateAction<typeof EMPTY_BASIC_FORM>>
		reqs: Requirement[]
		setReqs: React.Dispatch<React.SetStateAction<Requirement[]>>
		error: string | null
		tabValue: string
		onTabChange: (v: string) => void
	}) {
		return (
			<Tabs value={tabValue} onValueChange={onTabChange}>
				<TabsList className="grid w-full grid-cols-2">
					<TabsTrigger value="basic">Applicant & Permit Info</TabsTrigger>
					<TabsTrigger value="requirements">Requirements Checklist</TabsTrigger>
				</TabsList>

				<TabsContent value="basic" className="mt-4 space-y-3">
					<div>
						<label className="text-muted-foreground mb-1 block text-xs font-medium">
							PERMIT TYPE *
						</label>
						<select
							value={form.permitType}
							onChange={e => setForm(p => ({ ...p, permitType: e.target.value as PermitType }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						>
							{PERMIT_TYPES.map(t => (
								<option key={t}>{t}</option>
							))}
						</select>
					</div>
					<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
						<p className="text-muted-foreground text-xs font-medium">Control Number</p>
						<p className="text-sm text-slate-600 italic dark:text-slate-300">
							Auto-generated on save
						</p>
					</div>
					<p className="text-muted-foreground pt-2 text-xs font-semibold">Applicant Information</p>
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={form.applicantName}
							onChange={e => setForm(p => ({ ...p, applicantName: e.target.value }))}
							placeholder="Applicant Name *"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.contactNumber}
							onChange={e => setForm(p => ({ ...p, contactNumber: e.target.value }))}
							placeholder="Contact Number"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<input
						value={form.applicantAddress}
						onChange={e => setForm(p => ({ ...p, applicantAddress: e.target.value }))}
						placeholder="Applicant Address *"
						className="w-full rounded-md border px-3 py-2 text-sm"
					/>
					<p className="text-muted-foreground pt-2 text-xs font-semibold">
						Business / Project Details
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={form.businessName}
							onChange={e => setForm(p => ({ ...p, businessName: e.target.value }))}
							placeholder="Business / Project Name"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.businessAddress}
							onChange={e => setForm(p => ({ ...p, businessAddress: e.target.value }))}
							placeholder="Business / Project Address"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<textarea
						value={form.purpose}
						onChange={e => setForm(p => ({ ...p, purpose: e.target.value }))}
						placeholder="Purpose / Nature of Application"
						className="w-full rounded-md border px-3 py-2 text-sm"
						rows={2}
					/>
					<p className="text-muted-foreground pt-2 text-xs font-semibold">Fee & Validity</p>
					<div className="grid gap-2 md:grid-cols-3">
						<input
							type="number"
							min={0}
							value={form.assessedFee}
							onChange={e => setForm(p => ({ ...p, assessedFee: e.target.value }))}
							placeholder="Assessed Fee (₱)"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="date"
							value={form.validFrom}
							onChange={e => setForm(p => ({ ...p, validFrom: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							type="date"
							value={form.validUntil}
							onChange={e => setForm(p => ({ ...p, validUntil: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<textarea
						value={form.remarks}
						onChange={e => setForm(p => ({ ...p, remarks: e.target.value }))}
						placeholder="Remarks"
						className="w-full rounded-md border px-3 py-2 text-sm"
						rows={2}
					/>
					{error && tabValue === "basic" && (
						<p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
					)}
				</TabsContent>

				<TabsContent value="requirements" className="mt-4 space-y-3">
					<p className="text-muted-foreground text-xs font-semibold">
						Documentary Requirements — {form.permitType}
					</p>
					<div className="overflow-x-auto rounded-md border">
						<table className="min-w-full border-collapse text-xs">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="w-16 border p-2 text-center">Submitted</th>
									<th className="border p-2 text-left">Requirement</th>
									<th className="border p-2 text-left">Remarks</th>
								</tr>
							</thead>
							<tbody>
								{reqs.map((req, i) => (
									<tr key={req.id}>
										<td className="border p-2 text-center">
											<input
												type="checkbox"
												checked={req.submitted}
												onChange={() => {
													const updated = [...reqs]
													const current = updated[i]
													if (!current) return
													updated[i] = { ...current, submitted: !current.submitted }
													setReqs(updated)
												}}
												className="size-4 rounded"
											/>
										</td>
										<td className="border p-2">{req.name}</td>
										<td className="border p-2">
											<input
												value={req.remarks}
												onChange={e => {
													const updated = [...reqs]
													const current = updated[i]
													if (!current) return
													updated[i] = { ...current, remarks: e.target.value }
													setReqs(updated)
												}}
												placeholder="Optional remarks"
												className="w-full rounded border px-2 py-1 text-xs"
											/>
										</td>
									</tr>
								))}
								{reqs.length === 0 && (
									<tr>
										<td className="text-muted-foreground border p-3 text-center" colSpan={3}>
											No requirements for this permit type.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
					{error && tabValue === "requirements" && (
						<p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
					)}
				</TabsContent>
			</Tabs>
		)
	}

	function PermitPreview({ form, reqs }: { form: typeof EMPTY_BASIC_FORM; reqs: Requirement[] }) {
		const submittedCount = reqs.filter(r => r.submitted).length
		return (
			<div className="bg-background rounded-md border p-6 text-xs">
				<h4 className="mb-1 text-center text-lg font-bold tracking-wide">LOCAL GOVERNMENT UNIT</h4>
				<p className="mb-1 text-center text-sm font-semibold">
					{form.permitType.toUpperCase()} APPLICATION
				</p>
				<p className="text-muted-foreground mb-4 text-center text-[11px]">
					Control No.: Auto-generated on save
				</p>

				<div className="mb-4 space-y-1">
					<p>
						<span className="font-semibold">APPLICANT:</span> {form.applicantName || "___"}
					</p>
					<p>
						<span className="font-semibold">ADDRESS:</span> {form.applicantAddress || "___"}
					</p>
					<p>
						<span className="font-semibold">CONTACT:</span> {form.contactNumber || "___"}
					</p>
				</div>

				<div className="mb-4 space-y-1">
					<p>
						<span className="font-semibold">BUSINESS/PROJECT:</span> {form.businessName || "N/A"}
					</p>
					<p>
						<span className="font-semibold">LOCATION:</span> {form.businessAddress || "N/A"}
					</p>
					<p>
						<span className="font-semibold">PURPOSE:</span> {form.purpose || "___"}
					</p>
				</div>

				<p className="mb-2 font-semibold">
					Documentary Requirements ({submittedCount}/{reqs.length} submitted)
				</p>
				<div className="overflow-x-auto">
					<table className="mb-2 min-w-full border-collapse">
						<thead>
							<tr>
								<th className="w-16 border p-1.5 text-center">Status</th>
								<th className="border p-1.5 text-left">Requirement</th>
								<th className="border p-1.5 text-left">Remarks</th>
							</tr>
						</thead>
						<tbody>
							{reqs.map(req => (
								<tr key={`prev-${req.id}`}>
									<td className="border p-1.5 text-center">{req.submitted ? "✓" : "—"}</td>
									<td className="border p-1.5">{req.name}</td>
									<td className="text-muted-foreground border p-1.5">{req.remarks || "—"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-3 space-y-1">
					<p>
						<span className="font-semibold">ASSESSED FEE:</span>{" "}
						{formatCurrency(Number(form.assessedFee))}
					</p>
					<p>
						<span className="font-semibold">VALID FROM:</span>{" "}
						{form.validFrom ? formatDate(form.validFrom) : "___"}{" "}
						<span className="ml-4 font-semibold">TO:</span>{" "}
						{form.validUntil ? formatDate(form.validUntil) : "___"}
					</p>
				</div>

				{form.remarks && (
					<div className="mt-3">
						<p>
							<span className="font-semibold">REMARKS:</span> {form.remarks}
						</p>
					</div>
				)}

				<table className="mt-4 min-w-full border-collapse">
					<tbody>
						<tr>
							<td className="border p-3" style={{ width: "50%" }}>
								<p className="font-semibold">Processed By:</p>
								<p className="mt-4 text-center font-semibold">___</p>
								<p className="text-muted-foreground text-center">Permits Staff</p>
							</td>
							<td className="border p-3">
								<p className="font-semibold">Approved By:</p>
								<p className="mt-4 text-center font-semibold">{form.approvedBy || "___"}</p>
								<p className="text-muted-foreground text-center">Approving Authority</p>
							</td>
						</tr>
					</tbody>
				</table>
			</div>
		)
	}

	/* ─── Render ─── */

	if (isLoading) {
		return (
			<PsmsModulePage
				title="Permits & Clearances"
				description="Process and manage permit/clearance applications for the Local Government Unit."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Permits & Clearances"
			description="Process and manage permit/clearance applications for the Local Government Unit."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<WorkflowRibbon
					title="Permit Workflow"
					description="Application handling stays inside this workspace as a status flow instead of becoming separate sidebar modules."
					steps={[
						"Application Submission",
						"Initial Review",
						"Evaluation and Processing",
						"Fee Assessment and Payment",
						"Approval and Issuance",
						"Post-Approval Monitoring",
					]}
					footerNote="Record Keeping is automatic through the archived permit record and transaction history."
				/>
				<div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
					<ModuleMetricCard
						label="Total Applications"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Submitted"
						value={metrics.submitted}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Under Review"
						value={metrics.underReview}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Denied"
						value={metrics.denied}
						icon={<HugeiconsIcon icon={Cancel01Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as PermitStatus)}
							items={[
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "Submitted", label: "Submitted", count: metrics.submitted },
								{ value: "Under Review", label: "Under Review", count: metrics.underReview },
								{ value: "For Payment", label: "For Payment", count: metrics.forPayment },
								{ value: "Approved", label: "Approved", count: metrics.approved },
								{ value: "Denied", label: "Denied", count: metrics.denied },
							]}
						/>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search control no., applicant, business name, permit type"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Control No.</th>
									<th className="px-3 py-2 text-left">Permit Type</th>
									<th className="px-3 py-2 text-left">Applicant</th>
									<th className="px-3 py-2 text-left">Business/Project</th>
									<th className="px-3 py-2 text-right">Fee</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.controlNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="px-3 py-2">{record.permitType}</td>
										<td className="px-3 py-2">
											<p>{record.applicantName}</p>
											<p className="text-muted-foreground text-xs">{record.contactNumber}</p>
										</td>
										<td className="max-w-50 truncate px-3 py-2">{record.businessName || "N/A"}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(Number(record.assessedFee))}
										</td>
										<td className="px-3 py-2">
											<span
												className={`inline-flex rounded-full px-2 py-0.5 text-xs ${
													record.status === "Approved"
														? "bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-300"
														: record.status === "Denied"
															? "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-300"
															: record.status === "For Payment"
																? "bg-amber-100 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
																: "dark:bg-muted/65 bg-slate-100 text-slate-700 dark:text-slate-300"
												}`}
											>
												{record.status}
											</span>
										</td>
										<td className="px-3 py-2">
											<DataTableRowActions
												row={record}
												onView={r => {
													setViewRecord(r)
													setIsViewOpen(true)
												}}
												onEdit={record.status === "Draft" ? openEditModal : undefined}
												onDelete={record.status === "Draft" ? r => deleteRecord(r.id) : undefined}
												customActions={
													record.status === "Draft"
														? [{ label: "Submit", onClick: r => submitRecord(r.id) }]
														: []
												}
											/>
										</td>
									</tr>
								))}
								{paginatedRecords.length === 0 && (
									<tr>
										<td className="text-muted-foreground px-3 py-6 text-center" colSpan={7}>
											No permit records found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</RecordTableViewport>
					<ModulePagination
						page={page}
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

			<CreateRecordModal
				open={isCreateOpen}
				onOpenChange={setIsCreateOpen}
				title="Create Permit Application"
				description="Fill in applicant details and requirements checklist, then review the live document preview."
				createLabel="Create Application"
				onReset={resetCreateForm}
				error={formError}
				loading={isSaving}
				onCreate={async () => {
					const ok = await createPermit()
					if (ok) setIsCreateOpen(false)
				}}
				form={
					<PermitForm
						form={basicForm}
						setForm={setBasicForm}
						reqs={requirements}
						setReqs={setRequirements}
						error={formError}
						tabValue={activeTab}
						onTabChange={setActiveTab}
					/>
				}
				preview={<PermitPreview form={basicForm} reqs={requirements} />}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit Permit Application"
				description="Update details and save changes."
				createLabel="Save Changes"
				onReset={() => {
					setEditBasicForm({ ...EMPTY_BASIC_FORM })
					setEditRequirements([])
					setEditActiveTab("basic")
				}}
				error={editError}
				onCreate={async () => {
					await saveEditedPermit()
				}}
				form={
					<PermitForm
						form={editBasicForm}
						setForm={setEditBasicForm}
						reqs={editRequirements}
						setReqs={setEditRequirements}
						error={editError}
						tabValue={editActiveTab}
						onTabChange={setEditActiveTab}
					/>
				}
				preview={<PermitPreview form={editBasicForm} reqs={editRequirements} />}
			/>

			{viewRecord && (
				<CreateRecordModal
					open={isViewOpen}
					onOpenChange={setIsViewOpen}
					title="View Permit Application"
					description={`Viewing ${viewRecord.controlNo}`}
					createLabel="Close"
					viewMode
					showActions={false}
					onCreate={() => setIsViewOpen(false)}
					form={<div />}
					preview={
						<PermitPreview
							form={{
								permitType: viewRecord.permitType,
								applicantName: viewRecord.applicantName,
								applicantAddress: viewRecord.applicantAddress,
								contactNumber: viewRecord.contactNumber,
								businessName: viewRecord.businessName,
								businessAddress: viewRecord.businessAddress,
								purpose: viewRecord.purpose,
								assessedFee: viewRecord.assessedFee,
								approvedBy: viewRecord.approvedBy,
								remarks: viewRecord.remarks,
								validFrom: viewRecord.validFrom,
								validUntil: viewRecord.validUntil,
							}}
							reqs={viewRecord.requirements}
						/>
					}
				/>
			)}
		</PsmsModulePage>
	)
}
