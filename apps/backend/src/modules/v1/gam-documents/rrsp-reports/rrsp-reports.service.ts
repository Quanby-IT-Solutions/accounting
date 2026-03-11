import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rrspReports } from "@repo/db/schema"

@Injectable()
export class RrspReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rrspReports).orderBy(desc(rrspReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rrspReports).where(eq(rrspReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RrspReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(rrspReports)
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
			.update(rrspReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rrspReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rrspReports).where(eq(rrspReports.id, id))
		return { ok: true, id }
	}
}
