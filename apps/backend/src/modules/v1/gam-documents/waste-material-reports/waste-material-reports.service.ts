import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { wasteMaterialReports } from "@repo/db/schema"

@Injectable()
export class WasteMaterialReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(wasteMaterialReports).orderBy(desc(wasteMaterialReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(wasteMaterialReports).where(eq(wasteMaterialReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("WasteMaterialReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(wasteMaterialReports)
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
			.update(wasteMaterialReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(wasteMaterialReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(wasteMaterialReports).where(eq(wasteMaterialReports.id, id))
		return { ok: true, id }
	}
}
