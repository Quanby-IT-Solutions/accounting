import { ConflictException, Injectable, NotFoundException } from "@nestjs/common"
import { desc, eq, ilike, or } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { departments } from "@repo/db/schema"

@Injectable()
export class DepartmentsService {
	private readonly db = createDBClient()

	async findAll(search?: string) {
		const keyword = search?.trim()
		if (!keyword) {
			return this.db.select().from(departments).orderBy(desc(departments.name))
		}
		return this.db
			.select()
			.from(departments)
			.where(or(ilike(departments.name, `%${keyword}%`), ilike(departments.id, `%${keyword}%`), ilike(departments.deptCode, `%${keyword}%`)))
			.orderBy(desc(departments.name))
	}

	async findOne(id: string) {
		const [row] = await this.db.select().from(departments).where(eq(departments.id, id)).limit(1)
		if (!row) throw new NotFoundException(`Department ${id} not found`)
		return row
	}

	async create(input: { id: string; name: string; deptCode?: string }) {
		const existing = await this.db.select({ id: departments.id }).from(departments).where(eq(departments.id, input.id)).limit(1)
		if (existing.length > 0) throw new ConflictException("Department ID already exists")
		const [created] = await this.db
			.insert(departments)
			.values({
				id: input.id,
				name: input.name,
				deptCode: input.deptCode ?? null,
			})
			.returning()
		if (!created) throw new ConflictException("Failed to create department")
		return created
	}

	async update(id: string, input: { name?: string; deptCode?: string | null }) {
		await this.findOne(id)
		const [updated] = await this.db
			.update(departments)
			.set({
				name: input.name,
				deptCode: input.deptCode,
			})
			.where(eq(departments.id, id))
			.returning()
		if (!updated) throw new NotFoundException(`Department ${id} not found`)
		return updated
	}

	async remove(id: string) {
		await this.findOne(id)
		await this.db.delete(departments).where(eq(departments.id, id))
		return { message: "Department deleted successfully", id }
	}
}
