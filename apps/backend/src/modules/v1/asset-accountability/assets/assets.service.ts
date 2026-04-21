import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common"
import { asc, desc, eq, inArray } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import {
	assetDisposalRecords,
	assetLifecycleEvents,
	assetRecords,
	deliveryReceipts,
	offices,
	suppliers,
	users,
} from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type AssetRecordOutput = V1Outputs["assets"]["list"][number]
type AssetReferenceOutput = V1Outputs["assets"]["references"]
type AssetLifecycleEventOutput = V1Outputs["assetLifecycleEvents"]["list"][number]
type AssetDisposalOutput = V1Outputs["assetDisposals"]["list"][number]
type AssetAuditTrailOutput = V1Outputs["assetAuditTrail"]["list"][number]

type AssetListInput = V1Inputs["assets"]["list"]
type CreateAssetInput = V1Inputs["assets"]["create"]
type AssetLifecycleEventListInput = V1Inputs["assetLifecycleEvents"]["list"]
type CreateAssetLifecycleEventInput = V1Inputs["assetLifecycleEvents"]["create"]
type AssetDisposalListInput = V1Inputs["assetDisposals"]["list"]
type CreateAssetDisposalInput = V1Inputs["assetDisposals"]["create"]
type AssetAuditTrailListInput = V1Inputs["assetAuditTrail"]["list"]

type AssetStatus = AssetRecordOutput["status"]
type AssetEventType = AssetLifecycleEventOutput["eventType"]

type AssetRow = typeof assetRecords.$inferSelect
type AssetLifecycleEventRow = typeof assetLifecycleEvents.$inferSelect
type AssetDisposalRow = typeof assetDisposalRecords.$inferSelect

type UserRow = Pick<typeof users.$inferSelect, "id" | "name" | "role" | "officeId">
type OfficeRow = Pick<typeof offices.$inferSelect, "id" | "name">

type EncodedRemarksPayload = {
	text?: string
	expectedReturnDate?: string
	referenceNo?: string
}

type DepreciationScheduleEntry = AssetRecordOutput["depreciationSchedule"][number]

type DepreciationPreview = {
	monthlyDepreciation: number
	residualValue: number
	accumulatedDepreciation: number
	bookValue: number
	remainingMonths: number
	remainingYears: number
	isFullyDepreciated: boolean
	depreciationSchedule: DepreciationScheduleEntry[]
}

const DEFAULT_ASSET_CLASSIFICATIONS = [
	"Information and Communication Technology Equipment",
	"Furniture and Fixtures",
	"Office Equipment",
	"Machinery and Equipment",
	"Transportation Equipment",
	"Building Improvements",
	"Other Property, Plant and Equipment",
]

const STATUS_BY_EVENT_TYPE: Record<AssetEventType, AssetStatus> = {
	Acquisition: "Acquired",
	Issuance: "Issued",
	Transfer: "Transferred",
	Return: "Returned",
	Pullout: "PulledOut",
	Disposal: "Disposed",
}

const EVENT_PREFIXES: Record<AssetEventType, string> = {
	Acquisition: "ACQ",
	Issuance: "PAR",
	Transfer: "PTR",
	Return: "RET",
	Pullout: "PLO",
	Disposal: "DSP",
}

const ALLOWED_SOURCE_STATUSES: Record<CreateAssetLifecycleEventInput["eventType"], AssetStatus[]> =
	{
		Issuance: ["Acquired", "Returned"],
		Transfer: ["Issued", "Transferred"],
		Return: ["Issued", "Transferred", "PulledOut"],
		Pullout: ["Issued", "Transferred"],
	}

@Injectable()
export class AssetsService {
	private readonly db = createDBClient()

	async list(filters?: AssetListInput): Promise<AssetRecordOutput[]> {
		const rows = await this.db
			.select()
			.from(assetRecords)
			.orderBy(desc(assetRecords.createdAt), desc(assetRecords.id))

		const assets = await this.mapAssetRows(rows)
		return assets.filter(asset => {
			if (filters?.status && asset.status !== filters.status) return false
			if (filters?.classification && asset.classification !== filters.classification) return false
			if (filters?.search?.trim()) {
				const needle = filters.search.trim().toLowerCase()
				const haystack = [
					asset.assetTag,
					asset.description,
					asset.classification,
					asset.linkedDrNo,
					asset.currentHolderName,
					asset.currentOfficeName,
					asset.latestEvent?.referenceNo ?? "",
				]
					.join(" ")
					.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async get(assetTag: string): Promise<AssetRecordOutput> {
		const row = await this.getAssetRow(assetTag)
		const [asset] = await this.mapAssetRows([row])
		if (!asset) throw new NotFoundException(`Asset ${assetTag} not found`)
		return asset
	}

	async create(input: CreateAssetInput): Promise<AssetRecordOutput> {
		const assetTag = input.assetTag.trim()
		const description = input.description.trim()
		const classification = input.classification.trim()
		const acquisitionDate = this.toRequiredDate(input.acquisitionDate, "acquisitionDate")
		const acquisitionCost = this.toMoneyString(input.acquisitionCost)
		const createdById = input.createdById?.trim() || null
		const linkedDrNo = input.linkedDrNo?.trim() || null
		const requestedOfficeId = input.currentOfficeId?.trim() || null

		const [existing] = await this.db
			.select({ id: assetRecords.id })
			.from(assetRecords)
			.where(eq(assetRecords.assetTag, assetTag))
			.limit(1)

		if (existing) {
			throw new BadRequestException(`Asset tag ${assetTag} already exists`)
		}

		await Promise.all([
			createdById ? this.ensureUserExists(createdById, "createdById") : Promise.resolve(),
			linkedDrNo ? this.ensureDeliveryReceiptExists(linkedDrNo) : Promise.resolve(),
			requestedOfficeId
				? this.ensureOfficeExists(requestedOfficeId, "currentOfficeId")
				: Promise.resolve(),
		])

		const currentOfficeId = requestedOfficeId ?? (await this.resolveDefaultOfficeId())
		const now = new Date()

		const createdAssetTag = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(assetRecords)
				.values({
					assetTag,
					description,
					classification,
					acquisitionDate,
					acquisitionCost,
					usefulLifeMonths: input.usefulLifeMonths,
					linkedDrNo,
					status: "Acquired",
					currentHolderId: null,
					currentOfficeId,
					createdById,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: assetRecords.id, assetTag: assetRecords.assetTag })

			if (!created) {
				throw new Error("Failed to create asset record")
			}

			await tx.insert(assetLifecycleEvents).values({
				assetId: created.id,
				eventType: "Acquisition",
				eventDate: acquisitionDate,
				fromHolderId: null,
				toHolderId: null,
				fromOfficeId: null,
				toOfficeId: currentOfficeId,
				reason: linkedDrNo ? `Linked delivery receipt ${linkedDrNo}` : "Initial acquisition",
				condition: "New",
				recordedById: createdById,
				remarks: this.encodeRemarks({ text: input.remarks?.trim() }),
				createdAt: now,
				updatedAt: now,
			})

			return created.assetTag
		})

		return this.get(createdAssetTag)
	}

	async listReferences(): Promise<AssetReferenceOutput> {
		const [userRows, officeRows, deliveryReceiptRows, assetClassificationRows] = await Promise.all([
			this.db
				.select({ id: users.id, name: users.name, role: users.role, officeId: users.officeId })
				.from(users)
				.orderBy(users.name),
			this.db.select({ id: offices.id, name: offices.name }).from(offices).orderBy(offices.name),
			this.db
				.select({
					drNo: deliveryReceipts.drNo,
					poNo: deliveryReceipts.poId,
					deliveryDate: deliveryReceipts.deliveryDate,
					status: deliveryReceipts.status,
					supplierName: suppliers.name,
				})
				.from(deliveryReceipts)
				.leftJoin(suppliers, eq(deliveryReceipts.supplierId, suppliers.id))
				.orderBy(desc(deliveryReceipts.deliveryDate), desc(deliveryReceipts.createdAt)),
			this.db
				.select({ classification: assetRecords.classification })
				.from(assetRecords)
				.orderBy(assetRecords.classification),
		])

		const officeById = new Map(officeRows.map(row => [row.id, row]))
		const classifications = new Set(DEFAULT_ASSET_CLASSIFICATIONS)
		for (const row of assetClassificationRows) {
			if (row.classification?.trim()) {
				classifications.add(row.classification.trim())
			}
		}

		return {
			users: userRows.map(row => ({
				id: row.id,
				name: row.name,
				role: this.humanizeRole(row.role),
				officeId: row.officeId ?? null,
				officeName: row.officeId ? (officeById.get(row.officeId)?.name ?? "") : "",
			})),
			offices: officeRows,
			deliveryReceipts: deliveryReceiptRows.map(row => ({
				id: row.drNo,
				drNo: row.drNo,
				poNo: row.poNo ? String(row.poNo) : "",
				supplierName: row.supplierName ?? "",
				deliveryDate: this.toDateOnly(row.deliveryDate),
				status: row.status,
			})),
			classifications: [...classifications].sort((left, right) => left.localeCompare(right)),
		}
	}

	async listLifecycleEvents(
		filters?: AssetLifecycleEventListInput
	): Promise<AssetLifecycleEventOutput[]> {
		const eventRows = await this.db
			.select()
			.from(assetLifecycleEvents)
			.orderBy(
				asc(assetLifecycleEvents.eventDate),
				asc(assetLifecycleEvents.createdAt),
				asc(assetLifecycleEvents.id)
			)

		if (eventRows.length === 0) return []

		const assetIds = [...new Set(eventRows.map(row => row.assetId))]
		const assetRows = await this.db
			.select()
			.from(assetRecords)
			.where(inArray(assetRecords.id, assetIds))

		const assetById = new Map(assetRows.map(row => [row.id, row]))
		const mappedEvents = await this.mapLifecycleEventRows(eventRows, assetById)

		return mappedEvents.filter(event => {
			if (filters?.assetTag && event.assetTag !== filters.assetTag) return false
			if (filters?.eventType && event.eventType !== filters.eventType) return false
			if (filters?.recordedById && event.recordedById !== filters.recordedById) return false
			if (!this.matchesDateRange(event.eventDate, filters?.dateFrom, filters?.dateTo)) return false
			if (filters?.search?.trim()) {
				const needle = filters.search.trim().toLowerCase()
				const haystack = [
					event.referenceNo,
					event.assetTag,
					event.assetDescription,
					event.reason,
					event.condition,
					event.remarks,
					event.fromHolderName,
					event.toHolderName,
					event.fromOfficeName,
					event.toOfficeName,
					event.recordedByName,
				]
					.join(" ")
					.toLowerCase()
				if (!haystack.includes(needle)) return false
			}
			return true
		})
	}

	async createLifecycleEvent(
		input: CreateAssetLifecycleEventInput
	): Promise<AssetLifecycleEventOutput> {
		const asset = await this.getAssetRow(input.assetTag)
		if (asset.status === "Disposed") {
			throw new BadRequestException("Disposed assets cannot receive new lifecycle events")
		}

		const allowedStatuses = ALLOWED_SOURCE_STATUSES[input.eventType]
		if (!allowedStatuses.includes(asset.status as AssetStatus)) {
			throw new BadRequestException(
				`${input.eventType} is not allowed when asset ${asset.assetTag} is ${asset.status}`
			)
		}

		const toHolderId = input.toHolderId?.trim() || null
		const toOfficeId = input.toOfficeId?.trim() || null
		const recordedById = input.recordedById?.trim() || null

		await Promise.all([
			toHolderId ? this.ensureUserExists(toHolderId, "toHolderId") : Promise.resolve(),
			toOfficeId ? this.ensureOfficeExists(toOfficeId, "toOfficeId") : Promise.resolve(),
			recordedById ? this.ensureUserExists(recordedById, "recordedById") : Promise.resolve(),
		])

		const nextStatus = STATUS_BY_EVENT_TYPE[input.eventType]
		const nextHolderId = this.resolveNextHolderId(input.eventType, asset, toHolderId)
		const nextOfficeId = this.resolveNextOfficeId(input.eventType, asset, toOfficeId)
		const eventDate = this.toRequiredDate(input.eventDate, "eventDate")
		const now = new Date()

		const eventId = await this.db.transaction(async tx => {
			const [created] = await tx
				.insert(assetLifecycleEvents)
				.values({
					assetId: asset.id,
					eventType: input.eventType,
					eventDate,
					fromHolderId: asset.currentHolderId ?? null,
					toHolderId: nextHolderId,
					fromOfficeId: asset.currentOfficeId ?? null,
					toOfficeId: nextOfficeId,
					reason: input.reason?.trim() || null,
					condition: input.condition?.trim() || null,
					recordedById,
					remarks: this.encodeRemarks({
						text: input.remarks?.trim(),
						expectedReturnDate: input.expectedReturnDate?.trim() || undefined,
					}),
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: assetLifecycleEvents.id })

			if (!created) {
				throw new Error(`Failed to create ${input.eventType.toLowerCase()} event`)
			}

			await tx
				.update(assetRecords)
				.set({
					status: nextStatus,
					currentHolderId: nextHolderId,
					currentOfficeId: nextOfficeId,
					updatedAt: now,
				})
				.where(eq(assetRecords.id, asset.id))

			return created.id
		})

		return this.getLifecycleEventById(eventId)
	}

	async listDisposals(filters?: AssetDisposalListInput): Promise<AssetDisposalOutput[]> {
		const rows = await this.db
			.select()
			.from(assetDisposalRecords)
			.orderBy(desc(assetDisposalRecords.disposalDate), desc(assetDisposalRecords.id))

		if (rows.length === 0) return []

		const assetIds = [...new Set(rows.map(row => row.assetId))]
		const assetRows = await this.db
			.select()
			.from(assetRecords)
			.where(inArray(assetRecords.id, assetIds))
		const assetById = new Map(assetRows.map(row => [row.id, row]))

		const disposalEvents = await this.listLifecycleEvents({ eventType: "Disposal" })
		const disposalEventByAssetId = new Map<number, AssetLifecycleEventOutput>()
		for (const event of disposalEvents) {
			disposalEventByAssetId.set(event.assetId, event)
		}

		const { userById } = await this.loadUserAndOfficeMaps({
			userIds: rows.flatMap(row => [row.approvedById, row.inspectionConfirmedById]),
			officeIds: [],
		})

		return rows
			.map(row => this.mapDisposalRow(row, assetById, userById, disposalEventByAssetId))
			.filter(disposal => {
				if (filters?.assetTag && disposal.assetTag !== filters.assetTag) return false
				if (filters?.disposalMethod && disposal.disposalMethod !== filters.disposalMethod) {
					return false
				}
				if (!this.matchesDateRange(disposal.disposalDate, filters?.dateFrom, filters?.dateTo)) {
					return false
				}
				if (filters?.search?.trim()) {
					const needle = filters.search.trim().toLowerCase()
					const haystack = [
						disposal.referenceNo,
						disposal.assetTag,
						disposal.assetDescription,
						disposal.disposalMethod,
						disposal.approvedByName,
						disposal.inspectionConfirmedByName,
						disposal.remarks,
					]
						.join(" ")
						.toLowerCase()
					if (!haystack.includes(needle)) return false
				}
				return true
			})
	}

	async createDisposal(input: CreateAssetDisposalInput): Promise<AssetDisposalOutput> {
		const asset = await this.getAssetRow(input.assetTag)
		if (asset.status === "Disposed") {
			throw new BadRequestException("Asset is already disposed")
		}

		const [existing] = await this.db
			.select({ id: assetDisposalRecords.id })
			.from(assetDisposalRecords)
			.where(eq(assetDisposalRecords.assetId, asset.id))
			.limit(1)

		if (existing) {
			throw new BadRequestException(`Asset ${asset.assetTag} already has a disposal record`)
		}

		const approvedById = input.approvedById?.trim() || null
		const inspectionConfirmedById = input.inspectionConfirmedById?.trim() || null
		const recordedById = input.recordedById?.trim() || approvedById

		await Promise.all([
			approvedById ? this.ensureUserExists(approvedById, "approvedById") : Promise.resolve(),
			inspectionConfirmedById
				? this.ensureUserExists(inspectionConfirmedById, "inspectionConfirmedById")
				: Promise.resolve(),
			recordedById ? this.ensureUserExists(recordedById, "recordedById") : Promise.resolve(),
		])

		const disposalDate = this.toRequiredDate(input.disposalDate, "disposalDate")
		const appraisedValue = this.toMoneyString(input.appraisedValue)
		const disposalProceeds = this.toMoneyString(input.disposalProceeds)
		const now = new Date()

		const disposalId = await this.db.transaction(async tx => {
			const [createdDisposal] = await tx
				.insert(assetDisposalRecords)
				.values({
					assetId: asset.id,
					disposalMethod: input.disposalMethod.trim(),
					disposalDate,
					appraisedValue,
					disposalProceeds,
					approvedById,
					inspectionConfirmedById,
					createdAt: now,
					updatedAt: now,
				})
				.returning({ id: assetDisposalRecords.id })

			if (!createdDisposal) {
				throw new Error("Failed to create disposal record")
			}

			const referenceNo = this.buildReferenceNo("Disposal", disposalDate, createdDisposal.id)

			await tx.insert(assetLifecycleEvents).values({
				assetId: asset.id,
				eventType: "Disposal",
				eventDate: disposalDate,
				fromHolderId: asset.currentHolderId ?? null,
				toHolderId: null,
				fromOfficeId: asset.currentOfficeId ?? null,
				toOfficeId: null,
				reason: input.disposalMethod.trim(),
				condition: "Disposed",
				recordedById,
				remarks: this.encodeRemarks({
					text: input.remarks?.trim(),
					referenceNo,
				}),
				createdAt: now,
				updatedAt: now,
			})

			await tx
				.update(assetRecords)
				.set({
					status: "Disposed",
					currentHolderId: null,
					currentOfficeId: null,
					updatedAt: now,
				})
				.where(eq(assetRecords.id, asset.id))

			return createdDisposal.id
		})

		return this.getDisposalById(disposalId)
	}

	async listAuditTrail(filters?: AssetAuditTrailListInput): Promise<AssetAuditTrailOutput[]> {
		const events = await this.listLifecycleEvents({
			assetTag: filters?.assetTag,
			eventType: filters?.eventType,
			recordedById: filters?.userId,
			dateFrom: filters?.dateFrom,
			dateTo: filters?.dateTo,
			search: filters?.search,
		})

		return [...events].sort((left, right) => this.compareEventsDesc(left, right))
	}

	private async getAssetRow(assetTag: string): Promise<AssetRow> {
		const [row] = await this.db
			.select()
			.from(assetRecords)
			.where(eq(assetRecords.assetTag, assetTag.trim()))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`Asset ${assetTag} not found`)
		}

		return row
	}

	private async getLifecycleEventById(eventId: number): Promise<AssetLifecycleEventOutput> {
		const [row] = await this.db
			.select()
			.from(assetLifecycleEvents)
			.where(eq(assetLifecycleEvents.id, eventId))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`Asset lifecycle event ${eventId} not found`)
		}

		const assetRows = await this.db
			.select()
			.from(assetRecords)
			.where(eq(assetRecords.id, row.assetId))
		const assetById = new Map(assetRows.map(asset => [asset.id, asset]))
		const [event] = await this.mapLifecycleEventRows([row], assetById)
		if (!event) {
			throw new NotFoundException(`Asset lifecycle event ${eventId} not found`)
		}
		return event
	}

	private async getDisposalById(disposalId: number): Promise<AssetDisposalOutput> {
		const [row] = await this.db
			.select()
			.from(assetDisposalRecords)
			.where(eq(assetDisposalRecords.id, disposalId))
			.limit(1)

		if (!row) {
			throw new NotFoundException(`Asset disposal ${disposalId} not found`)
		}

		const allDisposals = await this.listDisposals()
		const matched = allDisposals.find(item => item.id === disposalId)
		if (!matched) {
			throw new NotFoundException(`Asset disposal ${disposalId} not found`)
		}
		return matched
	}

	private async mapAssetRows(rows: AssetRow[]): Promise<AssetRecordOutput[]> {
		if (rows.length === 0) return []

		const assetIds = rows.map(row => row.id)
		const assetById = new Map(rows.map(row => [row.id, row]))

		const [eventRows, context] = await Promise.all([
			this.db
				.select()
				.from(assetLifecycleEvents)
				.where(inArray(assetLifecycleEvents.assetId, assetIds))
				.orderBy(
					asc(assetLifecycleEvents.eventDate),
					asc(assetLifecycleEvents.createdAt),
					asc(assetLifecycleEvents.id)
				),
			this.loadUserAndOfficeMaps({
				userIds: rows.flatMap(row => [row.currentHolderId, row.createdById]),
				officeIds: rows.map(row => row.currentOfficeId),
			}),
		])

		const mappedEvents = await this.mapLifecycleEventRows(eventRows, assetById)
		const latestEventByAssetId = new Map<number, AssetLifecycleEventOutput>()
		for (const event of mappedEvents) {
			latestEventByAssetId.set(event.assetId, event)
		}

		return rows.map(row =>
			this.mapAssetRow(row, latestEventByAssetId.get(row.id), context.userById, context.officeById)
		)
	}

	private async mapLifecycleEventRows(
		rows: AssetLifecycleEventRow[],
		assetById: Map<number, AssetRow>
	): Promise<AssetLifecycleEventOutput[]> {
		if (rows.length === 0) return []

		const { userById, officeById } = await this.loadUserAndOfficeMaps({
			userIds: rows.flatMap(row => [row.fromHolderId, row.toHolderId, row.recordedById]),
			officeIds: rows.flatMap(row => [row.fromOfficeId, row.toOfficeId]),
		})

		const mapped = rows.map(row => {
			const asset = assetById.get(row.assetId)
			const decodedRemarks = this.decodeRemarks(row.remarks)
			const recordedBy = row.recordedById ? userById.get(row.recordedById) : undefined
			return {
				id: row.id,
				assetId: row.assetId,
				assetTag: asset?.assetTag ?? "",
				assetDescription: asset?.description ?? "",
				eventType: row.eventType as AssetEventType,
				eventDate: this.toDateOnly(row.eventDate),
				referenceNo:
					decodedRemarks.referenceNo ??
					this.buildReferenceNo(row.eventType as AssetEventType, row.eventDate, row.id),
				fromStatus: null,
				toStatus: STATUS_BY_EVENT_TYPE[row.eventType as AssetEventType],
				fromHolderId: row.fromHolderId ?? null,
				fromHolderName: row.fromHolderId ? (userById.get(row.fromHolderId)?.name ?? "") : "",
				toHolderId: row.toHolderId ?? null,
				toHolderName: row.toHolderId ? (userById.get(row.toHolderId)?.name ?? "") : "",
				fromOfficeId: row.fromOfficeId ?? null,
				fromOfficeName: row.fromOfficeId ? (officeById.get(row.fromOfficeId)?.name ?? "") : "",
				toOfficeId: row.toOfficeId ?? null,
				toOfficeName: row.toOfficeId ? (officeById.get(row.toOfficeId)?.name ?? "") : "",
				reason: row.reason ?? "",
				condition: row.condition ?? "",
				expectedReturnDate: decodedRemarks.expectedReturnDate,
				recordedById: row.recordedById ?? null,
				recordedByName: recordedBy?.name ?? "",
				recordedByRole: this.humanizeRole(recordedBy?.role),
				remarks: decodedRemarks.text ?? "",
				createdAt: this.toTimestamp(row.createdAt),
				updatedAt: this.toTimestamp(row.updatedAt),
			} satisfies AssetLifecycleEventOutput
		})

		return this.attachStatusTransitions(mapped)
	}

	private attachStatusTransitions(
		events: AssetLifecycleEventOutput[]
	): AssetLifecycleEventOutput[] {
		const sorted = [...events].sort((left, right) => this.compareEventsAsc(left, right))
		const transitionedById = new Map<number, AssetLifecycleEventOutput>()
		const previousStatusByAssetId = new Map<number, AssetStatus | null>()

		for (const event of sorted) {
			const previousStatus = previousStatusByAssetId.get(event.assetId) ?? null
			const nextEvent = { ...event, fromStatus: previousStatus }
			previousStatusByAssetId.set(event.assetId, event.toStatus)
			transitionedById.set(event.id, nextEvent)
		}

		return events.map(event => transitionedById.get(event.id) ?? event)
	}

	private mapAssetRow(
		row: AssetRow,
		latestEvent: AssetLifecycleEventOutput | undefined,
		userById: Map<string, UserRow>,
		officeById: Map<string, OfficeRow>
	): AssetRecordOutput {
		const depreciation = this.buildDepreciationPreview(
			this.toMoneyNumber(row.acquisitionCost),
			row.acquisitionDate,
			row.usefulLifeMonths ?? 0
		)

		return {
			id: row.assetTag,
			assetTag: row.assetTag,
			description: row.description,
			classification: row.classification ?? "",
			acquisitionDate: this.toDateOnly(row.acquisitionDate),
			acquisitionCost: this.toMoneyString(row.acquisitionCost),
			residualValue: this.toMoneyString(depreciation.residualValue),
			usefulLifeMonths: row.usefulLifeMonths ?? 0,
			linkedDrNo: row.linkedDrNo ?? "",
			status: row.status as AssetStatus,
			currentHolderId: row.currentHolderId ?? null,
			currentHolderName: row.currentHolderId ? (userById.get(row.currentHolderId)?.name ?? "") : "",
			currentOfficeId: row.currentOfficeId ?? null,
			currentOfficeName: row.currentOfficeId
				? (officeById.get(row.currentOfficeId)?.name ?? "")
				: "",
			createdById: row.createdById ?? null,
			createdByName: row.createdById ? (userById.get(row.createdById)?.name ?? "") : "",
			monthlyDepreciation: this.toMoneyString(depreciation.monthlyDepreciation),
			accumulatedDepreciation: this.toMoneyString(depreciation.accumulatedDepreciation),
			bookValue: this.toMoneyString(depreciation.bookValue),
			remainingMonths: depreciation.remainingMonths,
			remainingYears: depreciation.remainingYears,
			isFullyDepreciated: depreciation.isFullyDepreciated,
			latestEvent,
			depreciationSchedule: depreciation.depreciationSchedule,
			createdAt: this.toTimestamp(row.createdAt),
			updatedAt: this.toTimestamp(row.updatedAt),
		}
	}

	private mapDisposalRow(
		row: AssetDisposalRow,
		assetById: Map<number, AssetRow>,
		userById: Map<string, UserRow>,
		disposalEventByAssetId: Map<number, AssetLifecycleEventOutput>
	): AssetDisposalOutput {
		const asset = assetById.get(row.assetId)
		const linkedEvent = disposalEventByAssetId.get(row.assetId)

		return {
			id: row.id,
			assetId: row.assetId,
			assetTag: asset?.assetTag ?? "",
			assetDescription: asset?.description ?? "",
			referenceNo:
				linkedEvent?.referenceNo ??
				this.buildReferenceNo("Disposal", row.disposalDate ?? row.createdAt, row.id),
			disposalMethod: row.disposalMethod ?? "",
			disposalDate: this.toDateOnly(row.disposalDate),
			appraisedValue: this.toMoneyString(row.appraisedValue),
			disposalProceeds: this.toMoneyString(row.disposalProceeds),
			approvedById: row.approvedById ?? null,
			approvedByName: row.approvedById ? (userById.get(row.approvedById)?.name ?? "") : "",
			inspectionConfirmedById: row.inspectionConfirmedById ?? null,
			inspectionConfirmedByName: row.inspectionConfirmedById
				? (userById.get(row.inspectionConfirmedById)?.name ?? "")
				: "",
			recordedById: linkedEvent?.recordedById ?? null,
			recordedByName: linkedEvent?.recordedByName ?? "",
			remarks: linkedEvent?.remarks ?? "",
			status: (asset?.status as AssetStatus | undefined) ?? "Disposed",
			createdAt: this.toTimestamp(row.createdAt),
			updatedAt: this.toTimestamp(row.updatedAt),
		}
	}

	private async loadUserAndOfficeMaps(params: {
		userIds: Array<string | null | undefined>
		officeIds: Array<string | null | undefined>
	}) {
		const userIds = [...new Set(params.userIds.filter((value): value is string => Boolean(value)))]
		const seedOfficeIds = [
			...new Set(params.officeIds.filter((value): value is string => Boolean(value))),
		]

		const userRows: UserRow[] = userIds.length
			? await this.db
					.select({ id: users.id, name: users.name, role: users.role, officeId: users.officeId })
					.from(users)
					.where(inArray(users.id, userIds))
			: []

		const officeIds = [
			...new Set([
				...seedOfficeIds,
				...userRows.map(row => row.officeId).filter((value): value is string => Boolean(value)),
			]),
		]

		const officeRows: OfficeRow[] = officeIds.length
			? await this.db
					.select({ id: offices.id, name: offices.name })
					.from(offices)
					.where(inArray(offices.id, officeIds))
			: []

		return {
			userById: new Map(userRows.map(row => [row.id, row])),
			officeById: new Map(officeRows.map(row => [row.id, row])),
		}
	}

	private async ensureUserExists(userId: string, fieldLabel: string) {
		const [row] = await this.db
			.select({ id: users.id })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1)

		if (!row) {
			throw new BadRequestException(`Unknown ${fieldLabel}: ${userId}`)
		}
	}

	private async ensureOfficeExists(officeId: string, fieldLabel: string) {
		const [row] = await this.db
			.select({ id: offices.id })
			.from(offices)
			.where(eq(offices.id, officeId))
			.limit(1)

		if (!row) {
			throw new BadRequestException(`Unknown ${fieldLabel}: ${officeId}`)
		}
	}

	private async ensureDeliveryReceiptExists(drNo: string) {
		const [row] = await this.db
			.select({ drNo: deliveryReceipts.drNo })
			.from(deliveryReceipts)
			.where(eq(deliveryReceipts.drNo, drNo))
			.limit(1)

		if (!row) {
			throw new BadRequestException(`Unknown linkedDrNo: ${drNo}`)
		}
	}

	private async resolveDefaultOfficeId() {
		const [office] = await this.db
			.select({ id: offices.id })
			.from(offices)
			.where(eq(offices.name, "Supply and Property Office"))
			.limit(1)

		return office?.id ?? null
	}

	private resolveNextHolderId(
		eventType: CreateAssetLifecycleEventInput["eventType"],
		asset: AssetRow,
		toHolderId: string | null
	) {
		if (eventType === "Issuance") return toHolderId
		if (eventType === "Transfer") return toHolderId ?? asset.currentHolderId ?? null
		if (eventType === "Return" || eventType === "Pullout") return null
		return asset.currentHolderId ?? null
	}

	private resolveNextOfficeId(
		eventType: CreateAssetLifecycleEventInput["eventType"],
		asset: AssetRow,
		toOfficeId: string | null
	) {
		if (eventType === "Issuance") return toOfficeId
		if (eventType === "Transfer") return toOfficeId ?? asset.currentOfficeId ?? null
		if (eventType === "Return") return toOfficeId ?? asset.currentOfficeId ?? null
		if (eventType === "Pullout") return asset.currentOfficeId ?? null
		return asset.currentOfficeId ?? null
	}

	private buildDepreciationPreview(
		acquisitionCost: number,
		acquisitionDate: Date | null,
		usefulLifeMonths: number
	): DepreciationPreview {
		if (!acquisitionDate || acquisitionCost <= 0 || usefulLifeMonths <= 0) {
			return {
				monthlyDepreciation: 0,
				residualValue: 0,
				accumulatedDepreciation: 0,
				bookValue: acquisitionCost,
				remainingMonths: usefulLifeMonths,
				remainingYears: usefulLifeMonths > 0 ? Math.ceil(usefulLifeMonths / 12) : 0,
				isFullyDepreciated: false,
				depreciationSchedule: [],
			}
		}

		const residualValue = acquisitionCost * 0.1
		const maxDepreciable = acquisitionCost - residualValue
		const monthlyDepreciation = usefulLifeMonths > 0 ? maxDepreciable / usefulLifeMonths : 0
		const monthsElapsed = Math.max(0, this.getMonthsElapsed(acquisitionDate, new Date()))
		const accumulatedDepreciation = Math.min(maxDepreciable, monthsElapsed * monthlyDepreciation)
		const bookValue = Math.max(acquisitionCost - accumulatedDepreciation, residualValue)
		const remainingMonths = usefulLifeMonths - monthsElapsed
		const remainingYears =
			remainingMonths >= 0
				? Math.floor(remainingMonths / 12)
				: -Math.floor(Math.abs(remainingMonths) / 12)

		return {
			monthlyDepreciation: this.roundToTwo(monthlyDepreciation),
			residualValue: this.roundToTwo(residualValue),
			accumulatedDepreciation: this.roundToTwo(accumulatedDepreciation),
			bookValue: this.roundToTwo(bookValue),
			remainingMonths,
			remainingYears,
			isFullyDepreciated: accumulatedDepreciation >= maxDepreciable,
			depreciationSchedule: this.generateDepreciationSchedule(
				acquisitionCost,
				residualValue,
				usefulLifeMonths,
				acquisitionDate
			),
		}
	}

	private generateDepreciationSchedule(
		acquisitionCost: number,
		residualValue: number,
		usefulLifeMonths: number,
		acquisitionDate: Date
	): DepreciationScheduleEntry[] {
		if (acquisitionCost <= 0 || usefulLifeMonths <= 0) return []

		const monthlyDepreciation = (acquisitionCost - residualValue) / usefulLifeMonths
		const entries: DepreciationScheduleEntry[] = []
		let accumulatedDepreciation = 0

		for (let monthNumber = 1; monthNumber <= usefulLifeMonths; monthNumber += 1) {
			const periodDate = this.addMonths(acquisitionDate, monthNumber - 1)
			const isLastMonth = monthNumber === usefulLifeMonths
			const thisMonthDepreciation = isLastMonth
				? acquisitionCost - residualValue - accumulatedDepreciation
				: monthlyDepreciation

			accumulatedDepreciation += thisMonthDepreciation
			const bookValue = Math.max(acquisitionCost - accumulatedDepreciation, residualValue)

			entries.push({
				period: `${periodDate.getFullYear()}-${String(periodDate.getMonth() + 1).padStart(2, "0")}`,
				monthNumber,
				monthlyDepreciation: this.roundToTwo(thisMonthDepreciation),
				accumulatedDepreciation: this.roundToTwo(accumulatedDepreciation),
				bookValue: this.roundToTwo(bookValue),
			})
		}

		return entries
	}

	private encodeRemarks(payload: EncodedRemarksPayload) {
		const normalized: EncodedRemarksPayload = {}
		if (payload.text?.trim()) normalized.text = payload.text.trim()
		if (payload.expectedReturnDate?.trim()) {
			normalized.expectedReturnDate = payload.expectedReturnDate.trim()
		}
		if (payload.referenceNo?.trim()) normalized.referenceNo = payload.referenceNo.trim()
		return Object.keys(normalized).length > 0 ? JSON.stringify(normalized) : null
	}

	private decodeRemarks(raw: string | null | undefined): EncodedRemarksPayload {
		if (!raw) return {}
		try {
			const parsed = JSON.parse(raw) as EncodedRemarksPayload
			if (parsed && typeof parsed === "object") {
				return {
					text: typeof parsed.text === "string" ? parsed.text : undefined,
					expectedReturnDate:
						typeof parsed.expectedReturnDate === "string" ? parsed.expectedReturnDate : undefined,
					referenceNo: typeof parsed.referenceNo === "string" ? parsed.referenceNo : undefined,
				}
			}
		} catch {
			return { text: raw }
		}
		return { text: raw }
	}

	private buildReferenceNo(eventType: AssetEventType, date: Date | null | undefined, id: number) {
		const eventDate = date ?? new Date()
		return `${EVENT_PREFIXES[eventType]}-${eventDate.getFullYear()}-${String(id).padStart(5, "0")}`
	}

	private matchesDateRange(dateValue: string, from?: string, to?: string) {
		const current = this.toTimestampMillis(dateValue)
		if (from && current < this.toTimestampMillis(from)) return false
		if (to && current > this.toTimestampMillis(to, true)) return false
		return true
	}

	private compareEventsAsc(left: AssetLifecycleEventOutput, right: AssetLifecycleEventOutput) {
		const dateDiff =
			this.toTimestampMillis(left.eventDate) - this.toTimestampMillis(right.eventDate)
		if (dateDiff !== 0) return dateDiff
		const createdDiff =
			this.toTimestampMillis(left.createdAt) - this.toTimestampMillis(right.createdAt)
		if (createdDiff !== 0) return createdDiff
		return left.id - right.id
	}

	private compareEventsDesc(left: AssetLifecycleEventOutput, right: AssetLifecycleEventOutput) {
		return this.compareEventsAsc(right, left)
	}

	private toRequiredDate(value: string | undefined, fieldLabel: string) {
		if (!value?.trim()) {
			throw new BadRequestException(`${fieldLabel} is required`)
		}
		const parsed = new Date(value)
		if (Number.isNaN(parsed.getTime())) {
			throw new BadRequestException(`Invalid ${fieldLabel}: ${value}`)
		}
		return parsed
	}

	private toDateOnly(value: Date | null | undefined) {
		return value ? value.toISOString().slice(0, 10) : ""
	}

	private toTimestamp(value: Date | null | undefined) {
		return value ? value.toISOString() : ""
	}

	private toTimestampMillis(value: string, endOfDay = false) {
		const normalized = value.length <= 10 && endOfDay ? `${value}T23:59:59.999Z` : value
		const parsed = new Date(normalized)
		return parsed.getTime()
	}

	private toMoneyNumber(value: string | number | null | undefined) {
		const parsed = Number(value ?? 0)
		return Number.isFinite(parsed) ? parsed : 0
	}

	private toMoneyString(value: string | number | null | undefined) {
		return this.roundToTwo(this.toMoneyNumber(value)).toFixed(2)
	}

	private roundToTwo(value: number) {
		return Math.round(value * 100) / 100
	}

	private addMonths(date: Date, months: number) {
		const next = new Date(date)
		next.setMonth(next.getMonth() + months)
		return next
	}

	private getMonthsElapsed(startDate: Date, endDate: Date) {
		const yearsDiff = endDate.getFullYear() - startDate.getFullYear()
		const monthsDiff = endDate.getMonth() - startDate.getMonth()
		return yearsDiff * 12 + monthsDiff
	}

	private humanizeRole(role: string | null | undefined) {
		if (!role) return ""
		return role
			.split("_")
			.map(part => part.charAt(0).toUpperCase() + part.slice(1))
			.join(" ")
	}
}
