import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { requisitionAndIssueSlips } from "@repo/db/schema"

@Injectable()
export class RequisitionAndIssueSlipsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(requisitionAndIssueSlips).orderBy(desc(requisitionAndIssueSlips.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(requisitionAndIssueSlips).where(eq(requisitionAndIssueSlips.id, id)).limit(1)
		if (!row) throw new NotFoundException("RequisitionAndIssueSlips record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(requisitionAndIssueSlips)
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
			.update(requisitionAndIssueSlips)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(requisitionAndIssueSlips.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(requisitionAndIssueSlips).where(eq(requisitionAndIssueSlips.id, id))
		return { ok: true, id }
	}
}
