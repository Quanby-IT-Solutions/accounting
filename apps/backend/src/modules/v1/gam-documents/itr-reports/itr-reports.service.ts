import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { itrReports } from "@repo/db/schema"

@Injectable()
export class ItrReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(itrReports).orderBy(desc(itrReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(itrReports).where(eq(itrReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("ItrReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(itrReports)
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
			.update(itrReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(itrReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(itrReports).where(eq(itrReports.id, id))
		return { ok: true, id }
	}
}
