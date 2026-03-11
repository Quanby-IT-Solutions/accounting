import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { spcReports } from "@repo/db/schema"

@Injectable()
export class SpcReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(spcReports).orderBy(desc(spcReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(spcReports).where(eq(spcReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("SpcReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(spcReports)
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
			.update(spcReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(spcReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(spcReports).where(eq(spcReports.id, id))
		return { ok: true, id }
	}
}
