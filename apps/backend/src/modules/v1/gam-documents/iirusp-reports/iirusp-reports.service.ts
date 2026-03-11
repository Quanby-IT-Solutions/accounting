import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { iiruspReports } from "@repo/db/schema"

@Injectable()
export class IiruspReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(iiruspReports).orderBy(desc(iiruspReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(iiruspReports).where(eq(iiruspReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("IiruspReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(iiruspReports)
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
			.update(iiruspReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(iiruspReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(iiruspReports).where(eq(iiruspReports.id, id))
		return { ok: true, id }
	}
}
