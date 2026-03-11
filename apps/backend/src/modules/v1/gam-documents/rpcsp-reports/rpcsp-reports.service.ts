import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rpcspReports } from "@repo/db/schema"

@Injectable()
export class RpcspReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rpcspReports).orderBy(desc(rpcspReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rpcspReports).where(eq(rpcspReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RpcspReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(rpcspReports)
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
			.update(rpcspReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rpcspReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rpcspReports).where(eq(rpcspReports.id, id))
		return { ok: true, id }
	}
}
