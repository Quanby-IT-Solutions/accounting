import { Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { rrspReports } from "@repo/db/schema"

function generateRrspNo(): string {
	const year = new Date().getFullYear()
	const seq = String(Date.now()).slice(-4)
	return `RRSP-${year}-${seq}`
}

@Injectable()
export class RrspReportsService {
	private readonly db = createDBClient()

	async list() {
		return this.db.select().from(rrspReports).orderBy(desc(rrspReports.createdAt))
	}

	async get(id: number) {
		const [row] = await this.db.select().from(rrspReports).where(eq(rrspReports.id, id)).limit(1)
		if (!row) throw new NotFoundException("RrspReports record not found")
		return row
	}

	async create(payload: Record<string, unknown>) {
		const rrspNo =
			typeof payload["rrspNo"] === "string" && payload["rrspNo"].trim()
				? payload["rrspNo"].trim()
				: generateRrspNo()

		// itemCode and itemName are notNull — derive from itemDescription if not supplied
		const itemCode =
			typeof payload["itemCode"] === "string" && payload["itemCode"].trim()
				? payload["itemCode"].trim()
				: typeof payload["itemDescription"] === "string" && payload["itemDescription"].trim()
					? payload["itemDescription"].trim()
					: "N/A"

		const itemName =
			typeof payload["itemName"] === "string" && payload["itemName"].trim()
				? payload["itemName"].trim()
				: itemCode

		const [created] = await this.db
			.insert(rrspReports)
			.values({
				...(payload as any),
				rrspNo,
				itemCode,
				itemName,
				createdAt: new Date(),
				updatedAt: new Date(),
			})
			.returning()

		return created
	}

	async update(id: number, payload: Record<string, unknown>) {
		await this.get(id)

		const updatePayload: Record<string, unknown> = { ...payload }

		// Never blank out notNull unique fields
		if ("rrspNo" in updatePayload && !updatePayload["rrspNo"]) {
			delete updatePayload["rrspNo"]
		}
		if ("itemCode" in updatePayload && !updatePayload["itemCode"]) {
			delete updatePayload["itemCode"]
		}
		if ("itemName" in updatePayload && !updatePayload["itemName"]) {
			delete updatePayload["itemName"]
		}

		const [updated] = await this.db
			.update(rrspReports)
			.set({
				...(updatePayload as any),
				updatedAt: new Date(),
			})
			.where(eq(rrspReports.id, id))
			.returning()

		return updated
	}

	async remove(id: number) {
		await this.get(id)
		await this.db.delete(rrspReports).where(eq(rrspReports.id, id))
		return { ok: true, id }
	}
}