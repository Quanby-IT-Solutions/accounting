import {
	BadRequestException,
	ConflictException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, eq } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { suppliers } from "@repo/db/schema"

import { requireCompanyActor } from "@/common/security/actor-policy"
import { S3Service } from "@/modules/s3/s3.service"
import { companyStoragePrefix, validateUpload } from "@/modules/upload/upload-policy"

function nullableText(value: string | null | undefined) {
	return value?.trim() || null
}

/**
 * ATC codes live in the single `atc` text column. Multiple codes are stored as a JSON
 * array; plain legacy codes still decode to a one-element list.
 */
function normalizeAtcCodes(value: unknown): string[] {
	if (!Array.isArray(value)) return []
	const codes: string[] = []
	const seen = new Set<string>()
	for (const entry of value) {
		if (typeof entry !== "string") continue
		const code = entry.trim().toUpperCase().slice(0, 50)
		if (!code || seen.has(code)) continue
		seen.add(code)
		codes.push(code)
	}
	return codes
}

function decodeAtcCodes(value: unknown): string[] {
	if (Array.isArray(value)) return normalizeAtcCodes(value)
	if (typeof value !== "string" || !value.trim()) return []
	const trimmed = value.trim()
	if (trimmed.startsWith("[")) {
		try {
			const parsed = JSON.parse(trimmed)
			if (Array.isArray(parsed)) return normalizeAtcCodes(parsed)
		} catch {
			// Not JSON: fall through to the legacy delimited form.
		}
	}
	return normalizeAtcCodes(trimmed.split(","))
}

function encodeAtcCodes(value: readonly string[] | null | undefined): string | null {
	const codes = normalizeAtcCodes(value ?? [])
	return codes.length === 0 ? null : JSON.stringify(codes)
}

@Injectable()
export class SuppliersService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(SuppliersService.name)

	constructor(private readonly storage: S3Service) {}

	private toSupplierDirectoryRecord(row: typeof suppliers.$inferSelect) {
		return {
			id: row.id,
			name: row.name,
			tin: row.tin,
			philgepsNo: row.philgepsNo,
			address: row.address,
			contactPerson: row.contactPerson,
			contactNo: row.phone,
			email: row.email,
			category: row.category,
			status: row.status ?? (row.isActive ? "Active" : "Inactive"),
			notes: row.notes,

			// Tax Information
			taxpayerClassification: row.taxpayerClassification,
			vatRegistration: row.vatRegistration,
			atc: decodeAtcCodes(row.atc),
			taxTypeCode: row.taxTypeCode,

			// BIR Form 2303 Document Metadata
			bir2303Key: row.bir2303Key,
			bir2303FileName: row.bir2303FileName,
			bir2303MimeType: row.bir2303MimeType,
			bir2303Url: row.bir2303Key ? `/upload/file?key=${encodeURIComponent(row.bir2303Key)}` : null,

			createdAt: row.createdAt,
			updatedAt: row.updatedAt,
		}
	}

	async uploadBir2303(id: number, file: Express.Multer.File | undefined, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		await this.findCompanySupplier(id, companyId)
		validateUpload(file, "supplier-documents")
		// validateUpload rejects a missing file before storage or metadata is touched.
		const original = file!
		const uploaded = await this.storage.uploadFile(
			original,
			`${companyStoragePrefix(companyId)}supplier-documents`
		)
		try {
			const [updated] = await this.db
				.update(suppliers)
				.set({
					bir2303Key: uploaded.key,
					bir2303FileName: original.originalname,
					bir2303MimeType: original.mimetype,
					updatedAt: new Date(),
				})
				.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
				.returning()

			if (!updated) throw new NotFoundException(`Supplier #${id} not found`)
			return this.toSupplierDirectoryRecord(updated)
		} catch (error) {
			// The previous certificate remains linked until the metadata write succeeds.
			// Clean up only this request's new, unlinked upload; retained originals stay intact.
			await this.storage.deleteFile(uploaded.key).catch(() => {
				this.logger.warn("Failed to clean up an unlinked supplier certificate upload")
			})
			throw error
		}
	}

	async findAll(params: { search?: string; status?: string; category?: string }, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		const rows = await this.db
			.select()
			.from(suppliers)
			.where(eq(suppliers.companyId, companyId))
			.orderBy(asc(suppliers.name))

		let filtered = rows

		if (params?.search?.trim()) {
			const q = params.search.trim().toLowerCase()
			filtered = filtered.filter(
				s =>
					s.name.toLowerCase().includes(q) ||
					(s.tin ?? "").toLowerCase().includes(q) ||
					(s.philgepsNo ?? "").toLowerCase().includes(q) ||
					(s.supplierNo ?? "").toLowerCase().includes(q) ||
					(s.phone ?? "").toLowerCase().includes(q) ||
					(s.email ?? "").toLowerCase().includes(q)
			)
		}

		if (params?.status && params.status !== "All") {
			filtered = filtered.filter(
				s => (s.status ?? (s.isActive ? "Active" : "Inactive")) === params.status
			)
		}
		if (params?.category && params.category !== "All") {
			filtered = filtered.filter(s => s.category === params.category)
		}

		return filtered.map(row => this.toSupplierDirectoryRecord(row))
	}

	async findOne(id: number, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		return this.findCompanySupplier(id, companyId)
	}

	private async findCompanySupplier(id: number, companyId: string) {
		const [row] = await this.db
			.select()
			.from(suppliers)
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
			.limit(1)
		if (!row) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(row)
	}

	async create(
		input: {
			name: string
			tin?: string
			philgepsNo?: string
			address?: string
			contactPerson?: string
			contactNo?: string
			email?: string
			category?: string
			status?: string
			notes?: string
			taxpayerClassification?: string | null
			vatRegistration?: string | null
			atc?: string[] | null
			taxTypeCode?: string | null
		},
		actorId: string
	) {
		const { companyId } = await requireCompanyActor(actorId)

		const name = input.name.trim()
		if (!name) throw new BadRequestException("Supplier name is required")

		const [created] = await this.db
			.insert(suppliers)
			.values({
				companyId,
				supplierNo: `SUP-${randomUUID()}`,
				name,
				tin: nullableText(input.tin),
				address: nullableText(input.address),
				philgepsNo: nullableText(input.philgepsNo),
				contactPerson: nullableText(input.contactPerson),
				category: nullableText(input.category),
				notes: nullableText(input.notes),
				phone: nullableText(input.contactNo),
				email: nullableText(input.email),
				status: input.status ?? "Active",
				isActive: (input.status ?? "Active") === "Active",
				taxpayerClassification: nullableText(input.taxpayerClassification),
				vatRegistration: nullableText(input.vatRegistration),
				atc: encodeAtcCodes(input.atc),
				taxTypeCode: nullableText(input.taxTypeCode),
				bir2303Key: null,
				bir2303FileName: null,
				bir2303MimeType: null,
			})
			.returning()

		if (!created) throw new ConflictException("Failed to create supplier")

		return this.toSupplierDirectoryRecord(created)
	}

	async update(
		id: number,
		input: {
			name?: string
			tin?: string | null
			philgepsNo?: string | null
			address?: string | null
			contactPerson?: string | null
			contactNo?: string | null
			email?: string | null
			category?: string | null
			status?: string
			notes?: string | null
			taxpayerClassification?: string | null
			vatRegistration?: string | null
			atc?: string[] | null
			taxTypeCode?: string | null
		},
		actorId: string
	) {
		const { companyId } = await requireCompanyActor(actorId)
		await this.findCompanySupplier(id, companyId)
		if (input.name !== undefined && !input.name.trim())
			throw new BadRequestException("Supplier name is required")

		const [updated] = await this.db
			.update(suppliers)
			.set({
				...(input.name === undefined ? {} : { name: input.name.trim() }),
				...(input.tin === undefined ? {} : { tin: nullableText(input.tin) }),
				...(input.address === undefined ? {} : { address: nullableText(input.address) }),
				...(input.philgepsNo === undefined ? {} : { philgepsNo: nullableText(input.philgepsNo) }),
				...(input.contactPerson === undefined
					? {}
					: { contactPerson: nullableText(input.contactPerson) }),
				...(input.category === undefined ? {} : { category: nullableText(input.category) }),
				...(input.notes === undefined ? {} : { notes: nullableText(input.notes) }),
				...(input.contactNo === undefined ? {} : { phone: nullableText(input.contactNo) }),
				...(input.email === undefined ? {} : { email: nullableText(input.email) }),
				...(input.taxpayerClassification === undefined
					? {}
					: { taxpayerClassification: nullableText(input.taxpayerClassification) }),
				...(input.vatRegistration === undefined
					? {}
					: { vatRegistration: nullableText(input.vatRegistration) }),
				...(input.atc === undefined ? {} : { atc: encodeAtcCodes(input.atc) }),
				...(input.taxTypeCode === undefined
					? {}
					: { taxTypeCode: nullableText(input.taxTypeCode) }),
				...(input.status === undefined
					? {}
					: { status: input.status, isActive: input.status === "Active" }),
				updatedAt: new Date(),
			})
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
			.returning()

		if (!updated) throw new NotFoundException(`Supplier #${id} not found`)
		return this.toSupplierDirectoryRecord(updated)
	}

	async remove(id: number, actorId: string) {
		const { companyId } = await requireCompanyActor(actorId)
		await this.findCompanySupplier(id, companyId)
		await this.db
			.delete(suppliers)
			.where(and(eq(suppliers.id, id), eq(suppliers.companyId, companyId)))
	}
}
