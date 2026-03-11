import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { propertyCards } from "@repo/db/schema"

@Injectable()
export class PropertyCardsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(propertyCards).orderBy(desc(propertyCards.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(propertyCards).where(eq(propertyCards.id, id)).limit(1)
		if (!row) throw new NotFoundException("PropertyCards record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(propertyCards)
			.values({
				...(payload as any),
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async update(id: number, payload: Record<string, unknown>) {
		await this.get(id)

		const [updated] = await this.db
			.update(propertyCards)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(propertyCards.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(propertyCards).where(eq(propertyCards.id, id))
		return { ok: true, id }
	}
}
