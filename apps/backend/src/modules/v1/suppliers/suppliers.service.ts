import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { and, asc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { suppliers } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"

function nullableText(value: string | null | undefined) {
	return value?.trim() || null
}

@Injectable()
export class SuppliersService {
	private readonly db = createDBClient()

	private toSupplierDirectoryRecord(row: typeof suppliers.$inferSelect) {
		return {
			id: row.id,
			name: row.name,
			tin: row.tin,
			philgepsNo: row.philgepsNo,
			address: row.address,
			contactPerson: row.contactPerson,
			contactNo: row.phone,
			email: row.email,
			category: row.category,
			status: row.status ?? (row.isActive ? "Active" : "Inactive"),
			notes: row.notes,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
		}
	}

	async findAll(params: { search?: string; status?: string; category?: string }, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		const rows = await this.db
			.select()
			.from(suppliers)
			.where(eq(suppliers.companyId, companyId))
			.orderBy(asc(suppliers.name))

		let filtered = rows

		if (params?.search?.trim()) {
			const q = params.search.trim().toLowerCase()
			filtered = filtered.filter(
				s =>
					s.name.toLowerCase().includes(q) ||
					(s.tin ?? "").toLowerCase().includes(q) ||
					(s.philgepsNo ?? "").toLowerCase().includes(q) ||
					(s.supplierNo ?? "").toLowerCase().includes(q) ||
					(s.phone ?? "").toLowerCase().includes(q) ||
					(s.email ?? "").toLowerCase().includes(q)
			)
		}

		if (params?.status && params.status !== "All") {
			filtered = filtered.filter(
				s => (s.status ?? (s.isActive ? "Active" : "Inactive")) === params.status
			)
		}
		if (params?.category && params.category !== "All") {
			filtered = filtered.filter(s => s.category === params.category)
		}

		return filtered.map(row => this.toSupplierDirectoryRecord(row))
	}

	async findOne(id: number, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		return this.findCompanySupplier(id, companyId)
	}

	private async findCompanySupplier(id: number, companyId: string) {
		const [row] = await this.db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
			.limit(1)
		if (!row) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(row)
	}

	async create(
		input: {
			name: string
			tin?: string
			philgepsNo?: string
			address?: string
			contactPerson?: string
			contactNo?: string
			email?: string
			category?: string
			status?: string
			notes?: string
		},
		actorId: string
	) {
		const { companyId } = await requireCompanyActor(actorId)
		const [created] = await this.db
			.insert(suppliers)
			.values({
				companyId,
				supplierNo: `SUP-${Date.now()}`,
				name: input.name,
				tin: nullableText(input.tin),
				address: nullableText(input.address),
				philgepsNo: nullableText(input.philgepsNo),
				contactPerson: nullableText(input.contactPerson),
				category: nullableText(input.category),
				notes: nullableText(input.notes),
				phone: nullableText(input.contactNo),
				email: nullableText(input.email),
				status: input.status ?? "Active",
				isActive: (input.status ?? "Active") === "Active",
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create supplier")
		return this.toSupplierDirectoryRecord(created)
	}

	async update(
		id: number,
		input: {
			name?: string
			tin?: string | null
			philgepsNo?: string | null
			address?: string | null
			contactPerson?: string | null
			contactNo?: string | null
			email?: string | null
			category?: string | null
			status?: string
			notes?: string | null
		},
		actorId: string
	) {
		const { companyId } = await requireCompanyActor(actorId)
		await this.findCompanySupplier(id, companyId)

		const [updated] = await this.db
			.update(suppliers)
			.set({
				...(input.name === undefined ? {} : { name: input.name }),
				...(input.tin === undefined ? {} : { tin: nullableText(input.tin) }),
				...(input.address === undefined ? {} : { address: nullableText(input.address) }),
				...(input.philgepsNo === undefined ? {} : { philgepsNo: nullableText(input.philgepsNo) }),
				...(input.contactPerson === undefined
					? {}
					: { contactPerson: nullableText(input.contactPerson) }),
				...(input.category === undefined ? {} : { category: nullableText(input.category) }),
				...(input.notes === undefined ? {} : { notes: nullableText(input.notes) }),
				...(input.contactNo === undefined ? {} : { phone: nullableText(input.contactNo) }),
				...(input.email === undefined ? {} : { email: nullableText(input.email) }),
				...(input.status === undefined
					? {}
					: { status: input.status, isActive: input.status === "Active" }),
				updatedAt: new Date(),
			})
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
			.returning()

		if (!updated) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(updated)
	}

	async remove(id: number, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		await this.findCompanySupplier(id, companyId)
		await this.db
			.delete(suppliers)
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
	}
}
