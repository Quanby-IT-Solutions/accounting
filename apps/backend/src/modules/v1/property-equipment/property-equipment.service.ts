import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, eq, inArray } from "drizzle-orm"

import {
	ppeCents,
	ppeDepreciationSchedule,
	ppeMoney,
	propertyEquipmentSchema,
	type PropertyEquipmentAsset,
	type PropertyEquipmentCommand,
	type PropertyEquipmentEvent,
	type PropertyEquipmentWorkspace,
} from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import {
	chartOfAccounts,
	financeChartAccounts,
	gamPageCollections,
	glJournalEntries,
	glJournalEntryLines,
} from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"

import {
	CanonicalPostingService,
	type CanonicalJournalLine,
} from "../accounting-engine/canonical-posting.service"

const moduleKey = "cas:property-equipment"
const empty = (): PropertyEquipmentWorkspace => ({ assets: [] })
type Transaction = Parameters<Parameters<ReturnType<typeof createDBClient>["transaction"]>[0]>[0]
type AccountType = typeof chartOfAccounts.$inferSelect.accountType
type AccountRequirement = [code: string | undefined, type: AccountType, label: string]

function scope(companyId: string) {
	return and(
		eq(gamPageCollections.moduleKey, moduleKey),
		eq(gamPageCollections.collectionKey, companyId)
	)
}

function read(payload: unknown) {
	const result = propertyEquipmentSchema.safeParse(payload)
	if (!result.success)
		throw new ServiceUnavailableException("Saved property records could not be read.")
	return result.data
}

@Injectable()
export class PropertyEquipmentService {
	private readonly db = createDBClient()

	constructor(private readonly canonical: CanonicalPostingService) {}

	private async actor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		if (!actor.isAdmin && actor.branchId != null)
			throw new ForbiddenException("Company-wide property accounting access is required.")
		return actor
	}

	async get(actorId: string) {
		const actor = await this.actor(actorId)
		const [row] = await this.db
			.select()
			.from(gamPageCollections)
			.where(scope(actor.companyId))
			.limit(1)
		return row ? read(row.payload) : empty()
	}

	async change(command: PropertyEquipmentCommand, actorId: string) {
		const actor = await this.actor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Property accounting access is required.")
		return this.db.transaction(async tx => {
			await tx
				.insert(gamPageCollections)
				.values({
					moduleKey,
					collectionKey: actor.companyId,
					payload: empty(),
					updatedBy: actor.id,
				})
				.onConflictDoNothing()
			const [row] = await tx
				.select()
				.from(gamPageCollections)
				.where(scope(actor.companyId))
				.for("update")
			const state = read(row?.payload)
			let asset = state.assets.find(item => item.id === command.id)
			let event: PropertyEquipmentEvent | undefined
			if (command.action === "register") {
				if (asset) return state
				asset = await this.register(tx, actor.companyId, command, state)
				state.assets.unshift(asset)
			} else {
				if (!asset) throw new NotFoundException("Property item was not found.")
				if (
					"operationId" in command &&
					asset.events.some(e => e.operationId === command.operationId)
				)
					return state
				if (
					command.action === "depreciate" &&
					asset.events.some(e => e.kind === "depreciation" && e.period === command.period)
				)
					return state
				if (asset.events.some(e => e.kind === "disposal"))
					throw new ConflictException("This asset is already disposed.")
				event = await this.recordEvent(tx, actor, command, asset)
				asset.events.push(event)
			}
			await tx
				.update(gamPageCollections)
				.set({
					payload: state,
					updatedBy: actor.id,
					updatedAt: new Date(),
				})
				.where(scope(actor.companyId))
			const journalEntryId = event && "journalEntryId" in event ? event.journalEntryId : null
			await recordWorkspaceAudit(tx, {
				companyId: actor.companyId,
				userId: actor.id,
				userName: actor.name,
				module: "property-equipment",
				action: journalEntryId ? "post" : event ? "update" : "create",
				entityName: "Property equipment asset",
				entityId: command.id,
				reference: event?.reference ?? asset.assetNo,
				activity: `Property ${command.action} for ${asset.assetNo}.`,
				newValues: { assetNo: asset.assetNo, ...(event ?? {}), journalEntryId },
			})
			return state
		})
	}

	private async register(
		tx: Transaction,
		companyId: string,
		command: Extract<PropertyEquipmentCommand, { action: "register" }>,
		state: PropertyEquipmentWorkspace
	): Promise<PropertyEquipmentAsset> {
		const input = command.asset
		const assetNo = input.assetNo.toUpperCase()
		if (state.assets.some(asset => asset.assetNo === assetNo))
			throw new ConflictException("This property number is already registered.")
		if (input.acquiredOn < "1900-01-01")
			throw new BadRequestException("Enter an acquisition date in 1900 or later.")
		parsePhilippineBusinessDate(input.acquiredOn, "Acquisition date")
		if (ppeCents(input.cost) <= 0n || ppeCents(input.residual) > ppeCents(input.cost))
			throw new BadRequestException(
				"Acquisition cost must be positive and residual value cannot exceed cost."
			)
		await this.validateAccounts(tx, companyId, [
			[input.assetAccount, "asset", "Asset"],
			[input.accumulatedAccount, "contra_asset", "Accumulated depreciation"],
			[input.expenseAccount, "expense", "Depreciation expense"],
		])
		if (input.acquisitionJournalEntryId) {
			const lines = await tx
				.select({
					debit: glJournalEntryLines.debitAmount,
					credit: glJournalEntryLines.creditAmount,
				})
				.from(glJournalEntries)
				.innerJoin(glJournalEntryLines, eq(glJournalEntryLines.entryId, glJournalEntries.id))
				.innerJoin(financeChartAccounts, eq(financeChartAccounts.id, glJournalEntryLines.accountId))
				.where(
					and(
						eq(glJournalEntries.id, input.acquisitionJournalEntryId),
						eq(glJournalEntries.companyId, companyId),
						eq(glJournalEntries.status, "Posted"),
						eq(financeChartAccounts.accountCode, input.assetAccount)
					)
				)
			const value = lines.reduce(
				(total, line) => total + ppeCents(line.debit) - ppeCents(line.credit),
				0n
			)
			if (value < ppeCents(input.cost))
				throw new BadRequestException(
					"Select a posted company journal with the acquisition cost on this asset account."
				)
		}
		return { id: command.id, ...input, assetNo, events: [] }
	}

	private async recordEvent(
		tx: Transaction,
		actor: Awaited<ReturnType<PropertyEquipmentService["actor"]>>,
		command: Exclude<PropertyEquipmentCommand, { action: "register" }>,
		asset: PropertyEquipmentAsset
	): Promise<PropertyEquipmentEvent> {
		if (command.action === "depreciate") {
			const scheduled = ppeDepreciationSchedule(asset).find(
				row => !row.posted && ppeCents(row.amount) > 0n
			)
			if (!scheduled || scheduled.period !== command.period)
				throw new ConflictException("Post depreciation in the order shown on the schedule.")
			const entryDate = parsePhilippineBusinessDate(scheduled.date, "Depreciation date")
			const reference = `${asset.assetNo} ${command.period}`
			const { journalEntryId } = await this.canonical.postWithinTransaction(tx, {
				companyId: actor.companyId,
				entryDate,
				sourceModule: "property-equipment",
				sourceDocumentType: "ppe_depreciation",
				sourceDocumentId: `${asset.id}:${command.period}`,
				sourceReference: reference,
				description: `Depreciation for ${reference}`,
				postedById: actor.id,
				lines: [
					{ accountCode: asset.expenseAccount, debit: scheduled.amount, credit: "0" },
					{ accountCode: asset.accumulatedAccount, debit: "0", credit: scheduled.amount },
				],
			})
			return {
				kind: "depreciation",
				operationId: randomUUID(),
				date: scheduled.date,
				reference,
				period: command.period,
				amount: scheduled.amount,
				journalEntryId,
			}
		}
		const entryDate = parsePhilippineBusinessDate(command.date, "Transaction date")
		if (command.date < asset.acquiredOn || asset.events.some(event => event.date > command.date))
			throw new BadRequestException(
				"Date cannot precede acquisition or a recorded property transaction."
			)
		if (command.action === "transfer") {
			const event = {
				kind: "transfer" as const,
				operationId: command.operationId,
				date: command.date,
				reference: command.reference,
				fromLocation: asset.location,
				fromCustodian: asset.custodian,
				location: command.location,
				custodian: command.custodian,
			}
			asset.location = command.location
			asset.custodian = command.custodian
			return event
		}
		if (
			ppeDepreciationSchedule(asset).some(
				row => row.period < command.date.slice(0, 7) && !row.posted && ppeCents(row.amount) > 0n
			)
		)
			throw new ConflictException("Post any due depreciation in earlier periods before disposal.")
		const cost = ppeCents(asset.cost)
		const accumulated = asset.events.reduce(
			(total, event) => total + (event.kind === "depreciation" ? ppeCents(event.amount) : 0n),
			0n
		)
		const bookValue = cost - accumulated
		const proceeds = ppeCents(command.proceeds)
		if ((command.method === "Sale") !== proceeds > 0n)
			throw new BadRequestException(
				"A sale requires positive proceeds. A donation or write-off has zero proceeds."
			)
		const requirements: AccountRequirement[] = [[asset.assetAccount, "asset", "Asset"]]
		if (accumulated > 0n)
			requirements.push([asset.accumulatedAccount, "contra_asset", "Accumulated depreciation"])
		if (proceeds > 0n) requirements.push([command.cashAccount, "asset", "Cash"])
		if (bookValue > proceeds) requirements.push([command.lossAccount, "expense", "Disposal loss"])
		if (proceeds > bookValue) requirements.push([command.gainAccount, "income", "Disposal gain"])
		await this.validateAccounts(tx, actor.companyId, requirements)
		const lines: CanonicalJournalLine[] = [
			{ accountCode: asset.assetAccount, debit: "0", credit: asset.cost },
		]
		if (accumulated > 0n)
			lines.push({
				accountCode: asset.accumulatedAccount,
				debit: ppeMoney(accumulated),
				credit: "0",
			})
		if (proceeds > 0n)
			lines.push({ accountCode: command.cashAccount, debit: ppeMoney(proceeds), credit: "0" })
		if (bookValue > proceeds)
			lines.push({
				accountCode: command.lossAccount,
				debit: ppeMoney(bookValue - proceeds),
				credit: "0",
			})
		if (proceeds > bookValue)
			lines.push({
				accountCode: command.gainAccount,
				debit: "0",
				credit: ppeMoney(proceeds - bookValue),
			})
		const { journalEntryId } = await this.canonical.postWithinTransaction(tx, {
			companyId: actor.companyId,
			entryDate,
			sourceModule: "property-equipment",
			sourceDocumentType: "ppe_disposal",
			sourceDocumentId: asset.id,
			sourceReference: command.reference,
			description: `${command.method} of ${asset.assetNo}`,
			postedById: actor.id,
			lines,
		})
		return {
			kind: "disposal",
			operationId: command.operationId,
			date: command.date,
			reference: command.reference,
			method: command.method,
			proceeds: ppeMoney(proceeds),
			bookValue: ppeMoney(bookValue),
			journalEntryId,
		}
	}

	private async validateAccounts(
		tx: Transaction,
		companyId: string,
		requirements: AccountRequirement[]
	) {
		const codes = requirements.flatMap(([code]) => (code ? [code] : []))
		if (codes.length !== requirements.length || new Set(codes).size !== codes.length)
			throw new BadRequestException("Enter distinct accounts for the applicable posting lines.")
		const accounts = await tx
			.select()
			.from(chartOfAccounts)
			.where(
				and(
					eq(chartOfAccounts.companyId, companyId),
					eq(chartOfAccounts.isActive, true),
					eq(chartOfAccounts.isPostingAccount, true),
					inArray(chartOfAccounts.accountCode, codes)
				)
			)
		for (const [code, type, label] of requirements)
			if (!accounts.some(account => account.accountCode === code && account.accountType === type))
				throw new BadRequestException(
					`${label} requires an active ${type.replace("_", " ")} posting account.`
				)
	}
}
