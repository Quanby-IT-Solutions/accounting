import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rspiReports } from "@repo/db/schema"

@Injectable()
export class RspiReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rspiReports).orderBy(desc(rspiReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rspiReports).where(eq(rspiReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RspiReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(rspiReports)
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
			.update(rspiReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rspiReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rspiReports).where(eq(rspiReports.id, id))
		return { ok: true, id }
	}
}
