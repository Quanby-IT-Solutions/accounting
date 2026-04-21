import { Injectable, NotFoundException } from "@nestjs/common"
import { asc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { items } from "@repo/db/schema"

@Injectable()
export class ItemsService {
	private readonly db = createDBClient()

	async list(search?: string) {
		const trimmedSearch = search?.trim()

		if (trimmedSearch) {
			const searchTerm = `%${trimmedSearch}%`
			return this.db
				.select()
				.from(items)
				.where(or(ilike(items.stockNo, searchTerm), ilike(items.description, searchTerm)))
				.orderBy(asc(items.stockNo))
		}

		return this.db.select().from(items).orderBy(asc(items.stockNo))
	}

	async get(id: number) {
		const [item] = await this.db.select().from(items).where(eq(items.id, id)).limit(1)

		if (!item) {
			throw new NotFoundException(`Item with ID ${id} not found`)
		}

		return item
	}

	async create(input: any) {
		const [item] = await this.db
			.insert(items)
			.values({
				stockNo: input.stockNo,
				description: input.description,
				unit: input.unit,
				category: input.category,
				estimatedUsefulLifeMonths: input.estimatedUsefulLifeMonths ?? null,
			})
			.returning()

		return item!
	}

	async update(id: number, input: any) {
		const [item] = await this.db
			.update(items)
			.set({
				stockNo: input.stockNo,
				description: input.description,
				unit: input.unit,
				category: input.category,
				estimatedUsefulLifeMonths: input.estimatedUsefulLifeMonths ?? null,
				updatedAt: new Date(),
			})
			.where(eq(items.id, id))
			.returning()

		if (!item) {
			throw new NotFoundException(`Item with ID ${id} not found`)
		}

		return item
	}

	async delete(id: number): Promise<void> {
		const [item] = await this.db.delete(items).where(eq(items.id, id)).returning()

		if (!item) {
			throw new NotFoundException(`Item with ID ${id} not found`)
		}
	}
}
