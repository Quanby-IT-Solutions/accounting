import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { splcReports } from "@repo/db/schema"

@Injectable()
export class SplcReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(splcReports).orderBy(desc(splcReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(splcReports).where(eq(splcReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("SplcReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(splcReports)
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
			.update(splcReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(splcReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(splcReports).where(eq(splcReports.id, id))
		return { ok: true, id }
	}
}
