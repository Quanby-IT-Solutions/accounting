"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
	CheckmarkCircle02Icon,
	File01Icon,
	NoteIcon,
	TimeQuarterPassIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { DataTableRowActions } from "@/core/components/data-table/data-table-row-actions"
import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { extractAppRoleOrDefault, extractUserId } from "@/core/lib/app-access"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"
import { UserStoryModal } from "@/features/gam/components/user-story-modal"

/* ─── Types matching PPMP 2015 Excel format ─── */

type PpmpStatus = "Draft" | "For City Council Approval" | "Consolidated"

type MonthSchedule = {
	jan: boolean
	feb: boolean
	mar: boolean
	apr: boolean
	may: boolean
	jun: boolean
	jul: boolean
	aug: boolean
	sep: boolean
	oct: boolean
	nov: boolean
	dec: boolean
}

type PpmpItem = {
	id: string
	code: string
	generalDescription: string
	quantitySize: string
	estimatedBudget: string
	modeOfProcurement: string
	schedule: MonthSchedule
}

type PpmpRecord = {
	id: string
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	createdById?: string | null
	createdByName?: string | null
	preparedBy: string
	preparedByDesignation: string
	submittedBy: string
	submittedByDesignation: string
	status: PpmpStatus
	items: PpmpItem[]
	createdAt: string
}

/* ─── Constants ─── */

const MONTHS = [
	{ key: "jan", label: "Jan" },
	{ key: "feb", label: "Feb" },
	{ key: "mar", label: "Mar" },
	{ key: "apr", label: "Apr" },
	{ key: "may", label: "May" },
	{ key: "jun", label: "Jun" },
	{ key: "jul", label: "Jul" },
	{ key: "aug", label: "Aug" },
	{ key: "sep", label: "Sep" },
	{ key: "oct", label: "Oct" },
	{ key: "nov", label: "Nov" },
	{ key: "dec", label: "Dec" },
] as const

const EMPTY_SCHEDULE: MonthSchedule = {
	jan: false,
	feb: false,
	mar: false,
	apr: false,
	may: false,
	jun: false,
	jul: false,
	aug: false,
	sep: false,
	oct: false,
	nov: false,
	dec: false,
}

const PROCUREMENT_MODES = [
	"Competitive Bidding",
	"Limited Source Bidding",
	"Competitive Dialogue",
	"Direct Contracting",
	"Repeat Order",
	"Shopping (52.1)",
	"Shopping (52.2)",
	"Small Value Procurement",
	"Negotiated Procurement - Two Failed Bidding",
	"Negotiated Procurement - Emergency Cases",
	"Negotiated Procurement - Take Over of Contracts",
	"Negotiated Procurement - Adjacent or Contiguous",
	"Negotiated Procurement - Agency-to-Agency",
	"Negotiated Procurement - Scientific, Scholarly or Artistic Work",
	"Negotiated Procurement - Highly Technical Consultants",
	"Negotiated Procurement - Lease of Real Property and Venue",
	"Negotiated Procurement - NGO Participation",
	"Negotiated Procurement - Community Participation",
	"Negotiated Procurement - UN Agencies / Intl Organizations",
	"Direct Retail Purchase of Petroleum, Fuel, Oil and Lubricant",
]

const CURRENT_YEAR = new Date().getFullYear()
const FISCAL_YEARS = [String(CURRENT_YEAR - 1), String(CURRENT_YEAR), String(CURRENT_YEAR + 1)]

const EMPTY_BASIC_FORM = {
	endUserUnit: "",
	fiscalYear: String(CURRENT_YEAR),
	preparedBy: "",
	preparedByDesignation: "",
	submittedBy: "",
	submittedByDesignation: "",
}

const EMPTY_ITEM_DRAFT = {
	code: "",
	generalDescription: "",
	quantitySize: "",
	estimatedBudget: "0",
	modeOfProcurement: "Competitive Bidding",
	schedule: { ...EMPTY_SCHEDULE },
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

function extractName(user: unknown): string | null {
	if (!user || typeof user !== "object" || !("name" in user)) return null
	const name = (user as { name?: unknown }).name
	return typeof name === "string" && name.trim().length > 0 ? name.trim() : null
}

function slugifyName(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "")
}

let ppmpCounter = 13
function generatePpmpNo(fiscalYear: string) {
	return `PPMP-${fiscalYear}-${String(ppmpCounter++).padStart(4, "0")}`
}

function safeSchedule(s: MonthSchedule | undefined): MonthSchedule {
	return s ?? { ...EMPTY_SCHEDULE }
}

function normalizePpmpStatus(status: string): PpmpStatus {
	if (status === "For Head Approval") return "For City Council Approval"
	if (status === "For City Council Approval" || status === "Consolidated") return status
	return "Draft"
}

function normalizePpmpRecord(record: PpmpRecord): PpmpRecord {
	return {
		...record,
		status: normalizePpmpStatus(record.status),
		items: record.items.map(item => ({
			...item,
			schedule: safeSchedule(item.schedule),
		})),
	}
}

function scheduleLabel(s: MonthSchedule | undefined) {
	const safe = safeSchedule(s)
	return (
		MONTHS.filter(m => safe[m.key])
			.map(m => m.label)
			.join(", ") || "—"
	)
}

/* ─── Seed data ─── */

const PREFILL_PPMP_ITEMS: PpmpItem[] = [
	{
		id: "pf-1",
		code: "200-01",
		generalDescription: "Bond Paper (A4, Substance 20, 500 sheets/ream)",
		quantitySize: "50 reams",
		estimatedBudget: "12500",
		modeOfProcurement: "Shopping (52.1)",
		schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
	},
	{
		id: "pf-2",
		code: "200-02",
		generalDescription: "Ballpen (Black, 12 pcs/box)",
		quantitySize: "20 boxes",
		estimatedBudget: "2400",
		modeOfProcurement: "Shopping (52.1)",
		schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
	},
	{
		id: "pf-3",
		code: "200-03",
		generalDescription: "Folder (Long, Tagboard, 50 pcs/pack)",
		quantitySize: "10 packs",
		estimatedBudget: "3500",
		modeOfProcurement: "Shopping (52.1)",
		schedule: { ...EMPTY_SCHEDULE, feb: true, aug: true },
	},
	{
		id: "pf-4",
		code: "200-04",
		generalDescription: "Toner Cartridge (HP 35A Compatible)",
		quantitySize: "8 pcs",
		estimatedBudget: "16000",
		modeOfProcurement: "Small Value Procurement",
		schedule: { ...EMPTY_SCHEDULE, mar: true, sep: true },
	},
	{
		id: "pf-5",
		code: "200-05",
		generalDescription: "Stapler (Heavy Duty, Standard Size)",
		quantitySize: "5 units",
		estimatedBudget: "2250",
		modeOfProcurement: "Shopping (52.1)",
		schedule: { ...EMPTY_SCHEDULE, jan: true },
	},
]

const PPMP_SEED_DATA: PpmpRecord[] = [
	{
		id: "seed-ppmp-1",
		ppmpNo: "PPMP-2026-0001",
		endUserUnit: "General Services Division",
		createdById: "quanby-user-cashier",
		createdByName: "POS Cashier",
		fiscalYear: "2026",
		preparedBy: "Maria Lopez",
		preparedByDesignation: "Administrative Aide",
		submittedBy: "Ricardo Reyes",
		submittedByDesignation: "Head, General Services Division",
		status: "Consolidated",
		createdAt: new Date("2026-01-10T08:00:00").toISOString(),
		items: [
			{
				id: "si-1a",
				code: "200-01",
				generalDescription: "Bond Paper (A4, Substance 20, 500 sheets/ream)",
				quantitySize: "50 reams",
				estimatedBudget: "12500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-1b",
				code: "200-02",
				generalDescription: "Ballpen (Black, 12 pcs/box)",
				quantitySize: "20 boxes",
				estimatedBudget: "2400",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
			},
			{
				id: "si-1c",
				code: "200-03",
				generalDescription: "Stapler with Staple Wire (Heavy Duty)",
				quantitySize: "5 pieces",
				estimatedBudget: "1750",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, feb: true },
			},
			{
				id: "si-1d",
				code: "200-04",
				generalDescription: "Folder (Long, Tagboard, 50 pcs/pack)",
				quantitySize: "10 packs",
				estimatedBudget: "3500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, mar: true, sep: true },
			},
			{
				id: "si-1e",
				code: "200-05",
				generalDescription: "Binder Clip (Large, 12 pcs/box)",
				quantitySize: "15 boxes",
				estimatedBudget: "1350",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-1f",
				code: "200-06",
				generalDescription: "Correction Tape (12m)",
				quantitySize: "24 pcs",
				estimatedBudget: "1440",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, feb: true, aug: true },
			},
		],
	},
	{
		id: "seed-ppmp-2",
		ppmpNo: "PPMP-2026-0002",
		endUserUnit: "Information Technology Division",
		fiscalYear: "2026",
		preparedBy: "Maria Santos",
		preparedByDesignation: "IT Officer II",
		submittedBy: "Jose Garcia",
		submittedByDesignation: "Head, IT Division",
		status: "For City Council Approval",
		createdAt: new Date("2026-01-15T09:30:00").toISOString(),
		items: [
			{
				id: "si-2a",
				code: "300-01",
				generalDescription: 'Desktop Computer (Core i5, 16GB RAM, 512GB SSD, 24" Monitor)',
				quantitySize: "10 units",
				estimatedBudget: "450000",
				modeOfProcurement: "Competitive Bidding",
				schedule: { ...EMPTY_SCHEDULE, mar: true, apr: true, may: true },
			},
			{
				id: "si-2b",
				code: "300-02",
				generalDescription: "Uninterruptible Power Supply (1000VA)",
				quantitySize: "10 units",
				estimatedBudget: "45000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, apr: true },
			},
			{
				id: "si-2c",
				code: "300-03",
				generalDescription: "Laptop Computer (Core i7, 16GB RAM, 512GB SSD)",
				quantitySize: "5 units",
				estimatedBudget: "375000",
				modeOfProcurement: "Competitive Bidding",
				schedule: { ...EMPTY_SCHEDULE, may: true, jun: true },
			},
			{
				id: "si-2d",
				code: "300-04",
				generalDescription: "External Hard Drive (2TB USB 3.0)",
				quantitySize: "8 units",
				estimatedBudget: "24000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, jun: true },
			},
			{
				id: "si-2e",
				code: "300-05",
				generalDescription: "Network Switch (24-port Managed Gigabit)",
				quantitySize: "3 units",
				estimatedBudget: "45000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, jul: true, aug: true },
			},
		],
	},
	{
		id: "seed-ppmp-3",
		ppmpNo: "PPMP-2026-0003",
		endUserUnit: "Administrative Division",
		fiscalYear: "2026",
		preparedBy: "Pedro Reyes",
		preparedByDesignation: "Admin Officer III",
		submittedBy: "Ana Lim",
		submittedByDesignation: "Head, Administrative Division",
		status: "Consolidated",
		createdAt: new Date("2026-01-20T10:00:00").toISOString(),
		items: [
			{
				id: "si-3a",
				code: "200-10",
				generalDescription: "Laundry Detergent Powder (1kg/pack)",
				quantitySize: "50 packs",
				estimatedBudget: "4000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-3b",
				code: "200-11",
				generalDescription: "Floor Wax (Liquid, 3.5L/gallon)",
				quantitySize: "24 gallons",
				estimatedBudget: "9600",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, mar: true, sep: true },
			},
			{
				id: "si-3c",
				code: "200-12",
				generalDescription: "Toilet Bowl Cleaner (500ml)",
				quantitySize: "48 bottles",
				estimatedBudget: "3840",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, feb: true, may: true, aug: true, nov: true },
			},
			{
				id: "si-3d",
				code: "200-13",
				generalDescription: "Trash Bag (XXL, 10 pcs/pack)",
				quantitySize: "60 packs",
				estimatedBudget: "4200",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
		],
	},
	{
		id: "seed-ppmp-4",
		ppmpNo: "PPMP-2026-0004",
		endUserUnit: "Health and Safety Unit",
		fiscalYear: "2026",
		preparedBy: "Dra. Elena Villanueva",
		preparedByDesignation: "Nurse II",
		submittedBy: "Dr. Carlos Tan",
		submittedByDesignation: "Head, Health and Safety Unit",
		status: "Draft",
		createdAt: new Date("2026-02-01T08:00:00").toISOString(),
		items: [
			{
				id: "si-4a",
				code: "400-01",
				generalDescription: "Surgical Face Mask (50 pcs/box)",
				quantitySize: "30 boxes",
				estimatedBudget: "7500",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-4b",
				code: "400-02",
				generalDescription: "Alcohol 70% Isopropyl (500ml)",
				quantitySize: "48 bottles",
				estimatedBudget: "4560",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, feb: true, jun: true, oct: true },
			},
			{
				id: "si-4c",
				code: "400-03",
				generalDescription: "First Aid Kit (Complete Set)",
				quantitySize: "10 sets",
				estimatedBudget: "15000",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, jan: true },
			},
			{
				id: "si-4d",
				code: "400-04",
				generalDescription: "Digital Thermometer (Non-contact)",
				quantitySize: "5 units",
				estimatedBudget: "7500",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, mar: true },
			},
			{
				id: "si-4e",
				code: "400-05",
				generalDescription: "Disposable Nitrile Gloves (100 pcs/box)",
				quantitySize: "20 boxes",
				estimatedBudget: "5000",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
		],
	},
	{
		id: "seed-ppmp-5",
		ppmpNo: "PPMP-2026-0005",
		endUserUnit: "Finance Division",
		fiscalYear: "2026",
		preparedBy: "Roberto Cruz",
		preparedByDesignation: "Accountant III",
		submittedBy: "Atty. Lourdes Mendoza",
		submittedByDesignation: "Head, Finance Division",
		status: "Draft",
		createdAt: new Date("2026-02-05T09:00:00").toISOString(),
		items: [
			{
				id: "si-5a",
				code: "200-20",
				generalDescription: "Columnar Notebook (16 columns, 200 pages)",
				quantitySize: "12 pcs",
				estimatedBudget: "3600",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true },
			},
			{
				id: "si-5b",
				code: "200-21",
				generalDescription: "Calculator (12-digit, Desktop)",
				quantitySize: "6 units",
				estimatedBudget: "3600",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, feb: true },
			},
			{
				id: "si-5c",
				code: "200-22",
				generalDescription: "Toner Cartridge (HP 85A Compatible)",
				quantitySize: "6 pcs",
				estimatedBudget: "12000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, mar: true, sep: true },
			},
			{
				id: "si-5d",
				code: "200-23",
				generalDescription: "Record Book (500 pages)",
				quantitySize: "10 pcs",
				estimatedBudget: "4500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
			},
		],
	},
	{
		id: "seed-ppmp-6",
		ppmpNo: "PPMP-2026-0006",
		endUserUnit: "Human Resource Management Division",
		fiscalYear: "2026",
		preparedBy: "Carla Reyes",
		preparedByDesignation: "HRMO II",
		submittedBy: "Atty. Manuel Torres",
		submittedByDesignation: "Head, HRMD",
		status: "For City Council Approval",
		createdAt: new Date("2026-02-10T10:00:00").toISOString(),
		items: [
			{
				id: "si-6a",
				code: "200-30",
				generalDescription: "Expansion Folder (Long, with tab)",
				quantitySize: "100 pcs",
				estimatedBudget: "5000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
			},
			{
				id: "si-6b",
				code: "200-31",
				generalDescription: "Filing Cabinet (4-drawer, Metal)",
				quantitySize: "3 units",
				estimatedBudget: "36000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, apr: true },
			},
			{
				id: "si-6c",
				code: "200-32",
				generalDescription: "Photocopy Paper (Legal, 500 sheets/ream)",
				quantitySize: "30 reams",
				estimatedBudget: "9000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
		],
	},
	{
		id: "seed-ppmp-7",
		ppmpNo: "PPMP-2026-0007",
		endUserUnit: "Legal Division",
		fiscalYear: "2026",
		preparedBy: "Atty. Beatriz Navarro",
		preparedByDesignation: "Attorney III",
		submittedBy: "Atty. Ramon Pascual",
		submittedByDesignation: "Head, Legal Division",
		status: "Consolidated",
		createdAt: new Date("2026-02-12T08:30:00").toISOString(),
		items: [
			{
				id: "si-7a",
				code: "200-40",
				generalDescription: "Bookbinding Services (Annual Reports)",
				quantitySize: "50 copies",
				estimatedBudget: "25000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, feb: true, mar: true },
			},
			{
				id: "si-7b",
				code: "200-41",
				generalDescription: "Law Books and Codals (Updated Editions)",
				quantitySize: "10 sets",
				estimatedBudget: "50000",
				modeOfProcurement: "Direct Contracting",
				schedule: { ...EMPTY_SCHEDULE, apr: true },
			},
			{
				id: "si-7c",
				code: "200-42",
				generalDescription: "Legal Size Envelope (500 pcs/box)",
				quantitySize: "5 boxes",
				estimatedBudget: "2500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
			},
		],
	},
	{
		id: "seed-ppmp-8",
		ppmpNo: "PPMP-2026-0008",
		endUserUnit: "Planning and Policy Division",
		fiscalYear: "2026",
		preparedBy: "Grace Ong",
		preparedByDesignation: "Planning Officer III",
		submittedBy: "Dr. Ernesto Villanueva",
		submittedByDesignation: "Head, Planning and Policy",
		status: "Draft",
		createdAt: new Date("2026-02-15T09:00:00").toISOString(),
		items: [
			{
				id: "si-8a",
				code: "200-50",
				generalDescription: "Projector (3500 Lumens, HDMI)",
				quantitySize: "2 units",
				estimatedBudget: "50000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, may: true },
			},
			{
				id: "si-8b",
				code: "200-51",
				generalDescription: "Whiteboard (4ft x 6ft, Magnetic)",
				quantitySize: "3 units",
				estimatedBudget: "10500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, mar: true },
			},
			{
				id: "si-8c",
				code: "200-52",
				generalDescription: "Whiteboard Marker (Assorted, 12 pcs/box)",
				quantitySize: "10 boxes",
				estimatedBudget: "2000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-8d",
				code: "200-53",
				generalDescription: "Printer (Multifunction, LaserJet)",
				quantitySize: "2 units",
				estimatedBudget: "40000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, jun: true },
			},
		],
	},
	{
		id: "seed-ppmp-9",
		ppmpNo: "PPMP-2026-0009",
		endUserUnit: "Claims Division",
		fiscalYear: "2026",
		preparedBy: "Fernando Bautista",
		preparedByDesignation: "Insurance Specialist III",
		submittedBy: "Luisa Fernandez",
		submittedByDesignation: "Head, Claims Division",
		status: "For City Council Approval",
		createdAt: new Date("2026-02-20T10:00:00").toISOString(),
		items: [
			{
				id: "si-9a",
				code: "200-60",
				generalDescription: "Ink Cartridge (Epson L3210 Set)",
				quantitySize: "10 sets",
				estimatedBudget: "15000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, feb: true, may: true, aug: true, nov: true },
			},
			{
				id: "si-9b",
				code: "200-61",
				generalDescription: "Paper Fastener (Metal, 50 pcs/box)",
				quantitySize: "20 boxes",
				estimatedBudget: "1600",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, jul: true },
			},
			{
				id: "si-9c",
				code: "200-62",
				generalDescription: "Rubber Band (Size 18, 350g/pack)",
				quantitySize: "12 packs",
				estimatedBudget: "720",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, mar: true, sep: true },
			},
		],
	},
	{
		id: "seed-ppmp-10",
		ppmpNo: "PPMP-2026-0010",
		endUserUnit: "Underwriting Division",
		fiscalYear: "2026",
		preparedBy: "Diana Santos",
		preparedByDesignation: "Insurance Specialist IV",
		submittedBy: "Engr. Mark Reyes",
		submittedByDesignation: "Head, Underwriting Division",
		status: "Draft",
		createdAt: new Date("2026-03-01T08:00:00").toISOString(),
		items: [
			{
				id: "si-10a",
				code: "200-70",
				generalDescription: "Desk Organizer (Multi-compartment)",
				quantitySize: "10 pcs",
				estimatedBudget: "5000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, apr: true },
			},
			{
				id: "si-10b",
				code: "200-71",
				generalDescription: "USB Flash Drive (64GB)",
				quantitySize: "15 pcs",
				estimatedBudget: "4500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, feb: true },
			},
			{
				id: "si-10c",
				code: "200-72",
				generalDescription: "Mouse (Wireless, Optical)",
				quantitySize: "10 pcs",
				estimatedBudget: "5000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, mar: true },
			},
			{
				id: "si-10d",
				code: "200-73",
				generalDescription: "Keyboard (USB, Standard)",
				quantitySize: "10 pcs",
				estimatedBudget: "5000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, mar: true },
			},
		],
	},
	{
		id: "seed-ppmp-11",
		ppmpNo: "PPMP-2026-0011",
		endUserUnit: "Engineering and Facilities Unit",
		fiscalYear: "2026",
		preparedBy: "Engr. Antonio Cruz",
		preparedByDesignation: "Engineer III",
		submittedBy: "Engr. Patricia Gomez",
		submittedByDesignation: "Head, Engineering Unit",
		status: "Consolidated",
		createdAt: new Date("2026-03-05T09:00:00").toISOString(),
		items: [
			{
				id: "si-11a",
				code: "500-01",
				generalDescription: "Paint (Interior, White, 4L/gallon)",
				quantitySize: "20 gallons",
				estimatedBudget: "18000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, may: true, jun: true },
			},
			{
				id: "si-11b",
				code: "500-02",
				generalDescription: "Electrical Wire (THHN, 3.5mm², 150m/roll)",
				quantitySize: "5 rolls",
				estimatedBudget: "12500",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, jul: true },
			},
			{
				id: "si-11c",
				code: "500-03",
				generalDescription: "Plumbing Supplies (PVC Pipe, Fittings, etc.)",
				quantitySize: "1 lot",
				estimatedBudget: "15000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, aug: true, sep: true },
			},
			{
				id: "si-11d",
				code: "500-04",
				generalDescription: "Emergency Light (LED, Rechargeable)",
				quantitySize: "10 units",
				estimatedBudget: "15000",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, oct: true },
			},
		],
	},
	{
		id: "seed-ppmp-12",
		ppmpNo: "PPMP-2026-0012",
		endUserUnit: "Regional Field Office - NCR",
		fiscalYear: "2026",
		preparedBy: "Cristina Aquino",
		preparedByDesignation: "Regional Coordinator",
		submittedBy: "Dir. Roberto Santiago",
		submittedByDesignation: "Regional Director",
		status: "Draft",
		createdAt: new Date("2026-03-10T08:30:00").toISOString(),
		items: [
			{
				id: "si-12a",
				code: "200-80",
				generalDescription: "Bond Paper (A4, 500 sheets/ream)",
				quantitySize: "30 reams",
				estimatedBudget: "7500",
				modeOfProcurement: "Shopping (52.1)",
				schedule: { ...EMPTY_SCHEDULE, jan: true, apr: true, jul: true, oct: true },
			},
			{
				id: "si-12b",
				code: "200-81",
				generalDescription: "Ink Cartridge (Canon G-Series Set)",
				quantitySize: "6 sets",
				estimatedBudget: "9000",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, feb: true, jun: true, oct: true },
			},
			{
				id: "si-12c",
				code: "200-82",
				generalDescription: "Office Chair (Swivel, Mesh Back)",
				quantitySize: "5 units",
				estimatedBudget: "37500",
				modeOfProcurement: "Small Value Procurement",
				schedule: { ...EMPTY_SCHEDULE, may: true },
			},
			{
				id: "si-12d",
				code: "200-83",
				generalDescription: "Water Dispenser (Hot & Cold, Bottom Load)",
				quantitySize: "2 units",
				estimatedBudget: "14000",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, jun: true },
			},
			{
				id: "si-12e",
				code: "200-84",
				generalDescription: "Electric Fan (Stand, Industrial)",
				quantitySize: "4 units",
				estimatedBudget: "8000",
				modeOfProcurement: "Shopping (52.2)",
				schedule: { ...EMPTY_SCHEDULE, apr: true },
			},
		],
	},
]

/* ─── Page Component ─── */

export default function Page() {
	const { data: session } = authClient.useSession()
	const currentRole = extractAppRoleOrDefault(session?.user)
	const currentUserId = extractUserId(session?.user)
	const currentUserName = extractName(session?.user)
	const preparedByName = currentUserName ?? "End User"
	const canSeeAllRecords = currentRole === "super_administrator"
	const canCreateRecords = currentRole === "super_administrator"

	const {
		value: records,
		setValue: setRecords,
		isHydrating: isLoading,
	} = useGamCollectionState<PpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})

	const seededRef = useRef(false)
	const ownedSeedRef = useRef(false)
	useEffect(() => {
		if (isLoading || seededRef.current) return
		const needsReseed = records.length === 0
		const needsNormalization = records.some(
			r => String(r.status) === "For Head Approval" || r.items?.some(i => !i.schedule)
		)
		if (needsReseed) {
			seededRef.current = true
			setRecords(PPMP_SEED_DATA.map(normalizePpmpRecord))
			return
		}
		if (needsNormalization) {
			seededRef.current = true
			setRecords(prev => prev.map(normalizePpmpRecord))
		}
	}, [isLoading, records, setRecords])

	const [statusFilter, setStatusFilter] = useState<PpmpStatus>("Consolidated")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<PpmpItem[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)

	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editId, setEditId] = useState<string | null>(null)
	const [editBasicForm, setEditBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [editItems, setEditItems] = useState<PpmpItem[]>([])
	const [editItemDraft, setEditItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [editError, setEditError] = useState<string | null>(null)
	const [editActiveTab, setEditActiveTab] = useState("basic")

	const [viewRecord, setViewRecord] = useState<PpmpRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)

	useEffect(() => {
		setBasicForm(prev => ({ ...prev, preparedBy: preparedByName }))
	}, [preparedByName])

	const visibleRecords = useMemo(() => {
		if (canSeeAllRecords) return records
		return records.filter(record => {
			if (currentUserId && record.createdById === currentUserId) return true
			if (currentUserName && record.createdByName === currentUserName) return true
			return currentUserName ? record.preparedBy === currentUserName : false
		})
	}, [canSeeAllRecords, currentUserId, currentUserName, records])

	useEffect(() => {
		if (
			isLoading ||
			ownedSeedRef.current ||
			canSeeAllRecords ||
			!canCreateRecords ||
			!currentUserName ||
			visibleRecords.length > 0
		) {
			return
		}

		const ownerKey = currentUserId ?? slugifyName(currentUserName)
		const ownedSeedId = `seed-ppmp-owned-${ownerKey}`
		if (records.some(record => record.id === ownedSeedId)) return

		ownedSeedRef.current = true
		setRecords(prev => [
			...prev,
			{
				id: ownedSeedId,
				ppmpNo: `PPMP-${CURRENT_YEAR}-0999`,
				endUserUnit: "General Services Division",
				fiscalYear: String(CURRENT_YEAR),
				createdById: currentUserId,
				createdByName: currentUserName,
				preparedBy: currentUserName,
				preparedByDesignation: "Administrative Aide",
				submittedBy: "Ricardo Reyes",
				submittedByDesignation: "Head, General Services Division",
				status: "Consolidated",
				items: PREFILL_PPMP_ITEMS.map((item, index) => ({
					...item,
					id: `${ownedSeedId}-item-${index + 1}`,
					schedule: { ...item.schedule },
				})),
				createdAt: new Date(`${CURRENT_YEAR}-01-10T08:00:00`).toISOString(),
			},
		])
	}, [
		canCreateRecords,
		canSeeAllRecords,
		currentUserId,
		currentUserName,
		isLoading,
		records,
		setRecords,
		visibleRecords.length,
	])

	const metrics = useMemo(
		() => ({
			total: visibleRecords.length,
			draft: visibleRecords.filter(r => r.status === "Draft").length,
			forCityCouncilApproval: visibleRecords.filter(r => r.status === "For City Council Approval")
				.length,
			consolidated: visibleRecords.filter(r => r.status === "Consolidated").length,
		}),
		[visibleRecords]
	)

	const filteredRecords = useMemo(() => {
		return visibleRecords.filter(r => {
			const matchStatus = r.status === statusFilter
			const text = `${r.ppmpNo} ${r.endUserUnit}`.toLowerCase()
			const matchSearch = search.trim().length === 0 || text.includes(search.toLowerCase())
			return matchStatus && matchSearch
		})
	}, [visibleRecords, statusFilter, search])

	const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize))
	const paginatedRecords = useMemo(() => {
		const start = (page - 1) * pageSize
		return filteredRecords.slice(start, start + pageSize)
	}, [filteredRecords, page, pageSize])

	useEffect(() => {
		if (page > totalPages) setPage(totalPages)
	}, [page, totalPages])

	const totalBudget = useMemo(
		() => items.reduce((sum, i) => sum + Number(i.estimatedBudget), 0),
		[items]
	)
	const editTotalBudget = useMemo(
		() => editItems.reduce((sum, i) => sum + Number(i.estimatedBudget), 0),
		[editItems]
	)

	function openCreateModal() {
		setBasicForm({
			endUserUnit: "General Services Division",
			fiscalYear: String(CURRENT_YEAR),
			preparedBy: preparedByName,
			preparedByDesignation: "PMO III",
			submittedBy: "Ricardo Reyes",
			submittedByDesignation: "Head, General Services Division",
		})
		setItems(PREFILL_PPMP_ITEMS.map(i => ({ ...i, schedule: { ...i.schedule } })))
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({
			endUserUnit: "General Services Division",
			fiscalYear: String(CURRENT_YEAR),
			preparedBy: preparedByName,
			preparedByDesignation: "PMO III",
			submittedBy: "Ricardo Reyes",
			submittedByDesignation: "Head, General Services Division",
		})
		setItems(PREFILL_PPMP_ITEMS.map(i => ({ ...i, schedule: { ...i.schedule } })))
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	function addItem() {
		setFormError(null)
		if (itemDraft.generalDescription.trim().length === 0) {
			setFormError("General Description is required.")
			return
		}
		const budget = Number(itemDraft.estimatedBudget)
		if (!Number.isFinite(budget) || budget < 0) {
			setFormError("Estimated Budget must be a valid non-negative number.")
			return
		}
		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				code: itemDraft.code.trim(),
				generalDescription: itemDraft.generalDescription.trim(),
				quantitySize: itemDraft.quantitySize.trim(),
				estimatedBudget: itemDraft.estimatedBudget,
				modeOfProcurement: itemDraft.modeOfProcurement,
				schedule: { ...itemDraft.schedule },
			},
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(i => i.id !== id))
	}

	async function createPpmp() {
		setFormError(null)
		if (basicForm.endUserUnit.trim().length === 0) {
			setFormError("End-User/Unit is required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one item before saving.")
			setActiveTab("items")
			return false
		}
		setIsSaving(true)
		try {
			const newRecord: PpmpRecord = {
				id: crypto.randomUUID(),
				ppmpNo: generatePpmpNo(basicForm.fiscalYear),
				endUserUnit: basicForm.endUserUnit.trim(),
				fiscalYear: basicForm.fiscalYear,
				createdById: currentUserId,
				createdByName: currentUserName,
				preparedBy: preparedByName,
				preparedByDesignation: basicForm.preparedByDesignation.trim(),
				submittedBy: basicForm.submittedBy.trim(),
				submittedByDesignation: basicForm.submittedByDesignation.trim(),
				status: "Draft",
				items,
				createdAt: new Date().toISOString(),
			}
			setRecords(prev => [...prev, newRecord])
			return true
		} finally {
			setIsSaving(false)
		}
	}

	function openEditModal(record: PpmpRecord) {
		setEditId(record.id)
		setEditBasicForm({
			endUserUnit: record.endUserUnit,
			fiscalYear: record.fiscalYear,
			preparedBy: record.preparedBy,
			preparedByDesignation: record.preparedByDesignation,
			submittedBy: record.submittedBy,
			submittedByDesignation: record.submittedByDesignation,
		})
		setEditItems(record.items)
		setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
		setEditError(null)
		setEditActiveTab("basic")
		setIsEditOpen(true)
	}

	function addEditItem() {
		setEditError(null)
		if (editItemDraft.generalDescription.trim().length === 0) {
			setEditError("General Description is required.")
			return
		}
		const budget = Number(editItemDraft.estimatedBudget)
		if (!Number.isFinite(budget) || budget < 0) {
			setEditError("Estimated Budget must be a valid non-negative number.")
			return
		}
		setEditItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				code: editItemDraft.code.trim(),
				generalDescription: editItemDraft.generalDescription.trim(),
				quantitySize: editItemDraft.quantitySize.trim(),
				estimatedBudget: editItemDraft.estimatedBudget,
				modeOfProcurement: editItemDraft.modeOfProcurement,
				schedule: { ...editItemDraft.schedule },
			},
		])
		setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	async function saveEditedPpmp() {
		if (!editId) return
		setEditError(null)
		if (editBasicForm.endUserUnit.trim().length === 0) {
			setEditError("End-User/Unit is required.")
			setEditActiveTab("basic")
			return
		}
		if (editItems.length === 0) {
			setEditError("Add at least one item.")
			setEditActiveTab("items")
			return
		}
		setRecords(prev =>
			prev.map(r =>
				r.id === editId
					? {
							...r,
							endUserUnit: editBasicForm.endUserUnit.trim(),
							fiscalYear: editBasicForm.fiscalYear,
							preparedByDesignation: editBasicForm.preparedByDesignation.trim(),
							submittedBy: editBasicForm.submittedBy.trim(),
							submittedByDesignation: editBasicForm.submittedByDesignation.trim(),
							items: editItems,
						}
					: r
			)
		)
		setIsEditOpen(false)
	}

	function submitRecord(id: string) {
		setRecords(prev =>
			prev.map(r => (r.id === id ? { ...r, status: "For City Council Approval" } : r))
		)
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(r => r.id !== id))
	}

	/* ─── Sub-components ─── */

	const headerContent = canCreateRecords ? (
		<ModuleHeaderActions
			createLabel="Create PPMP"
			onCreate={openCreateModal}
			storyTitle="PPMP User Stories"
			story="As an End User, I want to create and manage Project Procurement Management Plans (PPMP) so that procurement needs are planned and submitted for City Council approval."
			regulatoryBasis="RA 9184 and its IRR — agencies are required to prepare PPMP as basis for the Annual Procurement Plan."
			acceptanceChecks={[
				"End user can create PPMP with end-user/unit, fiscal year, PAP items with monthly schedule.",
				"Status workflow: Draft → For City Council Approval → Consolidated.",
				"Metric cards show totals per status.",
				"Table is searchable and paginable.",
			]}
		/>
	) : (
		<div className="flex flex-wrap items-center justify-end gap-2 md:gap-2.5">
			<UserStoryModal
				title="PPMP User Stories"
				story="As a Procurement Officer, I want to review PPMP submissions from all departments so that I can consolidate procurement requirements and prepare the APP."
				regulatoryBasis="RA 9184 and its IRR — agencies are required to prepare PPMP as basis for the Annual Procurement Plan."
				acceptanceChecks={[
					"Procurement officer can view PPMP submissions from all departments.",
					"Department end users only see their own PPMP records.",
					"Draft management remains limited to the record owner.",
				]}
			/>
			<Button type="button" variant="outline" disabled>
				Viewing All Department PPMP
			</Button>
		</div>
	)

	function ScheduleCheckboxes({
		value,
		onChange,
	}: {
		value: MonthSchedule
		onChange: (s: MonthSchedule) => void
	}) {
		return (
			<div className="flex flex-wrap gap-1.5">
				{MONTHS.map(m => (
					<label key={m.key} className="flex cursor-pointer items-center gap-0.5 text-[10px]">
						<input
							type="checkbox"
							checked={value[m.key]}
							onChange={() => onChange({ ...value, [m.key]: !value[m.key] })}
							className="size-3 rounded"
						/>
						{m.label}
					</label>
				))}
			</div>
		)
	}

	function PpmpForm({
		form,
		setForm,
		itemsList,
		draft,
		setDraft,
		onAddItem,
		onRemoveItem,
		error,
		tabValue,
		onTabChange,
	}: {
		form: typeof EMPTY_BASIC_FORM
		setForm: React.Dispatch<React.SetStateAction<typeof EMPTY_BASIC_FORM>>
		itemsList: PpmpItem[]
		draft: typeof EMPTY_ITEM_DRAFT
		setDraft: React.Dispatch<React.SetStateAction<typeof EMPTY_ITEM_DRAFT>>
		onAddItem: () => void
		onRemoveItem: (id: string) => void
		error: string | null
		tabValue: string
		onTabChange: (v: string) => void
	}) {
		return (
			<Tabs value={tabValue} onValueChange={onTabChange}>
				<TabsList className="grid w-full grid-cols-2">
					<TabsTrigger value="basic">Basic Info</TabsTrigger>
					<TabsTrigger value="items">Items (PAPs)</TabsTrigger>
				</TabsList>

				<TabsContent value="basic" className="mt-4 space-y-3">
					<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4">
						<p className="text-muted-foreground text-xs font-medium">PPMP Number</p>
						<p className="text-sm text-slate-600 italic">Auto-generated on save</p>
					</div>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs font-medium">
							END-USER / UNIT *
						</label>
						<input
							value={form.endUserUnit}
							onChange={e => setForm(p => ({ ...p, endUserUnit: e.target.value }))}
							placeholder="e.g. General Services Division"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs font-medium">
							Fiscal Year
						</label>
						<select
							value={form.fiscalYear}
							onChange={e => setForm(p => ({ ...p, fiscalYear: e.target.value }))}
							className="w-full rounded-md border px-3 py-2 text-sm"
						>
							{FISCAL_YEARS.map(y => (
								<option key={y}>{y}</option>
							))}
						</select>
					</div>
					<p className="text-muted-foreground pt-2 text-xs font-semibold">Prepared By</p>
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={form.preparedBy}
							readOnly
							className="bg-muted w-full rounded-md border px-3 py-2 text-sm"
							placeholder="Name (auto)"
						/>
						<input
							value={form.preparedByDesignation}
							onChange={e => setForm(p => ({ ...p, preparedByDesignation: e.target.value }))}
							placeholder="Designation (e.g. PMO III)"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<p className="text-muted-foreground pt-2 text-xs font-semibold">
						Submitted By (Division Head)
					</p>
					<div className="grid gap-2 md:grid-cols-2">
						<input
							value={form.submittedBy}
							onChange={e => setForm(p => ({ ...p, submittedBy: e.target.value }))}
							placeholder="Name"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<input
							value={form.submittedByDesignation}
							onChange={e => setForm(p => ({ ...p, submittedByDesignation: e.target.value }))}
							placeholder="Designation (e.g. Division Head)"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					{error && tabValue === "basic" && <p className="text-sm text-rose-600">{error}</p>}
				</TabsContent>

				<TabsContent value="items" className="mt-4 space-y-3">
					<p className="text-muted-foreground text-xs font-semibold">
						Projects, Programs and Activities (PAPs) — Charged to GAA
					</p>
					<div className="overflow-x-auto rounded-md border">
						<table className="min-w-full border-collapse text-xs">
							<thead className="bg-gray-50">
								<tr>
									<th className="border p-2 text-left">Code</th>
									<th className="border p-2 text-left">General Description</th>
									<th className="border p-2 text-left">Qty/Size</th>
									<th className="border p-2 text-right">Est. Budget</th>
									<th className="border p-2 text-left">Mode of Procurement</th>
									<th className="border p-2 text-left">Schedule</th>
									<th className="border p-2">Action</th>
								</tr>
							</thead>
							<tbody>
								{itemsList.map(item => (
									<tr key={item.id}>
										<td className="border p-2">{item.code}</td>
										<td className="border p-2">{item.generalDescription}</td>
										<td className="border p-2">{item.quantitySize}</td>
										<td className="border p-2 text-right">
											{formatCurrency(Number(item.estimatedBudget))}
										</td>
										<td className="border p-2 text-xs">{item.modeOfProcurement}</td>
										<td className="border p-2 text-xs">{scheduleLabel(item.schedule)}</td>
										<td className="border p-2 text-center">
											<button
												onClick={() => onRemoveItem(item.id)}
												className="rounded border px-2 py-1 text-xs"
											>
												Remove
											</button>
										</td>
									</tr>
								))}
								{itemsList.length === 0 && (
									<tr>
										<td className="text-muted-foreground border p-3 text-center" colSpan={7}>
											No items added yet.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
					<div className="bg-muted space-y-2 rounded-md border p-3">
						<p className="text-xs font-semibold">Add Item</p>
						<div className="grid gap-2 md:grid-cols-4">
							<input
								value={draft.code}
								onChange={e => setDraft(p => ({ ...p, code: e.target.value }))}
								placeholder="Code (PAP)"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								value={draft.generalDescription}
								onChange={e => setDraft(p => ({ ...p, generalDescription: e.target.value }))}
								placeholder="General Description *"
								className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							/>
							<input
								value={draft.quantitySize}
								onChange={e => setDraft(p => ({ ...p, quantitySize: e.target.value }))}
								placeholder="Qty/Size (e.g. 20 reams)"
								className="rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div className="grid gap-2 md:grid-cols-2">
							<input
								type="number"
								min={0}
								value={draft.estimatedBudget}
								onChange={e => setDraft(p => ({ ...p, estimatedBudget: e.target.value }))}
								placeholder="Estimated Budget"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<select
								value={draft.modeOfProcurement}
								onChange={e => setDraft(p => ({ ...p, modeOfProcurement: e.target.value }))}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								{PROCUREMENT_MODES.map(m => (
									<option key={m}>{m}</option>
								))}
							</select>
						</div>
						<div>
							<p className="text-muted-foreground mb-1 text-xs">
								Schedule / Milestone of Activities
							</p>
							<ScheduleCheckboxes
								value={draft.schedule}
								onChange={s => setDraft(p => ({ ...p, schedule: s }))}
							/>
						</div>
						<button
							onClick={onAddItem}
							className="bg-primary rounded-md px-3 py-2 text-sm text-white"
						>
							Add Item
						</button>
					</div>
					{error && tabValue === "items" && <p className="text-sm text-rose-600">{error}</p>}
				</TabsContent>
			</Tabs>
		)
	}

	function PpmpPreview({
		form,
		itemsList,
		budget,
	}: {
		form: typeof EMPTY_BASIC_FORM
		itemsList: PpmpItem[]
		budget: number
	}) {
		const inflation = budget * 0.1
		const contingency = budget * 0.1
		const totalEstimated = budget + inflation + contingency

		return (
			<div className="bg-background rounded-md border p-6 text-xs">
				<h4 className="mb-1 text-center text-lg font-bold tracking-wide">
					PROJECT PROCUREMENT MANAGEMENT PLAN (PPMP)
				</h4>
				<p className="text-muted-foreground mb-4 text-center text-[11px]">FY {form.fiscalYear}</p>
				<p className="mb-1">
					<span className="font-semibold">END-USER/UNIT:</span> {form.endUserUnit || "___"}
				</p>
				<p className="text-muted-foreground mb-3 italic">Charged to GAA</p>
				<p className="mb-2 font-semibold">Projects, Programs and Activities (PAPs)</p>
				<div className="overflow-x-auto">
					<table className="mb-2 min-w-full border-collapse">
						<thead>
							<tr>
								<th className="border p-1.5 text-left" rowSpan={2}>
									CODE
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									GENERAL DESCRIPTION
								</th>
								<th className="border p-1.5 text-center" rowSpan={2}>
									QUANTITY/
									<br />
									SIZE
								</th>
								<th className="border p-1.5 text-right" rowSpan={2}>
									ESTIMATED
									<br />
									BUDGET
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Mode of
									<br />
									Procurement
								</th>
								<th className="border p-1.5 text-center" colSpan={12}>
									SCHEDULE/MILESTONE OF ACTIVITIES
								</th>
							</tr>
							<tr>
								{MONTHS.map(m => (
									<th key={m.key} className="border p-1 text-center">
										{m.label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{itemsList.map(item => (
								<tr key={`prev-${item.id}`}>
									<td className="border p-1.5">{item.code}</td>
									<td className="border p-1.5">{item.generalDescription}</td>
									<td className="border p-1.5 text-center">{item.quantitySize}</td>
									<td className="border p-1.5 text-right">
										{formatCurrency(Number(item.estimatedBudget))}
									</td>
									<td className="border p-1.5 text-xs">{item.modeOfProcurement}</td>
									{MONTHS.map(m => (
										<td key={m.key} className="border p-1 text-center">
											{safeSchedule(item.schedule)[m.key] ? "✓" : ""}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<div className="mt-2 space-y-1 text-right">
					<p>
						<span className="font-semibold">TOTAL BUDGET:</span> {formatCurrency(budget)}
					</p>
					<p>+ 10% Provision for Inflation: {formatCurrency(inflation)}</p>
					<p>+ 10% Contingency: {formatCurrency(contingency)}</p>
					<p className="font-bold">TOTAL ESTIMATED BUDGET: {formatCurrency(totalEstimated)}</p>
				</div>
				<p className="text-muted-foreground mt-3 text-[10px] italic">
					NOTE: Technical Specifications for each Item/Project being proposed shall be submitted as
					part of the PPMP
				</p>
				<table className="mt-4 min-w-full border-collapse">
					<tbody>
						<tr>
							<td className="border p-3" style={{ width: "50%" }}>
								<p className="font-semibold">Prepared By:</p>
								<p className="mt-4 text-center font-semibold">{form.preparedBy || "___"}</p>
								<p className="text-muted-foreground text-center">
									{form.preparedByDesignation || "End-user"}
								</p>
							</td>
							<td className="border p-3">
								<p className="font-semibold">Submitted By:</p>
								<p className="mt-4 text-center font-semibold">{form.submittedBy || "___"}</p>
								<p className="text-muted-foreground text-center">
									{form.submittedByDesignation || "Division Head"}
								</p>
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
				title="Budget Planning"
				description="Create and submit department budget planning records for City Council approval."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Budget Planning"
			description="Create and submit department budget planning records for City Council approval."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total PPMP"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For City Council Approval"
						value={metrics.forCityCouncilApproval}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Consolidated"
						value={metrics.consolidated}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as PpmpStatus)}
							items={[
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{
									value: "For City Council Approval",
									label: "For City Council Approval",
									count: metrics.forCityCouncilApproval,
								},
								{ value: "Consolidated", label: "Consolidated", count: metrics.consolidated },
							]}
						/>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search PPMP number, end-user unit"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<div className="mt-4 overflow-x-auto">
						<table className="min-w-full divide-y divide-gray-200 text-sm">
							<thead className="bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">PPMP No.</th>
									<th className="px-3 py-2 text-left">End-User / Unit</th>
									<th className="px-3 py-2 text-left">Fiscal Year</th>
									<th className="px-3 py-2 text-right">Items</th>
									<th className="px-3 py-2 text-right">Total Budget</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.ppmpNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="px-3 py-2">{record.endUserUnit}</td>
										<td className="px-3 py-2">{record.fiscalYear}</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(
												record.items.reduce((sum, i) => sum + Number(i.estimatedBudget), 0)
											)}
										</td>
										<td className="px-3 py-2">
											<span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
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
												onEdit={
													canCreateRecords &&
													record.status === "Draft" &&
													((currentUserId && record.createdById === currentUserId) ||
														(!record.createdById &&
															currentUserName &&
															record.preparedBy === currentUserName))
														? openEditModal
														: undefined
												}
												onDelete={
													canCreateRecords &&
													record.status === "Draft" &&
													((currentUserId && record.createdById === currentUserId) ||
														(!record.createdById &&
															currentUserName &&
															record.preparedBy === currentUserName))
														? r => deleteRecord(r.id)
														: undefined
												}
												customActions={
													canCreateRecords &&
													record.status === "Draft" &&
													((currentUserId && record.createdById === currentUserId) ||
														(!record.createdById &&
															currentUserName &&
															record.preparedBy === currentUserName))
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
											No PPMP records found.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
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
				title="Create PPMP"
				description="Fill in basic info and items (PAPs), then review the live document preview."
				createLabel="Create PPMP"
				onReset={resetCreateForm}
				error={formError}
				loading={isSaving}
				onCreate={async () => {
					const ok = await createPpmp()
					if (ok) setIsCreateOpen(false)
				}}
				form={
					<PpmpForm
						form={basicForm}
						setForm={setBasicForm}
						itemsList={items}
						draft={itemDraft}
						setDraft={setItemDraft}
						onAddItem={addItem}
						onRemoveItem={removeItem}
						error={formError}
						tabValue={activeTab}
						onTabChange={setActiveTab}
					/>
				}
				preview={<PpmpPreview form={basicForm} itemsList={items} budget={totalBudget} />}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit PPMP"
				description="Update details and save changes."
				createLabel="Save Changes"
				onReset={() => {
					setEditBasicForm({ ...EMPTY_BASIC_FORM, preparedBy: preparedByName })
					setEditItems([])
					setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
					setEditActiveTab("basic")
				}}
				error={editError}
				onCreate={async () => {
					await saveEditedPpmp()
				}}
				form={
					<PpmpForm
						form={editBasicForm}
						setForm={setEditBasicForm}
						itemsList={editItems}
						draft={editItemDraft}
						setDraft={setEditItemDraft}
						onAddItem={addEditItem}
						onRemoveItem={id => setEditItems(prev => prev.filter(i => i.id !== id))}
						error={editError}
						tabValue={editActiveTab}
						onTabChange={setEditActiveTab}
					/>
				}
				preview={
					<PpmpPreview form={editBasicForm} itemsList={editItems} budget={editTotalBudget} />
				}
			/>

			{viewRecord && (
				<CreateRecordModal
					open={isViewOpen}
					onOpenChange={setIsViewOpen}
					title="View PPMP"
					description={`Viewing ${viewRecord.ppmpNo}`}
					createLabel="Close"
					viewMode
					showActions={false}
					onCreate={() => setIsViewOpen(false)}
					form={<div />}
					preview={
						<PpmpPreview
							form={{
								endUserUnit: viewRecord.endUserUnit,
								fiscalYear: viewRecord.fiscalYear,
								preparedBy: viewRecord.preparedBy,
								preparedByDesignation: viewRecord.preparedByDesignation,
								submittedBy: viewRecord.submittedBy,
								submittedByDesignation: viewRecord.submittedByDesignation,
							}}
							itemsList={viewRecord.items}
							budget={viewRecord.items.reduce((sum, i) => sum + Number(i.estimatedBudget), 0)}
						/>
					}
				/>
			)}
		</PsmsModulePage>
	)
}
