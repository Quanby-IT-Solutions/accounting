import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { propertyAcknowledgementReceipts } from "@repo/db/schema"

@Injectable()
export class PropertyAcknowledgementReceiptsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(propertyAcknowledgementReceipts).orderBy(desc(propertyAcknowledgementReceipts.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(propertyAcknowledgementReceipts).where(eq(propertyAcknowledgementReceipts.id, id)).limit(1)
		if (!row) throw new NotFoundException("PropertyAcknowledgementReceipts record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(propertyAcknowledgementReceipts)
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
			.update(propertyAcknowledgementReceipts)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(propertyAcknowledgementReceipts.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(propertyAcknowledgementReceipts).where(eq(propertyAcknowledgementReceipts.id, id))
		return { ok: true, id }
	}
}
