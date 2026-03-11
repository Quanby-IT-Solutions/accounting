import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rlsddpReports } from "@repo/db/schema"

@Injectable()
export class RlsddpReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rlsddpReports).orderBy(desc(rlsddpReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rlsddpReports).where(eq(rlsddpReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RlsddpReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(rlsddpReports)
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
			.update(rlsddpReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rlsddpReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rlsddpReports).where(eq(rlsddpReports.id, id))
		return { ok: true, id }
	}
}
