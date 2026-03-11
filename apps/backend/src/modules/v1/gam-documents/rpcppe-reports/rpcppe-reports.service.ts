import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rpcppeReports } from "@repo/db/schema"

@Injectable()
export class RpcppeReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rpcppeReports).orderBy(desc(rpcppeReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rpcppeReports).where(eq(rpcppeReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RpcppeReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const [created] = await this.db
			.insert(rpcppeReports)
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
			.update(rpcppeReports)
			.set({
				...(payload as any),
				updatedAt: new Date(),
			})
			.where(eq(rpcppeReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rpcppeReports).where(eq(rpcppeReports.id, id))
		return { ok: true, id }
	}
}
