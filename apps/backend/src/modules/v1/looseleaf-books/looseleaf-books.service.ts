import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, asc, desc, eq, gte, ilike, lte, or } from "drizzle-orm"

import { projectLooseleafDocument } from "@repo/contracts"
import { createDBClient } from "@repo/db/client"
import { companies, looseleafSourceDocuments } from "@repo/db/schema"

import type { V1Inputs, V1Outputs } from "@/config/contract-types"

type ListInput = NonNullable<V1Inputs["looseleafBooks"]["list"]>
type CreateInput = V1Inputs["looseleafBooks"]["create"]
type UpdateInput = V1Inputs["looseleafBooks"]["update"]
type Payload = V1Outputs["looseleafBooks"]["list"]
type DocumentOutput = V1Outputs["looseleafBooks"]["get"]
type DocumentRow = typeof looseleafSourceDocuments.$inferSelect

function formatDateInManila(value: Date) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Manila",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(value)
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find(candidate => candidate.type === type)?.value ?? ""
	return `${part("year")}-${part("month")}-${part("day")}`
}

function dateAtStartOfDay(value: string) {
	return new Date(`${value}T00:00:00+08:00`)
}

function dateAtEndOfDay(value: string) {
	return new Date(`${value}T23:59:59.999+08:00`)
}

function cleanOptional(value: string | null | undefined) {
	const cleaned = value?.trim()
	return cleaned ? cleaned : null
}

@Injectable()
export class LooseleafBooksService {
	private readonly db = createDBClient()

	async list(input: ListInput = {}): Promise<Payload> {
		const company = await this.resolveCompany(input.companyId)
		const search = input.search?.trim()
		const conditions = [
			eq(looseleafSourceDocuments.companyId, company.id),
			input.documentType
				? eq(looseleafSourceDocuments.documentType, input.documentType)
				: undefined,
			input.journalKind ? eq(looseleafSourceDocuments.journalKind, input.journalKind) : undefined,
			input.taxTreatment
				? eq(looseleafSourceDocuments.taxTreatment, input.taxTreatment)
				: undefined,
			input.dateFrom
				? gte(looseleafSourceDocuments.documentDate, dateAtStartOfDay(input.dateFrom))
				: undefined,
			input.dateTo
				? lte(looseleafSourceDocuments.documentDate, dateAtEndOfDay(input.dateTo))
				: undefined,
			search
				? or(
						ilike(looseleafSourceDocuments.partyName, `%${search}%`),
						ilike(looseleafSourceDocuments.partyTin, `%${search}%`),
						ilike(looseleafSourceDocuments.invoiceNo, `%${search}%`),
						ilike(looseleafSourceDocuments.referenceNo, `%${search}%`),
						ilike(looseleafSourceDocuments.description, `%${search}%`)
					)
				: undefined,
		].filter(condition => condition !== undefined)

		const rows = await this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(and(...conditions))
			.orderBy(desc(looseleafSourceDocuments.documentDate), asc(looseleafSourceDocuments.id))

		return {
			company,
			records: rows.map(row => this.mapDocument(row)),
		}
	}

	async get(id: number): Promise<DocumentOutput> {
		return this.mapDocument(await this.getRow(id))
	}

	async create(input: CreateInput, actorId?: string): Promise<DocumentOutput> {
		const company = await this.resolveCompany(input.companyId)
		const vatRate = input.vatRate ?? "0.12"
		const journalKind =
			input.journalKind ?? (input.documentType === "sale" ? "sales_book" : "purchases_book")
		this.validateBusinessRules({ ...input, vatRate })

		try {
			const [created] = await this.db
				.insert(looseleafSourceDocuments)
				.values({
					companyId: company.id,
					documentType: input.documentType,
					journalKind,
					documentDate: dateAtStartOfDay(input.documentDate),
					partyTin: cleanOptional(input.partyTin),
					partyName: input.partyName.trim(),
					partyAddress: cleanOptional(input.partyAddress),
					invoiceNo: cleanOptional(input.invoiceNo),
					referenceNo: input.referenceNo.trim(),
					description: input.description.trim(),
					taxTreatment: input.taxTreatment,
					grossAmount: Number(input.grossAmount).toFixed(2),
					vatRate: Number(vatRate).toFixed(6),
					createdById: input.createdById ?? actorId ?? null,
				})
				.returning()

			if (!created) throw new BadRequestException("Unable to create the source document.")
			return this.mapDocument(created)
		} catch (error) {
			this.throwIfDuplicate(error, input.referenceNo)
			throw error
		}
	}

	async update(input: UpdateInput): Promise<DocumentOutput> {
		const current = await this.getRow(input.id)
		const next = {
			documentType: input.documentType ?? current.documentType,
			journalKind: input.journalKind ?? current.journalKind,
			documentDate: input.documentDate ?? formatDateInManila(current.documentDate),
			partyName: input.partyName ?? current.partyName,
			invoiceNo: input.invoiceNo === undefined ? current.invoiceNo : input.invoiceNo,
			referenceNo: input.referenceNo ?? current.referenceNo,
			description: input.description ?? current.description,
			taxTreatment: input.taxTreatment ?? current.taxTreatment,
			grossAmount: input.grossAmount ?? current.grossAmount,
			vatRate: input.vatRate ?? current.vatRate,
		}
		this.validateBusinessRules(next)

		try {
			const [updated] = await this.db
				.update(looseleafSourceDocuments)
				.set({
					documentType: input.documentType,
					journalKind: input.journalKind,
					documentDate: input.documentDate ? dateAtStartOfDay(input.documentDate) : undefined,
					partyTin: input.partyTin === undefined ? undefined : cleanOptional(input.partyTin),
					partyName: input.partyName?.trim(),
					partyAddress:
						input.partyAddress === undefined ? undefined : cleanOptional(input.partyAddress),
					invoiceNo: input.invoiceNo === undefined ? undefined : cleanOptional(input.invoiceNo),
					referenceNo: input.referenceNo?.trim(),
					description: input.description?.trim(),
					taxTreatment: input.taxTreatment,
					grossAmount: input.grossAmount ? Number(input.grossAmount).toFixed(2) : undefined,
					vatRate: input.vatRate ? Number(input.vatRate).toFixed(6) : undefined,
					updatedAt: new Date(),
				})
				.where(eq(looseleafSourceDocuments.id, input.id))
				.returning()

			if (!updated) throw new NotFoundException(`Source document #${input.id} not found.`)
			return this.mapDocument(updated)
		} catch (error) {
			this.throwIfDuplicate(error, next.referenceNo)
			throw error
		}
	}

	async remove(id: number) {
		await this.getRow(id)
		await this.db.delete(looseleafSourceDocuments).where(eq(looseleafSourceDocuments.id, id))
	}

	private async resolveCompany(preferredId?: string) {
		const [company] = preferredId?.trim()
			? await this.db
					.select({
						id: companies.id,
						legalName: companies.legalName,
						tin: companies.tin,
						businessAddress: companies.businessAddress,
					})
					.from(companies)
					.where(eq(companies.id, preferredId.trim()))
					.limit(1)
			: await this.db
					.select({
						id: companies.id,
						legalName: companies.legalName,
						tin: companies.tin,
						businessAddress: companies.businessAddress,
					})
					.from(companies)
					.orderBy(companies.createdAt)
					.limit(1)

		if (!company) {
			throw new NotFoundException(
				preferredId ? `Company ${preferredId} not found.` : "No company is configured."
			)
		}
		return company
	}

	private async getRow(id: number) {
		const [row] = await this.db
			.select()
			.from(looseleafSourceDocuments)
			.where(eq(looseleafSourceDocuments.id, id))
			.limit(1)
		if (!row) throw new NotFoundException(`Source document #${id} not found.`)
		return row
	}

	private mapDocument(row: DocumentRow): DocumentOutput {
		return {
			...row,
			documentDate: formatDateInManila(row.documentDate),
			grossAmount: Number(row.grossAmount).toFixed(2),
			vatRate: Number(row.vatRate).toFixed(6),
			...projectLooseleafDocument({
				documentType: row.documentType,
				taxTreatment: row.taxTreatment,
				grossAmount: row.grossAmount,
				vatRate: row.vatRate,
			}),
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}
	}

	private validateBusinessRules(input: {
		documentType: "sale" | "purchase"
		invoiceNo?: string | null
		partyName: string
		referenceNo: string
		description: string
		grossAmount: string
		vatRate: string
	}) {
		if (!input.partyName.trim()) throw new BadRequestException("Party name is required.")
		if (!input.referenceNo.trim()) throw new BadRequestException("Reference number is required.")
		if (!input.description.trim()) throw new BadRequestException("Description is required.")
		if (input.documentType === "sale" && !input.invoiceNo?.trim()) {
			throw new BadRequestException("Invoice number is required for sales.")
		}
		if (!Number.isFinite(Number(input.grossAmount)) || Number(input.grossAmount) <= 0) {
			throw new BadRequestException("Gross amount must be positive.")
		}
		if (!Number.isFinite(Number(input.vatRate)) || Number(input.vatRate) < 0) {
			throw new BadRequestException("VAT rate must be valid.")
		}
	}

	private throwIfDuplicate(error: unknown, referenceNo: string): never | void {
		if (
			error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: string }).code === "23505"
		) {
			throw new ConflictException(`Reference ${referenceNo.trim()} already exists.`)
		}
	}
}
