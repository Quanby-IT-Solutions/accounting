import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { ppelcReports } from "@repo/db/schema"

@Injectable()
export class PpelcReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(ppelcReports).orderBy(desc(ppelcReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(ppelcReports).where(eq(ppelcReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("PpelcReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(ppelcReports)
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
			.update(ppelcReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(ppelcReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(ppelcReports).where(eq(ppelcReports.id, id))
		return { ok: true, id }
	}
}
