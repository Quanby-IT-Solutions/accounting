import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { stockCards } from "@repo/db/schema"

@Injectable()
export class StockCardsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(stockCards).orderBy(desc(stockCards.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(stockCards).where(eq(stockCards.id, id)).limit(1)
		if (!row) throw new NotFoundException("StockCards record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(stockCards)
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
			.update(stockCards)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(stockCards.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(stockCards).where(eq(stockCards.id, id))
		return { ok: true, id }
	}
}
