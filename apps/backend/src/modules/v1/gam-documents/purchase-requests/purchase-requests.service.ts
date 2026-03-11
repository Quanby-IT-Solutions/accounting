import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { purchaseRequests } from "@repo/db/schema"

@Injectable()
export class PurchaseRequestsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(purchaseRequests).orderBy(desc(purchaseRequests.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(purchaseRequests).where(eq(purchaseRequests.id, id)).limit(1)
		if (!row) throw new NotFoundException("PurchaseRequests record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(purchaseRequests)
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
			.update(purchaseRequests)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(purchaseRequests.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(purchaseRequests).where(eq(purchaseRequests.id, id))
		return { ok: true, id }
	}
}
