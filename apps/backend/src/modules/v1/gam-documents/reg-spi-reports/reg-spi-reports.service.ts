import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { regSpiReports } from "@repo/db/schema"

@Injectable()
export class RegSpiReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(regSpiReports).orderBy(desc(regSpiReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(regSpiReports).where(eq(regSpiReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RegSpiReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(regSpiReports)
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
			.update(regSpiReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(regSpiReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(regSpiReports).where(eq(regSpiReports.id, id))
		return { ok: true, id }
	}
}
