import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { asc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { suppliers } from "@repo/db/schema"

@Injectable()
export class SuppliersService {
	private readonly db = createDBClient()

	private toSupplierDirectoryRecord(row: typeof suppliers.$inferSelect) {
		return {
			id: row.id,
			name: row.name,
			tin: row.tin,
			philgepsNo: null,
			address: row.address,
			contactPerson: null,
			contactNo: row.phone,
			email: row.email,
			category: null,
			status: row.isActive ? "Active" : "Inactive",
			notes: null,
			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
		}
	}

	async findAll(params?: { search?: string; status?: string; category?: string }) {
		const rows = await this.db.select().from(suppliers).orderBy(asc(suppliers.name))

		let filtered = rows

		if (params?.search?.trim()) {
			const q = params.search.trim().toLowerCase()
			filtered = filtered.filter(
				s =>
					s.name.toLowerCase().includes(q) ||
					(s.tin ?? "").toLowerCase().includes(q) ||
					(s.supplierNo ?? "").toLowerCase().includes(q) ||
					(s.phone ?? "").toLowerCase().includes(q) ||
					(s.email ?? "").toLowerCase().includes(q)
			)
		}

		if (params?.status && params.status !== "All") {
			filtered = filtered.filter(s => (s.isActive ? "Active" : "Inactive") === params.status)
		}

		// The current supplier table does not store categories; keep the API filter
		// backward-compatible without filtering out all legacy rows.

		return filtered.map(row => this.toSupplierDirectoryRecord(row))
	}

	async findOne(id: number) {
		const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(row)
	}

	async create(input: {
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
	}) {
		const [created] = await this.db
			.insert(suppliers)
			.values({
				supplierNo: `SUP-${Date.now()}`,
				name: input.name,
				tin: input.tin ?? null,
				address: input.address ?? null,
				phone: input.contactNo ?? null,
				email: input.email || null,
				isActive: input.status !== "Inactive" && input.status !== "Blacklisted",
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
		}
	) {
		await this.findOne(id)

		const [updated] = await this.db
			.update(suppliers)
			.set({
				...(input.name === undefined ? {} : { name: input.name }),
				...(input.tin === undefined ? {} : { tin: input.tin }),
				...(input.address === undefined ? {} : { address: input.address }),
				...(input.contactNo === undefined ? {} : { phone: input.contactNo }),
				...(input.email === undefined ? {} : { email: input.email }),
				...(input.status === undefined ? {} : { isActive: input.status === "Active" }),
				updatedAt: new Date(),
			})
			.where(eq(suppliers.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(updated)
	}

	async remove(id: number) {
		await this.findOne(id)
		await this.db.delete(suppliers).where(eq(suppliers.id, id))
	}
}
