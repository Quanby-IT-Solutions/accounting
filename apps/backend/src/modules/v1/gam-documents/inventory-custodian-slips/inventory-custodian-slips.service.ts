import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { inventoryCustodianSlips } from "@repo/db/schema"

@Injectable()
export class InventoryCustodianSlipsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(inventoryCustodianSlips).orderBy(desc(inventoryCustodianSlips.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(inventoryCustodianSlips).where(eq(inventoryCustodianSlips.id, id)).limit(1)
		if (!row) throw new NotFoundException("InventoryCustodianSlips record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(inventoryCustodianSlips)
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
			.update(inventoryCustodianSlips)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(inventoryCustodianSlips.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(inventoryCustodianSlips).where(eq(inventoryCustodianSlips.id, id))
		return { ok: true, id }
	}
}
