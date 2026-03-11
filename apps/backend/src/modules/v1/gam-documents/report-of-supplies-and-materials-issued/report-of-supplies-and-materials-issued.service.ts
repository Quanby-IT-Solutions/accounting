import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { reportOfSuppliesAndMaterialsIssued } from "@repo/db/schema"

@Injectable()
export class ReportOfSuppliesAndMaterialsIssuedService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(reportOfSuppliesAndMaterialsIssued).orderBy(desc(reportOfSuppliesAndMaterialsIssued.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(reportOfSuppliesAndMaterialsIssued).where(eq(reportOfSuppliesAndMaterialsIssued.id, id)).limit(1)
		if (!row) throw new NotFoundException("ReportOfSuppliesAndMaterialsIssued record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(reportOfSuppliesAndMaterialsIssued)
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
			.update(reportOfSuppliesAndMaterialsIssued)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(reportOfSuppliesAndMaterialsIssued.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(reportOfSuppliesAndMaterialsIssued).where(eq(reportOfSuppliesAndMaterialsIssued.id, id))
		return { ok: true, id }
	}
}
