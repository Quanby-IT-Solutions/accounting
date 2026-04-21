import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { referenceTableEntries, systemConfigEntries } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type SystemConfigEntryOutput = V1Outputs["systemConfigEntries"]["list"][number]
type SystemConfigEntryListInput = NonNullable<V1Inputs["systemConfigEntries"]["list"]>
type SystemConfigEntryCreateInput = V1Inputs["systemConfigEntries"]["create"]
type SystemConfigEntryUpdateInput = V1Inputs["systemConfigEntries"]["update"]

type ReferenceTableEntryOutput = V1Outputs["referenceTableEntries"]["list"][number]
type ReferenceTableEntryListInput = NonNullable<V1Inputs["referenceTableEntries"]["list"]>
type ReferenceTableEntryCreateInput = V1Inputs["referenceTableEntries"]["create"]
type ReferenceTableEntryUpdateInput = V1Inputs["referenceTableEntries"]["update"]

type SystemConfigEntryRow = typeof systemConfigEntries.$inferSelect
type ReferenceTableEntryRow = typeof referenceTableEntries.$inferSelect

@Injectable()
export class SystemConfigurabilityService {
	private readonly db = createDBClient()

	async listConfigEntries(input: SystemConfigEntryListInput): Promise<SystemConfigEntryOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			search
				? or(
						ilike(systemConfigEntries.configKey, `%${search}%`),
						ilike(systemConfigEntries.configGroup, `%${search}%`),
						ilike(systemConfigEntries.label, `%${search}%`)
					)
				: undefined,
			input.configGroup ? eq(systemConfigEntries.configGroup, input.configGroup.trim()) : undefined,
		].filter(Boolean)

		const query = this.db.select().from(systemConfigEntries)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(asc(systemConfigEntries.configGroup), asc(systemConfigEntries.configKey))
				: await query.orderBy(
						asc(systemConfigEntries.configGroup),
						asc(systemConfigEntries.configKey)
					)

		return rows.map(row => this.mapSystemConfigEntry(row))
	}

	async createConfigEntry(input: SystemConfigEntryCreateInput): Promise<SystemConfigEntryOutput> {
		const configKey = input.configKey.trim()
		const [existing] = await this.db
			.select({ id: systemConfigEntries.id })
			.from(systemConfigEntries)
			.where(eq(systemConfigEntries.configKey, configKey))
			.limit(1)

		if (existing) {
			throw new ConflictException(`System config entry ${configKey} already exists.`)
		}

		const [created] = await this.db
			.insert(systemConfigEntries)
			.values({
				configKey,
				configValue: this.normalizeNullableText(input.configValue),
				configGroup: this.normalizeNullableText(input.configGroup),
				label: this.normalizeNullableText(input.label),
				description: this.normalizeNullableText(input.description),
				updatedById: this.normalizeNullableText(input.updatedById),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create system config entry.")
		return this.mapSystemConfigEntry(created)
	}

	async updateConfigEntry(input: SystemConfigEntryUpdateInput): Promise<SystemConfigEntryOutput> {
		const existing = await this.getSystemConfigEntryRow(input.id)
		const nextConfigKey = input.configKey?.trim() ?? existing.configKey

		if (nextConfigKey !== existing.configKey) {
			const [duplicate] = await this.db
				.select({ id: systemConfigEntries.id })
				.from(systemConfigEntries)
				.where(eq(systemConfigEntries.configKey, nextConfigKey))
				.limit(1)

			if (duplicate) {
				throw new ConflictException(`System config entry ${nextConfigKey} already exists.`)
			}
		}

		const [updated] = await this.db
			.update(systemConfigEntries)
			.set({
				configKey: nextConfigKey,
				configValue:
					input.configValue === undefined
						? existing.configValue
						: this.normalizeNullableText(input.configValue),
				configGroup:
					input.configGroup === undefined
						? existing.configGroup
						: this.normalizeNullableText(input.configGroup),
				label: input.label === undefined ? existing.label : this.normalizeNullableText(input.label),
				description:
					input.description === undefined
						? existing.description
						: this.normalizeNullableText(input.description),
				updatedById:
					input.updatedById === undefined
						? existing.updatedById
						: this.normalizeNullableText(input.updatedById),
				updatedAt: new Date(),
			})
			.where(eq(systemConfigEntries.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`System config entry #${input.id} not found.`)
		return this.mapSystemConfigEntry(updated)
	}

	async deleteConfigEntry(id: number) {
		await this.getSystemConfigEntryRow(id)
		await this.db.delete(systemConfigEntries).where(eq(systemConfigEntries.id, id))
		return { message: "System config entry deleted successfully", id }
	}

	async listReferenceEntries(
		input: ReferenceTableEntryListInput
	): Promise<ReferenceTableEntryOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			input.tableName
				? eq(referenceTableEntries.tableName, input.tableName.trim().toLowerCase())
				: undefined,
			search
				? or(
						ilike(referenceTableEntries.tableName, `%${search}%`),
						ilike(referenceTableEntries.entryCode, `%${search}%`),
						ilike(referenceTableEntries.entryLabel, `%${search}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(referenceTableEntries.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(referenceTableEntries)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(
							asc(referenceTableEntries.tableName),
							asc(referenceTableEntries.sortOrder),
							asc(referenceTableEntries.entryLabel)
						)
				: await query.orderBy(
						asc(referenceTableEntries.tableName),
						asc(referenceTableEntries.sortOrder),
						asc(referenceTableEntries.entryLabel)
					)

		return rows.map(row => this.mapReferenceTableEntry(row))
	}

	async createReferenceEntry(
		input: ReferenceTableEntryCreateInput
	): Promise<ReferenceTableEntryOutput> {
		const tableName = input.tableName.trim().toLowerCase()
		const entryCode = input.entryCode.trim().toUpperCase()
		await this.ensureUniqueReferenceEntry(tableName, entryCode)

		const [created] = await this.db
			.insert(referenceTableEntries)
			.values({
				tableName,
				entryCode,
				entryLabel: input.entryLabel.trim(),
				sortOrder: input.sortOrder ?? 0,
				isActive: input.isActive ?? true,
				createdById: this.normalizeNullableText(input.createdById),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create reference table entry.")
		return this.mapReferenceTableEntry(created)
	}

	async updateReferenceEntry(
		input: ReferenceTableEntryUpdateInput
	): Promise<ReferenceTableEntryOutput> {
		const existing = await this.getReferenceTableEntryRow(input.id)
		const nextTableName = input.tableName?.trim().toLowerCase() ?? existing.tableName
		const nextEntryCode = input.entryCode?.trim().toUpperCase() ?? existing.entryCode

		if (nextTableName !== existing.tableName || nextEntryCode !== existing.entryCode) {
			await this.ensureUniqueReferenceEntry(nextTableName, nextEntryCode, input.id)
		}

		const [updated] = await this.db
			.update(referenceTableEntries)
			.set({
				tableName: nextTableName,
				entryCode: nextEntryCode,
				entryLabel: input.entryLabel?.trim() ?? existing.entryLabel,
				sortOrder: input.sortOrder ?? existing.sortOrder,
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(referenceTableEntries.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Reference table entry #${input.id} not found.`)
		return this.mapReferenceTableEntry(updated)
	}

	async deactivateReferenceEntry(id: number): Promise<ReferenceTableEntryOutput> {
		const existing = await this.getReferenceTableEntryRow(id)
		if (!existing.isActive) return this.mapReferenceTableEntry(existing)

		const [updated] = await this.db
			.update(referenceTableEntries)
			.set({ isActive: false, updatedAt: new Date() })
			.where(eq(referenceTableEntries.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Reference table entry #${id} not found.`)
		return this.mapReferenceTableEntry(updated)
	}

	private mapSystemConfigEntry(row: SystemConfigEntryRow): SystemConfigEntryOutput {
		return {
			id: row.id,
			configKey: row.configKey,
			configValue: row.configValue ?? null,
			configGroup: row.configGroup ?? null,
			label: row.label ?? null,
			description: row.description ?? null,
			updatedById: row.updatedById ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapReferenceTableEntry(row: ReferenceTableEntryRow): ReferenceTableEntryOutput {
		return {
			id: row.id,
			tableName: row.tableName,
			entryCode: row.entryCode,
			entryLabel: row.entryLabel,
			sortOrder: row.sortOrder,
			isActive: row.isActive,
			createdById: row.createdById ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async getSystemConfigEntryRow(id: number) {
		const [row] = await this.db
			.select()
			.from(systemConfigEntries)
			.where(eq(systemConfigEntries.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`System config entry #${id} not found.`)
		return row
	}

	private async getReferenceTableEntryRow(id: number) {
		const [row] = await this.db
			.select()
			.from(referenceTableEntries)
			.where(eq(referenceTableEntries.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Reference table entry #${id} not found.`)
		return row
	}

	private async ensureUniqueReferenceEntry(
		tableName: string,
		entryCode: string,
		excludeId?: number
	) {
		const rows = await this.db
			.select({ id: referenceTableEntries.id })
			.from(referenceTableEntries)
			.where(
				and(
					eq(referenceTableEntries.tableName, tableName),
					eq(referenceTableEntries.entryCode, entryCode)
				)
			)

		const duplicate = rows.find(row => row.id !== excludeId)
		if (duplicate) {
			throw new ConflictException(`Reference entry ${tableName}:${entryCode} already exists.`)
		}
	}

	private normalizeNullableText(value: string | null | undefined) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}
}
