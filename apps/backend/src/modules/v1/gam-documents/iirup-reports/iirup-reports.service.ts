import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { iirupReports } from "@repo/db/schema"

@Injectable()
export class IirupReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(iirupReports).orderBy(desc(iirupReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(iirupReports).where(eq(iirupReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("IirupReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(iirupReports)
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
			.update(iirupReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(iirupReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(iirupReports).where(eq(iirupReports.id, id))
		return { ok: true, id }
	}
}
