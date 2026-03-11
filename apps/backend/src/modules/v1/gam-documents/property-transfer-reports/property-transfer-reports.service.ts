import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { propertyTransferReports } from "@repo/db/schema"

@Injectable()
export class PropertyTransferReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(propertyTransferReports).orderBy(desc(propertyTransferReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(propertyTransferReports).where(eq(propertyTransferReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("PropertyTransferReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(propertyTransferReports)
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
			.update(propertyTransferReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(propertyTransferReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(propertyTransferReports).where(eq(propertyTransferReports.id, id))
		return { ok: true, id }
	}
}
