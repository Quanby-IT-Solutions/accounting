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
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs"
import { authClient } from "@/services/better-auth/auth-client"
import { CreateRecordModal } from "@/features/gam/components/create-record-modal"
import { ModuleHeaderActions } from "@/features/gam/components/module-header-actions"
import { ModuleLoadingSkeleton } from "@/features/gam/components/module-loading-skeleton"
import { ModuleMetricCard, ModulePagination } from "@/features/gam/components/module-primitives"
import { useGamCollectionState } from "@/features/gam/components/use-gam-collection-state"

/* ─── Types matching APP 2025 Excel format ─── */

type AppStatus = "Draft" | "For Review" | "Approved"

type MonthSchedule = {
	jan?: boolean
	feb?: boolean
	mar?: boolean
	apr?: boolean
	may?: boolean
	jun?: boolean
	jul?: boolean
	aug?: boolean
	sep?: boolean
	oct?: boolean
	nov?: boolean
	dec?: boolean
}

type PpmpItem = {
	id: string
	code: string
	generalDescription: string
	quantitySize: string
	estimatedBudget: string
	modeOfProcurement: string
	schedule?: MonthSchedule
}

type PpmpRecord = {
	id: string
	ppmpNo: string
	endUserUnit: string
	fiscalYear: string
	preparedBy: string
	submittedBy: string
	status: "Draft" | "For City Council Approval" | "Consolidated"
	items: PpmpItem[]
	createdAt: string
}

type AppItem = {
	id: string
	code: string
	ppmpReferenceNo?: string
	procurementProject: string
	pmoEndUser: string
	isEarlyProcurement: string
	modeOfProcurement: string
	adsPostingDate: string
	subOpenBidsDate: string
	noticeOfAwardDate: string
	contractSigningDate: string
	sourceOfFunds: string
	estimatedBudgetMooe: string
	estimatedBudgetCo: string
	remarks: string
}

type AppRecord = {
	id: string
	appNo: string
	agencyName: string
	fiscalYear: string
	preparedBy: string
	recommendedBy: string
	approvedBy: string
	status: AppStatus
	items: AppItem[]
	createdAt: string
}

/* ─── Constants from APP Excel dropdowns ─── */

const PROCUREMENT_MODES = [
	"Competitive Bidding",
	"Limited Source Bidding",
	"Competitive Dialogue",
	"Unsolicited Offer with Bid Matching",
	"Direct Contracting",
	"Direct Acquisition",
	"Repeat Order",
	"Small Value Procurement",
	"Negotiated Procurement - Two Failed Bidding",
	"Negotiated Procurement - Emergency Cases",
	"Negotiated Procurement - Take Over of Contracts",
	"Negotiated Procurement - Adjacent or Contiguous",
	"Negotiated Procurement - Agency-to-Agency",
	"Negotiated Procurement - Scientific, Scholarly or Artistic Work",
	"Negotiated Procurement - Highly Technical Consultants",
	"Negotiated Procurement - Defense Cooperation Agreements",
	"Negotiated Procurement - Lease of Real Property and Venue",
	"Negotiated Procurement - NGO Participation",
	"Negotiated Procurement - Community Participation",
	"Negotiated Procurement - UN Agencies / Intl Organizations",
	"Negotiated Procurement - Direct Retail Purchase of Petroleum",
	"Direct Sales",
	"Direct Procurement for Science, Technology, and Innovation",
]

const SOURCE_OF_FUNDS = [
	"GoP - Current Budget Year",
	"GoP - Continuing Fund",
	"Foreign",
	"Special Purpose Fund",
	"Corporate Budget",
	"Income",
	"Others",
]

const MONTH_LABELS = [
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

const CURRENT_YEAR = new Date().getFullYear()
const FISCAL_YEARS = [String(CURRENT_YEAR - 1), String(CURRENT_YEAR), String(CURRENT_YEAR + 1)]
const DEFAULT_AGENCY_NAME = "Quanby"
const DEFAULT_RECOMMENDED_BY = "Atty. Jose Garcia"
const DEFAULT_APPROVED_BY = "Dir. Roberto Cruz"

const EMPTY_BASIC_FORM = {
	agencyName: DEFAULT_AGENCY_NAME,
	fiscalYear: String(CURRENT_YEAR),
	preparedBy: "",
	recommendedBy: "",
	approvedBy: "",
}

const EMPTY_ITEM_DRAFT = {
	code: "",
	procurementProject: "",
	pmoEndUser: "",
	isEarlyProcurement: "No",
	modeOfProcurement: "Competitive Bidding",
	adsPostingDate: "",
	subOpenBidsDate: "",
	noticeOfAwardDate: "",
	contractSigningDate: "",
	sourceOfFunds: "GoP - Current Budget Year",
	estimatedBudgetMooe: "0",
	estimatedBudgetCo: "0",
	remarks: "",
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

function itemTotal(item: AppItem) {
	return (Number(item.estimatedBudgetMooe) || 0) + (Number(item.estimatedBudgetCo) || 0)
}

function getAnnualBudgetNo(fiscalYear: string) {
	return `APP-${fiscalYear}-0001`
}

function statusRank(status: AppStatus) {
	if (status === "Approved") return 3
	if (status === "For Review") return 2
	return 1
}

function buildScheduleMilestones(schedule?: MonthSchedule) {
	const labels = MONTH_LABELS.filter(({ key }) => Boolean(schedule?.[key])).map(
		({ label }) => label
	)
	const adsPostingDate = labels[0] ?? "TBD"
	const subOpenBidsDate = labels[1] ?? adsPostingDate
	const noticeOfAwardDate = labels[2] ?? subOpenBidsDate
	const contractSigningDate = labels[3] ?? noticeOfAwardDate
	return {
		adsPostingDate,
		subOpenBidsDate,
		noticeOfAwardDate,
		contractSigningDate,
	}
}

function mapPpmpRecordToAppItems(record: PpmpRecord): AppItem[] {
	return record.items.map(item => {
		const milestones = buildScheduleMilestones(item.schedule)
		return {
			id: `${record.id}-${item.id}`,
			code: item.code,
			ppmpReferenceNo: record.ppmpNo,
			procurementProject: `${item.generalDescription} (${record.endUserUnit})`,
			pmoEndUser: record.endUserUnit,
			isEarlyProcurement: "No",
			modeOfProcurement: item.modeOfProcurement,
			adsPostingDate: milestones.adsPostingDate,
			subOpenBidsDate: milestones.subOpenBidsDate,
			noticeOfAwardDate: milestones.noticeOfAwardDate,
			contractSigningDate: milestones.contractSigningDate,
			sourceOfFunds: "GoP - Current Budget Year",
			estimatedBudgetMooe: item.estimatedBudget,
			estimatedBudgetCo: "0",
			remarks: `Consolidated from ${record.ppmpNo}`,
		}
	})
}

function dedupeAppItems(items: AppItem[]) {
	const seen = new Set<string>()
	return items.filter(item => {
		const key = item.ppmpReferenceNo
			? `${item.ppmpReferenceNo}:${item.code}:${item.pmoEndUser}`
			: `manual:${item.id}`
		if (seen.has(key)) return false
		seen.add(key)
		return true
	})
}

function buildAnnualBudgetTemplateItems(ppmpRecords: PpmpRecord[], fiscalYear: string) {
	const consolidatedRecords = ppmpRecords.filter(
		record => record.fiscalYear === fiscalYear && record.status === "Consolidated"
	)
	if (consolidatedRecords.length === 0) {
		return PREFILL_APP_ITEMS.map(item => ({ ...item }))
	}
	return consolidatedRecords.flatMap(record => mapPpmpRecordToAppItems(record))
}

function normalizeAnnualBudgetRecords(
	existingRecords: AppRecord[],
	ppmpRecords: PpmpRecord[],
	preparedByName: string
) {
	const consolidatedPpmps = ppmpRecords.filter(record => record.status === "Consolidated")
	const recordsByYear = new Map<string, AppRecord[]>()
	for (const record of existingRecords) {
		const yearRecords = recordsByYear.get(record.fiscalYear) ?? []
		yearRecords.push(record)
		recordsByYear.set(record.fiscalYear, yearRecords)
	}
	const years = new Set<string>([
		...existingRecords.map(record => record.fiscalYear),
		...consolidatedPpmps.map(record => record.fiscalYear),
	])

	return Array.from(years)
		.sort((left, right) => Number(right) - Number(left))
		.map(fiscalYear => {
			const yearRecords = recordsByYear.get(fiscalYear) ?? []
			const baseRecord = [...yearRecords].sort((left, right) => {
				const rankDelta = statusRank(right.status) - statusRank(left.status)
				if (rankDelta !== 0) return rankDelta
				return new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
			})[0]
			const consolidatedRefs = new Set(
				consolidatedPpmps
					.filter(record => record.fiscalYear === fiscalYear)
					.map(record => record.ppmpNo)
			)
			const generatedItems = consolidatedPpmps
				.filter(record => record.fiscalYear === fiscalYear)
				.flatMap(record => mapPpmpRecordToAppItems(record))
			const manualItems = yearRecords
				.flatMap(record => record.items)
				.filter(item => !item.ppmpReferenceNo || !consolidatedRefs.has(item.ppmpReferenceNo))
				.map(item => ({ ...item }))
			return {
				id: baseRecord?.id ?? `annual-budget-${fiscalYear}`,
				appNo: getAnnualBudgetNo(fiscalYear),
				agencyName: baseRecord?.agencyName ?? DEFAULT_AGENCY_NAME,
				fiscalYear,
				preparedBy: baseRecord?.preparedBy || preparedByName,
				recommendedBy: baseRecord?.recommendedBy || DEFAULT_RECOMMENDED_BY,
				approvedBy: baseRecord?.approvedBy || DEFAULT_APPROVED_BY,
				status: baseRecord?.status ?? (generatedItems.length > 0 ? "Approved" : "Draft"),
				items: dedupeAppItems([...generatedItems, ...manualItems]),
				createdAt: baseRecord?.createdAt ?? new Date(`${fiscalYear}-01-05T08:00:00`).toISOString(),
			}
		})
}

/* ─── Seed data ─── */

const PREFILL_APP_ITEMS: AppItem[] = [
	{
		id: "pf-1",
		code: "200-01",
		procurementProject: "Common-Use Office Supplies (Quarterly Procurement)",
		pmoEndUser: "General Services Division",
		isEarlyProcurement: "No",
		modeOfProcurement: "Small Value Procurement",
		adsPostingDate: "Jan 2026",
		subOpenBidsDate: "Jan 2026",
		noticeOfAwardDate: "Feb 2026",
		contractSigningDate: "Feb 2026",
		sourceOfFunds: "GoP - Current Budget Year",
		estimatedBudgetMooe: "65000",
		estimatedBudgetCo: "0",
		remarks: "Quarterly procurement of common-use supplies via PS-DBM",
	},
	{
		id: "pf-2",
		code: "200-02",
		procurementProject: "Janitorial Supplies and Cleaning Materials",
		pmoEndUser: "Administrative Division",
		isEarlyProcurement: "No",
		modeOfProcurement: "Small Value Procurement",
		adsPostingDate: "Feb 2026",
		subOpenBidsDate: "Feb 2026",
		noticeOfAwardDate: "Mar 2026",
		contractSigningDate: "Mar 2026",
		sourceOfFunds: "GoP - Current Budget Year",
		estimatedBudgetMooe: "32000",
		estimatedBudgetCo: "0",
		remarks: "Semi-annual procurement of janitorial supplies",
	},
	{
		id: "pf-3",
		code: "300-01",
		procurementProject: "Desktop Computers and Peripherals",
		pmoEndUser: "IT Division",
		isEarlyProcurement: "Yes",
		modeOfProcurement: "Competitive Bidding",
		adsPostingDate: "Mar 2026",
		subOpenBidsDate: "Apr 2026",
		noticeOfAwardDate: "May 2026",
		contractSigningDate: "Jun 2026",
		sourceOfFunds: "GoP - Current Budget Year",
		estimatedBudgetMooe: "0",
		estimatedBudgetCo: "450000",
		remarks: "10 desktop units with 24-inch monitors for IT equipment upgrade",
	},
	{
		id: "pf-4",
		code: "400-01",
		procurementProject: "Medical and Safety Supplies",
		pmoEndUser: "Health and Safety Unit",
		isEarlyProcurement: "No",
		modeOfProcurement: "Small Value Procurement",
		adsPostingDate: "Q1 2026",
		subOpenBidsDate: "Q1 2026",
		noticeOfAwardDate: "Q1 2026",
		contractSigningDate: "Q1 2026",
		sourceOfFunds: "GoP - Current Budget Year",
		estimatedBudgetMooe: "28500",
		estimatedBudgetCo: "0",
		remarks: "Face masks, alcohol, first aid kits, thermometers",
	},
	{
		id: "pf-5",
		code: "500-01",
		procurementProject: "Building Repair and Maintenance Services",
		pmoEndUser: "Engineering Division",
		isEarlyProcurement: "No",
		modeOfProcurement: "Competitive Bidding",
		adsPostingDate: "Jul 2026",
		subOpenBidsDate: "Aug 2026",
		noticeOfAwardDate: "Sep 2026",
		contractSigningDate: "Sep 2026",
		sourceOfFunds: "GoP - Current Budget Year",
		estimatedBudgetMooe: "250000",
		estimatedBudgetCo: "0",
		remarks: "Repainting, plumbing, minor structural repairs",
	},
]

const APP_SEED_DATA: AppRecord[] = [
	{
		id: "seed-app-1",
		appNo: "APP-2025-0001",
		agencyName: "Quanby",
		fiscalYear: "2025",
		preparedBy: "Maria Santos",
		recommendedBy: "Atty. Jose Garcia",
		approvedBy: "Dir. Roberto Cruz",
		status: "Approved",
		createdAt: new Date("2025-01-05T08:00:00").toISOString(),
		items: [
			// Per PPMP-2025-0001 (General Services Division)
			{
				id: "ai-2025-1",
				code: "200-01",
				ppmpReferenceNo: "PPMP-2025-0001",
				procurementProject: "Common-Use Office Supplies (General Services Division)",
				pmoEndUser: "General Services Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2025",
				subOpenBidsDate: "Jan 2025",
				noticeOfAwardDate: "Feb 2025",
				contractSigningDate: "Feb 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "20500",
				estimatedBudgetCo: "0",
				remarks: "Bond paper, ballpens, stapler, folders, binder clips, correction tape",
			},
			// Per PPMP-2025-0002 (Information Technology Division)
			{
				id: "ai-2025-2",
				code: "300-01",
				procurementProject: "IT Equipment and Peripherals (Information Technology Division)",
				pmoEndUser: "Information Technology Division",
				isEarlyProcurement: "Yes",
				modeOfProcurement: "Competitive Bidding",
				adsPostingDate: "Mar 2025",
				subOpenBidsDate: "Apr 2025",
				noticeOfAwardDate: "May 2025",
				contractSigningDate: "Jun 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "95000",
				estimatedBudgetCo: "750000",
				remarks: "Desktop computers, laptops, UPS, external HDD, network switches",
			},
			// Per PPMP-2025-0003 (Administrative Division)
			{
				id: "ai-2025-3",
				code: "200-02",
				procurementProject: "Janitorial and Sanitation Supplies (Administrative Division)",
				pmoEndUser: "Administrative Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2025",
				subOpenBidsDate: "Jan 2025",
				noticeOfAwardDate: "Feb 2025",
				contractSigningDate: "Feb 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "19000",
				estimatedBudgetCo: "0",
				remarks: "Laundry detergent, floor wax, toilet bowl cleaner, trash bags",
			},
			// Per PPMP-2025-0004 (Health and Safety Unit)
			{
				id: "ai-2025-4",
				code: "400-01",
				procurementProject: "Medical, Safety and Health Supplies (Health and Safety Unit)",
				pmoEndUser: "Health and Safety Unit",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Q1 2025",
				subOpenBidsDate: "Q1 2025",
				noticeOfAwardDate: "Q1 2025",
				contractSigningDate: "Q1 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "35000",
				estimatedBudgetCo: "0",
				remarks:
					"Surgical face masks, isopropyl alcohol, first aid kits, thermometers, nitrile gloves",
			},
			// Per PPMP-2025-0005 (Finance Division)
			{
				id: "ai-2025-5",
				code: "200-03",
				procurementProject: "Office Supplies (Finance Division)",
				pmoEndUser: "Finance Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2025",
				subOpenBidsDate: "Jan 2025",
				noticeOfAwardDate: "Feb 2025",
				contractSigningDate: "Feb 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "21000",
				estimatedBudgetCo: "0",
				remarks: "Columnar notebook, desktop calculator, toner cartridge, record book",
			},
			// Per PPMP-2025-0006 (Human Resource Management Division)
			{
				id: "ai-2025-6",
				code: "200-04",
				procurementProject: "Office Supplies and Furniture (Human Resource Management Division)",
				pmoEndUser: "Human Resource Management Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2025",
				subOpenBidsDate: "Jan 2025",
				noticeOfAwardDate: "Feb 2025",
				contractSigningDate: "Feb 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "12000",
				estimatedBudgetCo: "30000",
				remarks: "Expansion folders, filing cabinets (4-drawer metal), photocopy paper (legal)",
			},
			// Per PPMP-2025-0007 (Legal Division)
			{
				id: "ai-2025-7",
				code: "200-05",
				procurementProject: "Legal References, Publications and Supplies (Legal Division)",
				pmoEndUser: "Legal Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2025",
				subOpenBidsDate: "Feb 2025",
				noticeOfAwardDate: "Mar 2025",
				contractSigningDate: "Mar 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "24000",
				estimatedBudgetCo: "45000",
				remarks: "Bookbinding of annual reports, law books and codals, legal envelopes",
			},
			// Per PPMP-2025-0008 (Planning and Policy Division)
			{
				id: "ai-2025-8",
				code: "200-06",
				procurementProject: "Equipment and Office Supplies (Planning and Policy Division)",
				pmoEndUser: "Planning and Policy Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Mar 2025",
				subOpenBidsDate: "Mar 2025",
				noticeOfAwardDate: "Apr 2025",
				contractSigningDate: "Apr 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "11000",
				estimatedBudgetCo: "80000",
				remarks:
					"Projector (3500 lumens), whiteboard (4x6ft), whiteboard markers, multifunction printer",
			},
			// Per PPMP-2025-0009 (Claims Division)
			{
				id: "ai-2025-9",
				code: "200-07",
				procurementProject: "Office Supplies (Claims Division)",
				pmoEndUser: "Claims Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2025",
				subOpenBidsDate: "Feb 2025",
				noticeOfAwardDate: "Mar 2025",
				contractSigningDate: "Mar 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "15000",
				estimatedBudgetCo: "0",
				remarks: "Ink cartridge sets, paper fasteners, rubber bands",
			},
			// Per PPMP-2025-0010 (Underwriting Division)
			{
				id: "ai-2025-10",
				code: "200-08",
				procurementProject: "IT Peripherals and Office Supplies (Underwriting Division)",
				pmoEndUser: "Underwriting Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2025",
				subOpenBidsDate: "Feb 2025",
				noticeOfAwardDate: "Mar 2025",
				contractSigningDate: "Mar 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "17000",
				estimatedBudgetCo: "0",
				remarks: "Desk organizer, USB flash drives (64GB), wireless mouse, USB keyboard",
			},
			// Per PPMP-2025-0011 (Engineering and Facilities Unit)
			{
				id: "ai-2025-11",
				code: "500-01",
				procurementProject:
					"Building and Facilities Maintenance Supplies (Engineering and Facilities Unit)",
				pmoEndUser: "Engineering and Facilities Unit",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "May 2025",
				subOpenBidsDate: "May 2025",
				noticeOfAwardDate: "Jun 2025",
				contractSigningDate: "Jun 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "55000",
				estimatedBudgetCo: "0",
				remarks: "Interior paint, electrical wire (THHN), plumbing supplies, emergency lights",
			},
			// Per PPMP-2025-0012 (Regional Field Office - NCR)
			{
				id: "ai-2025-12",
				code: "200-09",
				procurementProject: "Office Supplies and Equipment (Regional Field Office - NCR)",
				pmoEndUser: "Regional Field Office - NCR",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2025",
				subOpenBidsDate: "Jan 2025",
				noticeOfAwardDate: "Feb 2025",
				contractSigningDate: "Feb 2025",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "22000",
				estimatedBudgetCo: "44000",
				remarks: "Bond paper, ink cartridges, swivel office chairs, water dispenser, stand fans",
			},
		],
	},
	{
		id: "seed-app-2",
		appNo: "APP-2026-0001",
		agencyName: "Quanby",
		fiscalYear: "2026",
		preparedBy: "Maria Santos",
		recommendedBy: "Atty. Jose Garcia",
		approvedBy: "Dir. Roberto Cruz",
		status: "Approved",
		createdAt: new Date("2026-01-05T08:00:00").toISOString(),
		items: [
			// Per PPMP-2026-0001 (General Services Division)
			{
				id: "ai-2026-1",
				code: "200-01",
				ppmpReferenceNo: "PPMP-2026-0001",
				procurementProject: "Common-Use Office Supplies (General Services Division)",
				pmoEndUser: "General Services Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2026",
				subOpenBidsDate: "Jan 2026",
				noticeOfAwardDate: "Feb 2026",
				contractSigningDate: "Feb 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "22940",
				estimatedBudgetCo: "0",
				remarks:
					"Bond paper (A4), ballpens, stapler, folders, binder clips, correction tape per PPMP-2026-0001",
			},
			// Per PPMP-2026-0002 (Information Technology Division)
			{
				id: "ai-2026-2",
				code: "300-01",
				procurementProject: "IT Equipment and Peripherals (Information Technology Division)",
				pmoEndUser: "Information Technology Division",
				isEarlyProcurement: "Yes",
				modeOfProcurement: "Competitive Bidding",
				adsPostingDate: "Mar 2026",
				subOpenBidsDate: "Apr 2026",
				noticeOfAwardDate: "May 2026",
				contractSigningDate: "Jun 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "114000",
				estimatedBudgetCo: "825000",
				remarks:
					"Desktop computers (10 units), UPS, laptops (5 units), external HDD, network switches per PPMP-2026-0002",
			},
			// Per PPMP-2026-0003 (Administrative Division)
			{
				id: "ai-2026-3",
				code: "200-02",
				procurementProject: "Janitorial and Sanitation Supplies (Administrative Division)",
				pmoEndUser: "Administrative Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2026",
				subOpenBidsDate: "Jan 2026",
				noticeOfAwardDate: "Feb 2026",
				contractSigningDate: "Feb 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "21640",
				estimatedBudgetCo: "0",
				remarks: "Laundry detergent, floor wax, toilet bowl cleaner, trash bags per PPMP-2026-0003",
			},
			// Per PPMP-2026-0004 (Health and Safety Unit)
			{
				id: "ai-2026-4",
				code: "400-01",
				procurementProject: "Medical, Safety and Health Supplies (Health and Safety Unit)",
				pmoEndUser: "Health and Safety Unit",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Q1 2026",
				subOpenBidsDate: "Q1 2026",
				noticeOfAwardDate: "Q1 2026",
				contractSigningDate: "Q1 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "39560",
				estimatedBudgetCo: "0",
				remarks:
					"Surgical face masks, isopropyl alcohol 70%, first aid kits, thermometers, nitrile gloves per PPMP-2026-0004",
			},
			// Per PPMP-2026-0005 (Finance Division)
			{
				id: "ai-2026-5",
				code: "200-03",
				procurementProject: "Office Supplies (Finance Division)",
				pmoEndUser: "Finance Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2026",
				subOpenBidsDate: "Jan 2026",
				noticeOfAwardDate: "Feb 2026",
				contractSigningDate: "Feb 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "23700",
				estimatedBudgetCo: "0",
				remarks:
					"Columnar notebook, desktop calculator, toner cartridge (HP 85A), record book per PPMP-2026-0005",
			},
			// Per PPMP-2026-0006 (Human Resource Management Division)
			{
				id: "ai-2026-6",
				code: "200-04",
				procurementProject: "Office Supplies and Furniture (Human Resource Management Division)",
				pmoEndUser: "Human Resource Management Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2026",
				subOpenBidsDate: "Jan 2026",
				noticeOfAwardDate: "Feb 2026",
				contractSigningDate: "Feb 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "14000",
				estimatedBudgetCo: "36000",
				remarks:
					"Expansion folders, 4-drawer metal filing cabinets (3 units), photocopy paper (legal) per PPMP-2026-0006",
			},
			// Per PPMP-2026-0007 (Legal Division)
			{
				id: "ai-2026-7",
				code: "200-05",
				procurementProject: "Legal References, Publications and Supplies (Legal Division)",
				pmoEndUser: "Legal Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2026",
				subOpenBidsDate: "Feb 2026",
				noticeOfAwardDate: "Mar 2026",
				contractSigningDate: "Mar 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "27500",
				estimatedBudgetCo: "50000",
				remarks:
					"Bookbinding of annual reports (50 copies), law books & codals, legal size envelopes per PPMP-2026-0007",
			},
			// Per PPMP-2026-0008 (Planning and Policy Division)
			{
				id: "ai-2026-8",
				code: "200-06",
				procurementProject: "Equipment and Office Supplies (Planning and Policy Division)",
				pmoEndUser: "Planning and Policy Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Mar 2026",
				subOpenBidsDate: "Mar 2026",
				noticeOfAwardDate: "Apr 2026",
				contractSigningDate: "Apr 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "12500",
				estimatedBudgetCo: "90000",
				remarks:
					"Projector (3500 lumens), magnetic whiteboard, whiteboard markers, multifunction printer per PPMP-2026-0008",
			},
			// Per PPMP-2026-0009 (Claims Division)
			{
				id: "ai-2026-9",
				code: "200-07",
				procurementProject: "Office Supplies (Claims Division)",
				pmoEndUser: "Claims Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2026",
				subOpenBidsDate: "Feb 2026",
				noticeOfAwardDate: "Mar 2026",
				contractSigningDate: "Mar 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "17320",
				estimatedBudgetCo: "0",
				remarks:
					"Epson L3210 ink cartridge sets, metal paper fasteners, rubber bands per PPMP-2026-0009",
			},
			// Per PPMP-2026-0010 (Underwriting Division)
			{
				id: "ai-2026-10",
				code: "200-08",
				procurementProject: "IT Peripherals and Office Supplies (Underwriting Division)",
				pmoEndUser: "Underwriting Division",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Feb 2026",
				subOpenBidsDate: "Feb 2026",
				noticeOfAwardDate: "Mar 2026",
				contractSigningDate: "Mar 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "19500",
				estimatedBudgetCo: "0",
				remarks:
					"Desk organizer, USB flash drives (64GB), wireless optical mouse, USB keyboard per PPMP-2026-0010",
			},
			// Per PPMP-2026-0011 (Engineering and Facilities Unit)
			{
				id: "ai-2026-11",
				code: "500-02",
				procurementProject:
					"Building and Facilities Maintenance Supplies (Engineering and Facilities Unit)",
				pmoEndUser: "Engineering and Facilities Unit",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "May 2026",
				subOpenBidsDate: "May 2026",
				noticeOfAwardDate: "Jun 2026",
				contractSigningDate: "Jun 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "60500",
				estimatedBudgetCo: "0",
				remarks:
					"Interior paint, THHN electrical wire, plumbing supplies (PVC), LED emergency lights per PPMP-2026-0011",
			},
			// Per PPMP-2026-0012 (Regional Field Office - NCR)
			{
				id: "ai-2026-12",
				code: "200-09",
				procurementProject: "Office Supplies and Equipment (Regional Field Office - NCR)",
				pmoEndUser: "Regional Field Office - NCR",
				isEarlyProcurement: "No",
				modeOfProcurement: "Small Value Procurement",
				adsPostingDate: "Jan 2026",
				subOpenBidsDate: "Jan 2026",
				noticeOfAwardDate: "Feb 2026",
				contractSigningDate: "Feb 2026",
				sourceOfFunds: "GoP - Current Budget Year",
				estimatedBudgetMooe: "24500",
				estimatedBudgetCo: "51500",
				remarks:
					"Bond paper, Canon G-series ink, swivel office chairs (5 units), water dispenser, industrial stand fans per PPMP-2026-0012",
			},
		],
	},
]

/* ─── Page Component ─── */

export default function Page() {
	const { data: session } = authClient.useSession()
	const preparedByName = extractName(session?.user) ?? "BAC Secretariat"

	const {
		value: records,
		setValue: setRecords,
		isHydrating: isLoading,
	} = useGamCollectionState<AppRecord[]>({
		moduleKey: "enduser-app",
		collectionKey: "rows",
		initialValue: [],
	})
	const { value: ppmpRecords, isHydrating: isPpmpLoading } = useGamCollectionState<PpmpRecord[]>({
		moduleKey: "enduser-ppmp",
		collectionKey: "rows",
		initialValue: [],
	})

	const seededRef = useRef(false)
	useEffect(() => {
		if (isLoading || seededRef.current) return
		const needsReseed = !records.some(r => r.items?.some(i => i.id === "ai-2026-1"))
		if (needsReseed) {
			seededRef.current = true
			setRecords(APP_SEED_DATA)
		}
	}, [isLoading, records, setRecords])

	useEffect(() => {
		if (isLoading || isPpmpLoading) return
		const normalizedRecords = normalizeAnnualBudgetRecords(records, ppmpRecords, preparedByName)
		if (JSON.stringify(normalizedRecords) !== JSON.stringify(records)) {
			setRecords(normalizedRecords)
		}
	}, [isLoading, isPpmpLoading, ppmpRecords, preparedByName, records, setRecords])

	const [statusFilter, setStatusFilter] = useState<AppStatus>("Approved")
	const [search, setSearch] = useState("")
	const [page, setPage] = useState(1)
	const [pageSize, setPageSize] = useState(10)

	const [isCreateOpen, setIsCreateOpen] = useState(false)
	const [activeTab, setActiveTab] = useState("basic")
	const [basicForm, setBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [items, setItems] = useState<AppItem[]>([])
	const [itemDraft, setItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [formError, setFormError] = useState<string | null>(null)
	const [isSaving, setIsSaving] = useState(false)

	const [isEditOpen, setIsEditOpen] = useState(false)
	const [editId, setEditId] = useState<string | null>(null)
	const [editBasicForm, setEditBasicForm] = useState({ ...EMPTY_BASIC_FORM })
	const [editItems, setEditItems] = useState<AppItem[]>([])
	const [editItemDraft, setEditItemDraft] = useState({ ...EMPTY_ITEM_DRAFT })
	const [editError, setEditError] = useState<string | null>(null)
	const [editActiveTab, setEditActiveTab] = useState("basic")

	const [viewRecord, setViewRecord] = useState<AppRecord | null>(null)
	const [isViewOpen, setIsViewOpen] = useState(false)

	useEffect(() => {
		setBasicForm(prev => ({ ...prev, preparedBy: preparedByName }))
	}, [preparedByName])

	const metrics = useMemo(
		() => ({
			total: records.length,
			draft: records.filter(r => r.status === "Draft").length,
			forReview: records.filter(r => r.status === "For Review").length,
			approved: records.filter(r => r.status === "Approved").length,
		}),
		[records]
	)

	const filteredRecords = useMemo(() => {
		return records.filter(r => {
			const matchStatus = r.status === statusFilter
			const text = `${r.appNo} ${r.agencyName}`.toLowerCase()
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

	const totalBudget = useMemo(() => items.reduce((sum, i) => sum + itemTotal(i), 0), [items])
	const editTotalBudget = useMemo(
		() => editItems.reduce((sum, i) => sum + itemTotal(i), 0),
		[editItems]
	)

	function openCreateModal() {
		setBasicForm({
			agencyName: DEFAULT_AGENCY_NAME,
			fiscalYear: String(CURRENT_YEAR),
			preparedBy: preparedByName,
			recommendedBy: DEFAULT_RECOMMENDED_BY,
			approvedBy: DEFAULT_APPROVED_BY,
		})
		setItems(buildAnnualBudgetTemplateItems(ppmpRecords, String(CURRENT_YEAR)))
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
		setIsCreateOpen(true)
	}

	function resetCreateForm() {
		setBasicForm({
			agencyName: DEFAULT_AGENCY_NAME,
			fiscalYear: String(CURRENT_YEAR),
			preparedBy: preparedByName,
			recommendedBy: DEFAULT_RECOMMENDED_BY,
			approvedBy: DEFAULT_APPROVED_BY,
		})
		setItems(buildAnnualBudgetTemplateItems(ppmpRecords, String(CURRENT_YEAR)))
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
		setFormError(null)
		setActiveTab("basic")
	}

	useEffect(() => {
		if (!isCreateOpen) return
		setItems(buildAnnualBudgetTemplateItems(ppmpRecords, basicForm.fiscalYear))
	}, [basicForm.fiscalYear, isCreateOpen, ppmpRecords])

	function addItem() {
		setFormError(null)
		if (itemDraft.procurementProject.trim().length === 0) {
			setFormError("Procurement Project is required.")
			return
		}
		const mooe = Number(itemDraft.estimatedBudgetMooe)
		const co = Number(itemDraft.estimatedBudgetCo)
		if (!Number.isFinite(mooe) || mooe < 0 || !Number.isFinite(co) || co < 0) {
			setFormError("Budget amounts must be valid non-negative numbers.")
			return
		}
		setItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				code: itemDraft.code.trim(),
				procurementProject: itemDraft.procurementProject.trim(),
				pmoEndUser: itemDraft.pmoEndUser.trim(),
				isEarlyProcurement: itemDraft.isEarlyProcurement,
				modeOfProcurement: itemDraft.modeOfProcurement,
				adsPostingDate: itemDraft.adsPostingDate.trim(),
				subOpenBidsDate: itemDraft.subOpenBidsDate.trim(),
				noticeOfAwardDate: itemDraft.noticeOfAwardDate.trim(),
				contractSigningDate: itemDraft.contractSigningDate.trim(),
				sourceOfFunds: itemDraft.sourceOfFunds,
				estimatedBudgetMooe: itemDraft.estimatedBudgetMooe,
				estimatedBudgetCo: itemDraft.estimatedBudgetCo,
				remarks: itemDraft.remarks.trim(),
			},
		])
		setItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	function removeItem(id: string) {
		setItems(prev => prev.filter(i => i.id !== id))
	}

	async function createApp() {
		setFormError(null)
		if (basicForm.agencyName.trim().length === 0) {
			setFormError("Agency Name is required.")
			setActiveTab("basic")
			return false
		}
		if (items.length === 0) {
			setFormError("Add at least one procurement project before saving.")
			setActiveTab("items")
			return false
		}
		setIsSaving(true)
		try {
			const newRecord: AppRecord = {
				id:
					records.find(record => record.fiscalYear === basicForm.fiscalYear)?.id ??
					crypto.randomUUID(),
				appNo: getAnnualBudgetNo(basicForm.fiscalYear),
				agencyName: basicForm.agencyName.trim(),
				fiscalYear: basicForm.fiscalYear,
				preparedBy: basicForm.preparedBy.trim(),
				recommendedBy: basicForm.recommendedBy.trim(),
				approvedBy: basicForm.approvedBy.trim(),
				status: "Draft",
				items,
				createdAt:
					records.find(record => record.fiscalYear === basicForm.fiscalYear)?.createdAt ??
					new Date().toISOString(),
			}
			setRecords(prev => {
				const existingRecord = prev.find(record => record.fiscalYear === newRecord.fiscalYear)
				if (!existingRecord) return [...prev, newRecord]
				return prev.map(record => (record.fiscalYear === newRecord.fiscalYear ? newRecord : record))
			})
			return true
		} finally {
			setIsSaving(false)
		}
	}

	function openEditModal(record: AppRecord) {
		setEditId(record.id)
		setEditBasicForm({
			agencyName: record.agencyName,
			fiscalYear: record.fiscalYear,
			preparedBy: record.preparedBy,
			recommendedBy: record.recommendedBy,
			approvedBy: record.approvedBy,
		})
		setEditItems(record.items)
		setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
		setEditError(null)
		setEditActiveTab("basic")
		setIsEditOpen(true)
	}

	function addEditItem() {
		setEditError(null)
		if (editItemDraft.procurementProject.trim().length === 0) {
			setEditError("Procurement Project is required.")
			return
		}
		const mooe = Number(editItemDraft.estimatedBudgetMooe)
		const co = Number(editItemDraft.estimatedBudgetCo)
		if (!Number.isFinite(mooe) || mooe < 0 || !Number.isFinite(co) || co < 0) {
			setEditError("Budget amounts must be valid non-negative numbers.")
			return
		}
		setEditItems(prev => [
			...prev,
			{
				id: `ITEM-${String(prev.length + 1).padStart(3, "0")}`,
				code: editItemDraft.code.trim(),
				procurementProject: editItemDraft.procurementProject.trim(),
				pmoEndUser: editItemDraft.pmoEndUser.trim(),
				isEarlyProcurement: editItemDraft.isEarlyProcurement,
				modeOfProcurement: editItemDraft.modeOfProcurement,
				adsPostingDate: editItemDraft.adsPostingDate.trim(),
				subOpenBidsDate: editItemDraft.subOpenBidsDate.trim(),
				noticeOfAwardDate: editItemDraft.noticeOfAwardDate.trim(),
				contractSigningDate: editItemDraft.contractSigningDate.trim(),
				sourceOfFunds: editItemDraft.sourceOfFunds,
				estimatedBudgetMooe: editItemDraft.estimatedBudgetMooe,
				estimatedBudgetCo: editItemDraft.estimatedBudgetCo,
				remarks: editItemDraft.remarks.trim(),
			},
		])
		setEditItemDraft({ ...EMPTY_ITEM_DRAFT })
	}

	async function saveEditedApp() {
		if (!editId) return
		setEditError(null)
		if (editBasicForm.agencyName.trim().length === 0) {
			setEditError("Agency Name is required.")
			setEditActiveTab("basic")
			return
		}
		if (editItems.length === 0) {
			setEditError("Add at least one procurement project.")
			setEditActiveTab("items")
			return
		}
		setRecords(prev =>
			prev.map(r =>
				r.id === editId
					? {
							...r,
							agencyName: editBasicForm.agencyName.trim(),
							fiscalYear: editBasicForm.fiscalYear,
							preparedBy: editBasicForm.preparedBy.trim(),
							recommendedBy: editBasicForm.recommendedBy.trim(),
							approvedBy: editBasicForm.approvedBy.trim(),
							items: editItems,
						}
					: r
			)
		)
		setIsEditOpen(false)
	}

	function submitRecord(id: string) {
		setRecords(prev => prev.map(r => (r.id === id ? { ...r, status: "For Review" } : r)))
	}

	function deleteRecord(id: string) {
		setRecords(prev => prev.filter(r => r.id !== id))
	}

	/* ─── Sub-components ─── */

	const headerContent = (
		<ModuleHeaderActions
			createLabel="Create Annual Budget"
			onCreate={openCreateModal}
			storyTitle="Annual Budget User Stories"
			story="As an End User, I want one annual budget record per fiscal year that consolidates all approved PPMPs so procurement activities are planned and submitted in a single annual view."
			regulatoryBasis="RA 9184 and its IRR — agencies are required to prepare one APP per fiscal year consolidating approved PPMPs from all units."
			acceptanceChecks={[
				"Each fiscal year keeps only one annual budget record.",
				"All consolidated PPMP items for the fiscal year are included in that annual budget record.",
				"Each item captures: Code (PAP), Procurement Project, PMO/End-User, Early Procurement, Mode, Schedule, Source of Funds, Budget (MOOE/CO), Remarks.",
				"Status workflow: Draft → For Review → Approved.",
				"Preview shows the official APP document format with 3 signatories.",
			]}
		/>
	)

	function AppForm({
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
		itemsList: AppItem[]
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
					<TabsTrigger value="items">Procurement Projects</TabsTrigger>
				</TabsList>

				<TabsContent value="basic" className="mt-4 space-y-3">
					<div className="rounded-md border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/40">
						<p className="text-muted-foreground text-xs font-medium">APP Number</p>
						<p className="text-sm text-slate-600 italic dark:text-slate-300">
							Auto-generated on save
						</p>
					</div>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs font-medium">
							Agency Name *
						</label>
						<input
							value={form.agencyName}
							onChange={e => setForm(p => ({ ...p, agencyName: e.target.value }))}
							placeholder="Name of Agency"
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
					<p className="text-muted-foreground pt-2 text-xs font-semibold">Signatories</p>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs">
							Prepared by (BAC Secretariat)
						</label>
						<input
							value={form.preparedBy}
							onChange={e => setForm(p => ({ ...p, preparedBy: e.target.value }))}
							placeholder="Name"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs">Recommended by (BAC)</label>
						<input
							value={form.recommendedBy}
							onChange={e => setForm(p => ({ ...p, recommendedBy: e.target.value }))}
							placeholder="Name"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					<div>
						<label className="text-muted-foreground mb-1 block text-xs">
							Approved by (Head of Procuring Entity)
						</label>
						<input
							value={form.approvedBy}
							onChange={e => setForm(p => ({ ...p, approvedBy: e.target.value }))}
							placeholder="Name"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
					</div>
					{error && tabValue === "basic" && (
						<p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
					)}
				</TabsContent>

				<TabsContent value="items" className="mt-4 space-y-3">
					<div className="overflow-x-auto rounded-md border">
						<table className="min-w-full border-collapse text-xs">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="border p-2 text-left">Code (PAP)</th>
									<th className="border p-2 text-left">Procurement Project</th>
									<th className="border p-2 text-left">PMO/End-User</th>
									<th className="border p-2 text-center">Early?</th>
									<th className="border p-2 text-left">Mode</th>
									<th className="border p-2 text-left">Source</th>
									<th className="border p-2 text-right">MOOE</th>
									<th className="border p-2 text-right">CO</th>
									<th className="border p-2 text-right">Total</th>
									<th className="border p-2">Action</th>
								</tr>
							</thead>
							<tbody>
								{itemsList.map(item => (
									<tr key={item.id}>
										<td className="border p-2">{item.code}</td>
										<td className="border p-2">{item.procurementProject}</td>
										<td className="border p-2">{item.pmoEndUser}</td>
										<td className="border p-2 text-center">{item.isEarlyProcurement}</td>
										<td className="border p-2 text-xs">{item.modeOfProcurement}</td>
										<td className="border p-2 text-xs">{item.sourceOfFunds}</td>
										<td className="border p-2 text-right">
											{formatCurrency(Number(item.estimatedBudgetMooe))}
										</td>
										<td className="border p-2 text-right">
											{formatCurrency(Number(item.estimatedBudgetCo))}
										</td>
										<td className="border p-2 text-right font-semibold">
											{formatCurrency(itemTotal(item))}
										</td>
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
										<td className="text-muted-foreground border p-3 text-center" colSpan={10}>
											No procurement projects added yet.
										</td>
									</tr>
								)}
							</tbody>
						</table>
					</div>
					<div className="bg-muted space-y-2 rounded-md border p-3">
						<p className="text-xs font-semibold">Add Procurement Project</p>
						<div className="grid gap-2 md:grid-cols-3">
							<input
								value={draft.code}
								onChange={e => setDraft(p => ({ ...p, code: e.target.value }))}
								placeholder="Code (PAP)"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								value={draft.procurementProject}
								onChange={e => setDraft(p => ({ ...p, procurementProject: e.target.value }))}
								placeholder="Procurement Project *"
								className="rounded-md border px-3 py-2 text-sm md:col-span-2"
							/>
						</div>
						<div className="grid gap-2 md:grid-cols-3">
							<input
								value={draft.pmoEndUser}
								onChange={e => setDraft(p => ({ ...p, pmoEndUser: e.target.value }))}
								placeholder="PMO / End-User"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<select
								value={draft.isEarlyProcurement}
								onChange={e => setDraft(p => ({ ...p, isEarlyProcurement: e.target.value }))}
								className="rounded-md border px-3 py-2 text-sm"
							>
								<option value="No">Early Procurement: No</option>
								<option value="Yes">Early Procurement: Yes</option>
							</select>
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
						<p className="text-muted-foreground pt-1 text-xs font-medium">
							Schedule for Each Procurement Activity
						</p>
						<div className="grid gap-2 md:grid-cols-4">
							<input
								value={draft.adsPostingDate}
								onChange={e => setDraft(p => ({ ...p, adsPostingDate: e.target.value }))}
								placeholder="Ads/Posting of IB/REI"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								value={draft.subOpenBidsDate}
								onChange={e => setDraft(p => ({ ...p, subOpenBidsDate: e.target.value }))}
								placeholder="Sub/Open of Bids"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								value={draft.noticeOfAwardDate}
								onChange={e => setDraft(p => ({ ...p, noticeOfAwardDate: e.target.value }))}
								placeholder="Notice of Award"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								value={draft.contractSigningDate}
								onChange={e => setDraft(p => ({ ...p, contractSigningDate: e.target.value }))}
								placeholder="Contract Signing"
								className="rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<div className="grid gap-2 md:grid-cols-3">
							<select
								value={draft.sourceOfFunds}
								onChange={e => setDraft(p => ({ ...p, sourceOfFunds: e.target.value }))}
								className="w-full rounded-md border px-3 py-2 text-sm"
							>
								{SOURCE_OF_FUNDS.map(s => (
									<option key={s}>{s}</option>
								))}
							</select>
							<input
								type="number"
								min={0}
								value={draft.estimatedBudgetMooe}
								onChange={e => setDraft(p => ({ ...p, estimatedBudgetMooe: e.target.value }))}
								placeholder="MOOE (PhP)"
								className="rounded-md border px-3 py-2 text-sm"
							/>
							<input
								type="number"
								min={0}
								value={draft.estimatedBudgetCo}
								onChange={e => setDraft(p => ({ ...p, estimatedBudgetCo: e.target.value }))}
								placeholder="CO (PhP)"
								className="rounded-md border px-3 py-2 text-sm"
							/>
						</div>
						<input
							value={draft.remarks}
							onChange={e => setDraft(p => ({ ...p, remarks: e.target.value }))}
							placeholder="Remarks (brief description of project)"
							className="w-full rounded-md border px-3 py-2 text-sm"
						/>
						<button
							onClick={onAddItem}
							className="bg-primary rounded-md px-3 py-2 text-sm text-white"
						>
							Add Project
						</button>
					</div>
					{error && tabValue === "items" && (
						<p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
					)}
				</TabsContent>
			</Tabs>
		)
	}

	function AppPreview({
		form,
		itemsList,
		budget,
	}: {
		form: typeof EMPTY_BASIC_FORM
		itemsList: AppItem[]
		budget: number
	}) {
		const totalMooe = itemsList.reduce((s, i) => s + Number(i.estimatedBudgetMooe), 0)
		const totalCo = itemsList.reduce((s, i) => s + Number(i.estimatedBudgetCo), 0)

		return (
			<div className="bg-background rounded-md border p-6 text-xs">
				<h4 className="mb-1 text-center text-sm font-bold">
					{form.agencyName || "(Name of Agency)"}
				</h4>
				<p className="mb-4 text-center text-sm font-semibold">
					Annual Procurement Plan for FY {form.fiscalYear}
				</p>
				<div className="overflow-x-auto">
					<table className="mb-2 min-w-full border-collapse">
						<thead>
							<tr>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Code
									<br />
									(PAP)
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Procurement
									<br />
									Project
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									PMO/
									<br />
									End-User
								</th>
								<th className="border p-1.5 text-center" rowSpan={2}>
									Early
									<br />
									Procurement?
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Mode of
									<br />
									Procurement
								</th>
								<th className="border p-1.5 text-center" colSpan={4}>
									Schedule for Each Procurement Activity
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Source of
									<br />
									Funds
								</th>
								<th className="border p-1.5 text-center" colSpan={3}>
									Estimated Budget (PhP)
								</th>
								<th className="border p-1.5 text-left" rowSpan={2}>
									Remarks
								</th>
							</tr>
							<tr>
								<th className="border p-1 text-center text-[9px]">
									Ads/Posting
									<br />
									of IB/REI
								</th>
								<th className="border p-1 text-center text-[9px]">
									Sub/Open
									<br />
									of Bids
								</th>
								<th className="border p-1 text-center text-[9px]">
									Notice of
									<br />
									Award
								</th>
								<th className="border p-1 text-center text-[9px]">
									Contract
									<br />
									Signing
								</th>
								<th className="border p-1 text-right">Total</th>
								<th className="border p-1 text-right">MOOE</th>
								<th className="border p-1 text-right">CO</th>
							</tr>
						</thead>
						<tbody>
							{itemsList.map(item => (
								<tr key={`prev-${item.id}`}>
									<td className="border p-1.5">{item.code}</td>
									<td className="border p-1.5">{item.procurementProject}</td>
									<td className="border p-1.5">{item.pmoEndUser}</td>
									<td className="border p-1.5 text-center">{item.isEarlyProcurement}</td>
									<td className="border p-1.5 text-[10px]">{item.modeOfProcurement}</td>
									<td className="border p-1 text-center text-[10px]">{item.adsPostingDate}</td>
									<td className="border p-1 text-center text-[10px]">{item.subOpenBidsDate}</td>
									<td className="border p-1 text-center text-[10px]">{item.noticeOfAwardDate}</td>
									<td className="border p-1 text-center text-[10px]">{item.contractSigningDate}</td>
									<td className="border p-1.5 text-[10px]">{item.sourceOfFunds}</td>
									<td className="border p-1.5 text-right font-semibold">
										{formatCurrency(itemTotal(item))}
									</td>
									<td className="border p-1.5 text-right">
										{formatCurrency(Number(item.estimatedBudgetMooe))}
									</td>
									<td className="border p-1.5 text-right">
										{formatCurrency(Number(item.estimatedBudgetCo))}
									</td>
									<td className="border p-1.5 text-[10px]">{item.remarks}</td>
								</tr>
							))}
							<tr className="font-bold">
								<td className="border p-1.5 text-right" colSpan={10}>
									Total
								</td>
								<td className="border p-1.5 text-right">{formatCurrency(budget)}</td>
								<td className="border p-1.5 text-right">{formatCurrency(totalMooe)}</td>
								<td className="border p-1.5 text-right">{formatCurrency(totalCo)}</td>
								<td className="border p-1.5" />
							</tr>
						</tbody>
					</table>
				</div>
				<table className="mt-6 min-w-full border-collapse">
					<tbody>
						<tr>
							<td className="border p-3" style={{ width: "33%" }}>
								<p className="font-semibold">Prepared by:</p>
								<p className="mt-4 text-center font-semibold">{form.preparedBy || "___"}</p>
								<p className="text-muted-foreground text-center">
									Bids and Awards Committee Secretariat
								</p>
							</td>
							<td className="border p-3" style={{ width: "33%" }}>
								<p className="font-semibold">Recommended by:</p>
								<p className="mt-4 text-center font-semibold">{form.recommendedBy || "___"}</p>
								<p className="text-muted-foreground text-center">Bids and Awards Committee</p>
							</td>
							<td className="border p-3">
								<p className="font-semibold">Approved by:</p>
								<p className="mt-4 text-center font-semibold">{form.approvedBy || "___"}</p>
								<p className="text-muted-foreground text-center">Head of the Procuring Entity</p>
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
				title="Annual Budget"
				description="Create and submit annual budget records for review and approval."
				headerChildren={headerContent}
			>
				<ModuleLoadingSkeleton />
			</PsmsModulePage>
		)
	}

	return (
		<PsmsModulePage
			title="Annual Budget"
			description="Create and submit annual budget records for review and approval."
			headerChildren={headerContent}
		>
			<div className="space-y-4">
				<div className="grid gap-3 md:grid-cols-4">
					<ModuleMetricCard
						label="Total Annual Budgets"
						value={metrics.total}
						icon={<HugeiconsIcon icon={File01Icon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Draft"
						value={metrics.draft}
						icon={<HugeiconsIcon icon={NoteIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="For Review"
						value={metrics.forReview}
						icon={<HugeiconsIcon icon={TimeQuarterPassIcon} className="size-5" />}
					/>
					<ModuleMetricCard
						label="Approved"
						value={metrics.approved}
						icon={<HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-5" />}
					/>
				</div>

				<div className="bg-background rounded-lg border p-4">
					<div className="grid gap-2">
						<StepperTabs
							value={statusFilter}
							onValueChange={value => setStatusFilter(value as AppStatus)}
							items={[
								{ value: "Draft", label: "Draft", count: metrics.draft },
								{ value: "For Review", label: "For Review", count: metrics.forReview },
								{ value: "Approved", label: "Approved", count: metrics.approved },
							]}
						/>
						<input
							value={search}
							onChange={e => setSearch(e.target.value)}
							placeholder="Search annual budget number, agency name"
							className="rounded-md border px-3 py-2 text-sm"
						/>
					</div>

					<RecordTableViewport className="mt-4">
						<table className="dark:divide-border min-w-full divide-y divide-gray-200 text-sm">
							<thead className="dark:bg-muted/35 bg-gray-50">
								<tr>
									<th className="px-3 py-2 text-left">Annual Budget No.</th>
									<th className="px-3 py-2 text-left">Agency</th>
									<th className="px-3 py-2 text-left">FY</th>
									<th className="px-3 py-2 text-right">Projects</th>
									<th className="px-3 py-2 text-right">Total Budget</th>
									<th className="px-3 py-2 text-left">Status</th>
									<th className="px-3 py-2 text-left">Actions</th>
								</tr>
							</thead>
							<tbody>
								{paginatedRecords.map(record => (
									<tr key={record.id} className="border-b align-top">
										<td className="px-3 py-2 font-medium">
											<p>{record.appNo}</p>
											<p className="text-muted-foreground text-xs">
												{formatDateTime(record.createdAt)}
											</p>
										</td>
										<td className="px-3 py-2 text-xs">{record.agencyName}</td>
										<td className="px-3 py-2">{record.fiscalYear}</td>
										<td className="px-3 py-2 text-right">{record.items.length}</td>
										<td className="px-3 py-2 text-right">
											{formatCurrency(record.items.reduce((sum, i) => sum + itemTotal(i), 0))}
										</td>
										<td className="px-3 py-2">
											<span className="dark:bg-muted/65 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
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
											No annual budget records found.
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
				title="Create Annual Budget"
				description="Fill in basic info and procurement projects, then review the live document preview."
				createLabel="Save Annual Budget"
				onReset={resetCreateForm}
				error={formError}
				loading={isSaving}
				onCreate={async () => {
					const ok = await createApp()
					if (ok) setIsCreateOpen(false)
				}}
				form={
					<AppForm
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
				preview={<AppPreview form={basicForm} itemsList={items} budget={totalBudget} />}
			/>

			<CreateRecordModal
				open={isEditOpen}
				onOpenChange={setIsEditOpen}
				title="Edit Annual Budget"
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
					await saveEditedApp()
				}}
				form={
					<AppForm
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
				preview={<AppPreview form={editBasicForm} itemsList={editItems} budget={editTotalBudget} />}
			/>

			{viewRecord && (
				<CreateRecordModal
					open={isViewOpen}
					onOpenChange={setIsViewOpen}
					title="View Annual Budget"
					description={`Viewing ${viewRecord.appNo}`}
					createLabel="Close"
					viewMode
					showActions={false}
					onCreate={() => setIsViewOpen(false)}
					form={<div />}
					preview={
						<AppPreview
							form={{
								agencyName: viewRecord.agencyName,
								fiscalYear: viewRecord.fiscalYear,
								preparedBy: viewRecord.preparedBy,
								recommendedBy: viewRecord.recommendedBy,
								approvedBy: viewRecord.approvedBy,
							}}
							itemsList={viewRecord.items}
							budget={viewRecord.items.reduce((sum, i) => sum + itemTotal(i), 0)}
						/>
					}
				/>
			)}
		</PsmsModulePage>
	)
}
