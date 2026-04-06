import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { asc, desc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { suppliers } from "@repo/db/schema"

@Injectable()
export class SuppliersService {
	private readonly db = createDBClient()

	async findAll(params?: { search?: string; status?: string; category?: string }) {
		const rows = await this.db
			.select()
			.from(suppliers)
			.orderBy(asc(suppliers.name))

		let filtered = rows

		if (params?.search?.trim()) {
			const q = params.search.trim().toLowerCase()
			filtered = filtered.filter(s =>
				s.name.toLowerCase().includes(q) ||
				(s.tin ?? "").toLowerCase().includes(q) ||
				(s.philgepsNo ?? "").toLowerCase().includes(q) ||
				(s.contactPerson ?? "").toLowerCase().includes(q) ||
				(s.email ?? "").toLowerCase().includes(q)
			)
		}

		if (params?.status && params.status !== "All") {
			filtered = filtered.filter(s => s.status === params.status)
		}

		if (params?.category && params.category !== "All") {
			filtered = filtered.filter(s => s.category === params.category)
		}

		return filtered
	}

	async findOne(id: number) {
		const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Supplier #${id} not found`)
		return row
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
				name: input.name,
				tin: input.tin ?? null,
				philgepsNo: input.philgepsNo ?? null,
				address: input.address ?? null,
				contactPerson: input.contactPerson ?? null,
				contactNo: input.contactNo ?? null,
				email: input.email || null,
				category: input.category ?? null,
				status: input.status ?? "Active",
				notes: input.notes ?? null,
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create supplier")
		return created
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
	) {
		await this.findOne(id)

		const [updated] = await this.db
			.update(suppliers)
			.set({
				...input,
				updatedAt: new Date(),
			})
			.where(eq(suppliers.id, id))
			.returning()

		if (!updated) throw new NotFoundException(`Supplier #${id} not found`)
		return updated
	}

	async remove(id: number) {
		await this.findOne(id)
		await this.db.delete(suppliers).where(eq(suppliers.id, id))
	}
}
