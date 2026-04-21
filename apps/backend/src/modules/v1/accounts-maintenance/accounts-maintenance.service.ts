import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, desc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { financeFiscalYears, financeFundSources } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { DepartmentsService } from "../departments/departments.service"
import { GeneralLedgerService } from "../general-ledger/general-ledger.service"

type AccountsMaintenanceChartAccountOutput =
	V1Outputs["accountsMaintenanceChartAccounts"]["list"][number]
type AccountsMaintenanceChartAccountListInput = NonNullable<
	V1Inputs["accountsMaintenanceChartAccounts"]["list"]
>
type AccountsMaintenanceChartAccountCreateInput =
	V1Inputs["accountsMaintenanceChartAccounts"]["create"]
type AccountsMaintenanceChartAccountUpdateInput =
	V1Inputs["accountsMaintenanceChartAccounts"]["update"]

type AccountsMaintenanceCostCenterOutput =
	V1Outputs["accountsMaintenanceCostCenters"]["list"][number]
type AccountsMaintenanceCostCenterListInput = NonNullable<
	V1Inputs["accountsMaintenanceCostCenters"]["list"]
>
type AccountsMaintenanceCostCenterCreateInput = V1Inputs["accountsMaintenanceCostCenters"]["create"]
type AccountsMaintenanceCostCenterUpdateInput = V1Inputs["accountsMaintenanceCostCenters"]["update"]

type AccountsMaintenanceFiscalYearOutput =
	V1Outputs["accountsMaintenanceFiscalYears"]["list"][number]
type AccountsMaintenanceFiscalYearListInput = NonNullable<
	V1Inputs["accountsMaintenanceFiscalYears"]["list"]
>
type AccountsMaintenanceFiscalYearCreateInput = V1Inputs["accountsMaintenanceFiscalYears"]["create"]
type AccountsMaintenanceFiscalYearUpdateInput = V1Inputs["accountsMaintenanceFiscalYears"]["update"]

type AccountsMaintenanceFundSourceOutput =
	V1Outputs["accountsMaintenanceFundSources"]["list"][number]
type AccountsMaintenanceFundSourceListInput = NonNullable<
	V1Inputs["accountsMaintenanceFundSources"]["list"]
>
type AccountsMaintenanceFundSourceCreateInput = V1Inputs["accountsMaintenanceFundSources"]["create"]
type AccountsMaintenanceFundSourceUpdateInput = V1Inputs["accountsMaintenanceFundSources"]["update"]

type FiscalYearRow = typeof financeFiscalYears.$inferSelect
type FundSourceRow = typeof financeFundSources.$inferSelect

@Injectable()
export class AccountsMaintenanceService {
	private readonly db = createDBClient()

	constructor(
		private readonly generalLedgerService: GeneralLedgerService,
		private readonly departmentsService: DepartmentsService
	) {}

	async listChartAccounts(
		input: AccountsMaintenanceChartAccountListInput
	): Promise<AccountsMaintenanceChartAccountOutput[]> {
		return this.generalLedgerService.listChartAccounts(input)
	}

	async createChartAccount(
		input: AccountsMaintenanceChartAccountCreateInput
	): Promise<AccountsMaintenanceChartAccountOutput> {
		return this.generalLedgerService.createChartAccount(input)
	}

	async updateChartAccount(
		input: AccountsMaintenanceChartAccountUpdateInput
	): Promise<AccountsMaintenanceChartAccountOutput> {
		return this.generalLedgerService.updateChartAccount(input)
	}

	async deactivateChartAccount(id: number): Promise<AccountsMaintenanceChartAccountOutput> {
		return this.generalLedgerService.deactivateChartAccount(id)
	}

	async listCostCenters(
		input: AccountsMaintenanceCostCenterListInput
	): Promise<AccountsMaintenanceCostCenterOutput[]> {
		const rows = await this.departmentsService.findAll(input.search)
		return rows
			.map(row => this.mapCostCenter(row))
			.sort((left, right) => left.name.localeCompare(right.name))
	}

	async createCostCenter(
		input: AccountsMaintenanceCostCenterCreateInput
	): Promise<AccountsMaintenanceCostCenterOutput> {
		const created = await this.departmentsService.create({
			id: input.id.trim(),
			name: input.name.trim(),
			deptCode: this.normalizeNullableText(input.code) ?? undefined,
		})

		return this.mapCostCenter(created)
	}

	async updateCostCenter(
		input: AccountsMaintenanceCostCenterUpdateInput
	): Promise<AccountsMaintenanceCostCenterOutput> {
		const updated = await this.departmentsService.update(input.id, {
			name: input.name?.trim(),
			deptCode: input.code === undefined ? undefined : this.normalizeNullableText(input.code),
		})

		return this.mapCostCenter(updated)
	}

	async deleteCostCenter(id: string) {
		return this.departmentsService.remove(id)
	}

	async listFiscalYears(
		input: AccountsMaintenanceFiscalYearListInput
	): Promise<AccountsMaintenanceFiscalYearOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			search
				? or(
						ilike(financeFiscalYears.year, `%${search}%`),
						ilike(financeFiscalYears.label, `%${search}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(financeFiscalYears.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(financeFiscalYears)
		const rows =
			conditions.length > 0
				? await query
						.where(and(...conditions))
						.orderBy(desc(financeFiscalYears.year), asc(financeFiscalYears.sortOrder))
				: await query.orderBy(desc(financeFiscalYears.year), asc(financeFiscalYears.sortOrder))

		return rows.map(row => this.mapFiscalYear(row))
	}

	async createFiscalYear(
		input: AccountsMaintenanceFiscalYearCreateInput
	): Promise<AccountsMaintenanceFiscalYearOutput> {
		const year = input.year.trim()
		const [existing] = await this.db
			.select({ year: financeFiscalYears.year })
			.from(financeFiscalYears)
			.where(eq(financeFiscalYears.year, year))
			.limit(1)

		if (existing) {
			throw new ConflictException(`Fiscal year ${year} already exists.`)
		}

		const [created] = await this.db
			.insert(financeFiscalYears)
			.values({
				year,
				label: input.label.trim(),
				isActive: input.isActive ?? true,
				sortOrder: input.sortOrder ?? this.defaultSortOrder(year),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create fiscal year.")
		return this.mapFiscalYear(created)
	}

	async updateFiscalYear(
		input: AccountsMaintenanceFiscalYearUpdateInput
	): Promise<AccountsMaintenanceFiscalYearOutput> {
		const existing = await this.getFiscalYearRow(input.year)
		const [updated] = await this.db
			.update(financeFiscalYears)
			.set({
				label: input.label?.trim() ?? existing.label,
				isActive: input.isActive ?? existing.isActive,
				sortOrder: input.sortOrder ?? existing.sortOrder,
				updatedAt: new Date(),
			})
			.where(eq(financeFiscalYears.year, input.year))
			.returning()

		if (!updated) throw new NotFoundException(`Fiscal year ${input.year} not found.`)
		return this.mapFiscalYear(updated)
	}

	async deactivateFiscalYear(year: string): Promise<AccountsMaintenanceFiscalYearOutput> {
		const existing = await this.getFiscalYearRow(year)
		if (!existing.isActive) return this.mapFiscalYear(existing)

		const [updated] = await this.db
			.update(financeFiscalYears)
			.set({ isActive: false, updatedAt: new Date() })
			.where(eq(financeFiscalYears.year, year))
			.returning()

		if (!updated) throw new NotFoundException(`Fiscal year ${year} not found.`)
		return this.mapFiscalYear(updated)
	}

	async listFundSources(
		input: AccountsMaintenanceFundSourceListInput
	): Promise<AccountsMaintenanceFundSourceOutput[]> {
		const search = input.search?.trim()
		const conditions = [
			search
				? or(
						ilike(financeFundSources.code, `%${search}%`),
						ilike(financeFundSources.name, `%${search}%`),
						ilike(financeFundSources.description, `%${search}%`)
					)
				: undefined,
			input.isActive === undefined ? undefined : eq(financeFundSources.isActive, input.isActive),
		].filter(Boolean)

		const query = this.db.select().from(financeFundSources)
		const rows =
			conditions.length > 0
				? await query.where(and(...conditions)).orderBy(asc(financeFundSources.code))
				: await query.orderBy(asc(financeFundSources.code))

		return rows.map(row => this.mapFundSource(row))
	}

	async createFundSource(
		input: AccountsMaintenanceFundSourceCreateInput
	): Promise<AccountsMaintenanceFundSourceOutput> {
		const code = input.code.trim().toUpperCase()
		const [existing] = await this.db
			.select({ id: financeFundSources.id })
			.from(financeFundSources)
			.where(eq(financeFundSources.code, code))
			.limit(1)

		if (existing) {
			throw new ConflictException(`Fund source ${code} already exists.`)
		}

		const [created] = await this.db
			.insert(financeFundSources)
			.values({
				code,
				name: input.name.trim(),
				description: this.normalizeNullableText(input.description),
				isActive: input.isActive ?? true,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create fund source.")
		return this.mapFundSource(created)
	}

	async updateFundSource(
		input: AccountsMaintenanceFundSourceUpdateInput
	): Promise<AccountsMaintenanceFundSourceOutput> {
		const existing = await this.getFundSourceRow(input.id)
		const nextCode = input.code?.trim().toUpperCase() ?? existing.code

		if (nextCode !== existing.code) {
			const [duplicate] = await this.db
				.select({ id: financeFundSources.id })
				.from(financeFundSources)
				.where(eq(financeFundSources.code, nextCode))
				.limit(1)

			if (duplicate) {
				throw new ConflictException(`Fund source ${nextCode} already exists.`)
			}
		}

		const [updated] = await this.db
			.update(financeFundSources)
			.set({
				code: nextCode,
				name: input.name?.trim() ?? existing.name,
				description:
					input.description === undefined
						? existing.description
						: this.normalizeNullableText(input.description),
				isActive: input.isActive ?? existing.isActive,
				updatedAt: new Date(),
			})
			.where(eq(financeFundSources.id, input.id))
			.returning()

		if (!updated) throw new NotFoundException(`Fund source #${input.id} not found.`)
		return this.mapFundSource(updated)
	}

	async deactivateFundSource(id: number): Promise<AccountsMaintenanceFundSourceOutput> {
		const existing = await this.getFundSourceRow(id)
		if (!existing.isActive) return this.mapFundSource(existing)

		const [updated] = await this.db
			.update(financeFundSources)
			.set({ isActive: false, updatedAt: new Date() })
			.where(eq(financeFundSources.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Fund source #${id} not found.`)
		return this.mapFundSource(updated)
	}

	private mapCostCenter(row: { id: string; name: string; deptCode: string | null }) {
		return {
			id: row.id,
			name: row.name,
			code: row.deptCode ?? null,
		}
	}

	private mapFiscalYear(row: FiscalYearRow): AccountsMaintenanceFiscalYearOutput {
		return {
			year: row.year,
			label: row.label,
			isActive: row.isActive,
			sortOrder: row.sortOrder,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private mapFundSource(row: FundSourceRow): AccountsMaintenanceFundSourceOutput {
		return {
			id: row.id,
			code: row.code,
			name: row.name,
			description: row.description ?? null,
			isActive: row.isActive,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private async getFiscalYearRow(year: string) {
		const normalizedYear = year.trim()
		const [row] = await this.db
			.select()
			.from(financeFiscalYears)
			.where(eq(financeFiscalYears.year, normalizedYear))
			.limit(1)

		if (!row) throw new NotFoundException(`Fiscal year ${normalizedYear} not found.`)
		return row
	}

	private async getFundSourceRow(id: number) {
		const [row] = await this.db
			.select()
			.from(financeFundSources)
			.where(eq(financeFundSources.id, id))
			.limit(1)

		if (!row) throw new NotFoundException(`Fund source #${id} not found.`)
		return row
	}

	private normalizeNullableText(value: string | null | undefined) {
		const trimmed = value?.trim()
		return trimmed ? trimmed : null
	}

	private defaultSortOrder(year: string) {
		const parsed = Number(year.replace(/\D/g, ""))
		return Number.isFinite(parsed) ? parsed : 0
	}
}
