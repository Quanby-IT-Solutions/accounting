import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { inspectionAndAcceptanceReports } from "@repo/db/schema"

@Injectable()
export class InspectionAndAcceptanceReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(inspectionAndAcceptanceReports).orderBy(desc(inspectionAndAcceptanceReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(inspectionAndAcceptanceReports).where(eq(inspectionAndAcceptanceReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("InspectionAndAcceptanceReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(inspectionAndAcceptanceReports)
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
			.update(inspectionAndAcceptanceReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(inspectionAndAcceptanceReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(inspectionAndAcceptanceReports).where(eq(inspectionAndAcceptanceReports.id, id))
		return { ok: true, id }
	}
}
