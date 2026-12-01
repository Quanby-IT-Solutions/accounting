import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common"
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"

import {
	fiveDigitBranchCode,
	HEAD_OFFICE_SERIES_CODE,
	isHeadOfficeSeriesCode,
	lastIssuedSerial,
	normalizeSellerBranchCode,
	seriesBranchCode,
	takeNextSerial,
} from "@repo/contracts/bir-functional"
import { adjustmentSeriesByType } from "@repo/contracts/src/adjustment-series"
import { createDBClient } from "@repo/db/client"
import {
	branchDocumentSeries,
	documentSeries,
	offlineNumberBlocks,
	offlineNumberUsage,
	salesInvoices,
} from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import type { V1Inputs } from "@/config/contract-types"
import { SalesInvoiceOfficialReceiptService } from "@/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.service"
import { SalesSummaryService } from "@/modules/v1/sales-summary/sales-summary.service"

@Injectable()
export class EinvoiceFunctionalService {
	private readonly db = createDBClient()
	private readonly salesSummary = new SalesSummaryService()

	constructor(private readonly invoices: SalesInvoiceOfficialReceiptService) {}

	statutoryBook(
		input: {
			book: "senior_citizen" | "pwd" | "national_athlete_coach" | "solo_parent" | "mov"
			from?: string | null
			to?: string | null
		},
		actorId: string
	) {
		return this.salesSummary.statutoryBook(actorId, input)
	}

	async manualInvoices(input: V1Inputs["einvoiceFunctional"]["manualInvoices"], actorId: string) {
		const companyId = (await requireCompanyActor(actorId)).companyId
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const from = input?.from
		const to = input?.to
		if (from && to && from > to)
			throw new BadRequestException("The period end is before the start.")
		const rows = await this.db
			.select()
			.from(salesInvoices)
			.where(
				and(
					eq(salesInvoices.companyId, companyId),
					sql`manual_serial IS NOT NULL`,
					from ? gte(salesInvoices.transactionDate, new Date(`${from}T00:00:00+08:00`)) : undefined,
					to ? lte(salesInvoices.transactionDate, new Date(`${to}T23:59:59+08:00`)) : undefined
				)
			)
			.orderBy(desc(salesInvoices.transactionDate), desc(salesInvoices.id))
		const details = await this.manualDetails(rows.map(row => row.id))
		return rows.map(row => ({
			id: row.id,
			invoiceNo: row.invoiceNo || row.receiptNo,
			manualSerial: details.get(row.id)?.manualSerial || "",
			downtimeReason: details.get(row.id)?.downtimeReason ?? null,
			downtimeFrom: details.get(row.id)?.downtimeFrom ?? null,
			downtimeTo: details.get(row.id)?.downtimeTo ?? null,
			transactionDate: row.transactionDate ? row.transactionDate.toISOString().slice(0, 10) : null,
			status: row.status,
			grossAmount: row.grossAmount,
			netAmount: row.netAmount,
		}))
	}

	async reserveOfflineBlock(
		input: V1Inputs["einvoiceFunctional"]["reserveOfflineBlock"],
		actorId: string
	) {
		if (!(await schemaCapability(this.db)).birFunctional)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException(
				"Accounting write access is required to reserve invoice numbers."
			)
		const companyId = actor.companyId
		const branchCode = normalizeSellerBranchCode(input.branchCode)
		if (!branchCode) throw new BadRequestException("Branch code must be exactly five digits.")
		const seriesCode = seriesBranchCode(branchCode) ?? HEAD_OFFICE_SERIES_CODE
		return this.db.transaction(async tx => {
			const ready = await schemaCapability(tx)
			if (ready.branchSeries && seriesCode !== HEAD_OFFICE_SERIES_CODE) {
				const [branchSeries] = await tx
					.select()
					.from(branchDocumentSeries)
					.where(
						and(
							eq(branchDocumentSeries.companyId, companyId),
							inArray(branchDocumentSeries.branchCode, [
								seriesCode,
								fiveDigitBranchCode(seriesCode),
							]),
							eq(branchDocumentSeries.documentType, input.documentType),
							eq(branchDocumentSeries.isActive, true)
						)
					)
					.limit(1)
					.for("update")
				if (branchSeries) {
					const taken = takeNextSerial({
						startNo: Number(branchSeries.startNo),
						nextNo: Number(branchSeries.nextNo),
						endNo: Number(branchSeries.endNo),
					})
					if ("error" in taken)
						throw new BadRequestException(
							"The branch invoice series does not have enough unused numbers."
						)
					const start = taken.number
					const end = start + input.size - 1
					if (end > Number(branchSeries.endNo))
						throw new BadRequestException(
							"The branch invoice series does not have enough unused numbers."
						)
					await tx
						.update(branchDocumentSeries)
						.set({ nextNo: end + 1, updatedAt: new Date() })
						.where(eq(branchDocumentSeries.id, branchSeries.id))
					const [block] = await tx
						.insert(offlineNumberBlocks)
						.values({
							companyId,
							branchCode,
							deviceId: input.deviceId,
							documentType: input.documentType,
							prefix: branchSeries.prefix,
							startNo: start,
							endNo: end,
							nextNo: start,
						})
						.returning()
					if (!block) throw new BadRequestException("The number block was not reserved.")
					await tx.execute(sql`
						UPDATE offline_number_blocks SET counter_scope = 'branch' WHERE id = ${block.id}
					`)
					await tx.insert(offlineNumberUsage).values(
						Array.from({ length: input.size }, (_unused, index) => ({
							blockId: block.id,
							numberValue: start + index,
							status: "unused",
						}))
					)
					return {
						id: block.id,
						deviceId: block.deviceId,
						branchCode: block.branchCode,
						documentType: block.documentType,
						startNo: start,
						endNo: end,
						nextNo: start,
						unused: input.size,
					}
				}
			}
			const [series] = await tx
				.select()
				.from(documentSeries)
				.where(
					and(
						eq(documentSeries.companyId, companyId),
						eq(documentSeries.documentType, input.documentType),
						eq(documentSeries.isPrimary, true),
						eq(documentSeries.isActive, true)
					)
				)
				.limit(1)
				.for("update")
			if (!series) throw new NotFoundException("No active company series is available to reserve.")
			const start = Number(series.nextNo)
			const end = start + input.size - 1
			if (end > Number(series.endNo))
				throw new BadRequestException("The company series does not have enough unused numbers.")
			await tx
				.update(documentSeries)
				.set({ nextNo: end + 1, updatedAt: new Date() })
				.where(eq(documentSeries.id, series.id))
			const [block] = await tx
				.insert(offlineNumberBlocks)
				.values({
					companyId,
					branchCode,
					deviceId: input.deviceId,
					documentType: input.documentType,
					prefix: series.prefix,
					startNo: start,
					endNo: end,
					nextNo: start,
				})
				.returning()
			if (!block) throw new BadRequestException("The number block was not reserved.")
			await tx.insert(offlineNumberUsage).values(
				Array.from({ length: input.size }, (_unused, index) => ({
					blockId: block.id,
					numberValue: start + index,
					status: "unused",
				}))
			)
			return {
				id: block.id,
				deviceId: block.deviceId,
				branchCode: block.branchCode,
				documentType: block.documentType,
				startNo: start,
				endNo: end,
				nextNo: start,
				unused: input.size,
			}
		})
	}

	async offlineBlocks(actorId: string) {
		if (!(await schemaCapability(this.db)).birFunctional) return []
		const companyId = (await requireCompanyActor(actorId)).companyId
		const blocks = await this.db
			.select()
			.from(offlineNumberBlocks)
			.where(eq(offlineNumberBlocks.companyId, companyId))
			.orderBy(desc(offlineNumberBlocks.id))
		const usage = blocks.length
			? await this.db
					.select({
						blockId: offlineNumberUsage.blockId,
						unused: sql<number>`count(*) filter (where ${offlineNumberUsage.status} = 'unused')`,
					})
					.from(offlineNumberUsage)
					.where(
						inArray(
							offlineNumberUsage.blockId,
							blocks.map(block => block.id)
						)
					)
					.groupBy(offlineNumberUsage.blockId)
			: []
		const unusedByBlock = new Map(usage.map(row => [row.blockId, Number(row.unused)]))
		return blocks.map(block => ({
			id: block.id,
			deviceId: block.deviceId,
			branchCode: block.branchCode,
			documentType: block.documentType,
			startNo: Number(block.startNo),
			endNo: Number(block.endNo),
			nextNo: Number(block.nextNo),
			unused: unusedByBlock.get(block.id) ?? 0,
		}))
	}

	async saveBranchSeries(
		input: V1Inputs["einvoiceFunctional"]["saveBranchSeries"],
		actorId: string
	) {
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting write access is required to change a branch series.")
		const companyId = actor.companyId
		const seriesCode = seriesBranchCode(input.branchCode)
		if (!seriesCode)
			throw new BadRequestException(
				"Branch code must be 000 for the head office or 001, 002, and so on."
			)
		if (seriesCode === HEAD_OFFICE_SERIES_CODE)
			throw new BadRequestException(
				"Head office 000 keeps the existing company series. Its next number is not reset."
			)
		if (input.startNo > input.nextNo || input.nextNo > input.endNo)
			throw new BadRequestException("The next number must sit inside the branch range.")
		const storedCode = fiveDigitBranchCode(seriesCode)
		if (ready.branchSeries) {
			const branch = rowsOf<{ id: number }>(
				await this.db.execute(sql`
					SELECT id FROM branches
					WHERE company_id = ${companyId}
						AND (series_code = ${seriesCode} OR code IN (${seriesCode}, ${storedCode}))
					LIMIT 1
				`)
			)[0]
			if (!branch)
				throw new BadRequestException("Create the branch before saving its invoice series.")
		}
		const [current] = await this.db
			.select()
			.from(branchDocumentSeries)
			.where(
				and(
					eq(branchDocumentSeries.companyId, companyId),
					inArray(branchDocumentSeries.branchCode, [seriesCode, storedCode]),
					eq(branchDocumentSeries.documentType, input.documentType),
					eq(branchDocumentSeries.isActive, true)
				)
			)
			.limit(1)
		if (current && input.nextNo < Number(current.nextNo))
			throw new BadRequestException("The next branch number cannot go backwards.")
		const adjustmentSeries = adjustmentSeriesByType(input.documentType)
		const values = {
			prefix: adjustmentSeries?.prefix ?? input.prefix?.trim() ?? "",
			startNo: current ? Number(current.startNo) : input.startNo,
			nextNo: input.nextNo,
			endNo: input.endNo,
			updatedAt: new Date(),
		}
		try {
			const [saved] = current
				? await this.db
						.update(branchDocumentSeries)
						.set(values)
						.where(eq(branchDocumentSeries.id, current.id))
						.returning()
				: await this.db
						.insert(branchDocumentSeries)
						.values({
							companyId,
							branchCode: storedCode,
							documentType: input.documentType,
							...values,
						})
						.returning()
			if (!saved) throw new BadRequestException("The branch series was not saved.")
			if (ready.branchSeries) {
				await this.db.execute(sql`
					UPDATE branch_document_series
					SET atp_no = ${input.atpNo?.trim() || null},
						ptu_no = ${input.ptuNo?.trim() || null}
					WHERE id = ${saved.id} AND company_id = ${companyId}
				`)
			}
			const listed = await this.branchSeries(actorId)
			const match = listed.find(row => row.id === saved.id && row.source === "branch")
			if (match) return match
			return {
				id: saved.id,
				branchCode: seriesCode,
				branchName: seriesCode,
				documentType: saved.documentType,
				prefix: saved.prefix,
				startNo: Number(saved.startNo),
				nextNo: Number(saved.nextNo),
				endNo: Number(saved.endNo),
				lastIssued: lastIssuedSerial(Number(saved.nextNo), Number(saved.startNo)),
				atpNo: input.atpNo?.trim() || null,
				ptuNo: input.ptuNo?.trim() || null,
				source: "branch" as const,
			}
		} catch (error) {
			const code = (error as { code?: string; cause?: { code?: string } }).code
			const cause = (error as { cause?: { code?: string } }).cause?.code
			if (code === "23505" || cause === "23505")
				throw new ConflictException("An active series already exists for this branch and document.")
			throw error
		}
	}

	async branchSeries(actorId: string) {
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional) return []
		const companyId = (await requireCompanyActor(actorId)).companyId
		const directory = await this.branchNames(companyId, ready.branchSeries)
		const issued = ready.branchSeries
			? await this.issuedNumbers(companyId)
			: new Map<string, number>()
		const companyRows = await this.db
			.select()
			.from(documentSeries)
			.where(
				and(
					eq(documentSeries.companyId, companyId),
					eq(documentSeries.isPrimary, true),
					eq(documentSeries.isActive, true)
				)
			)
		const branchRows = await this.db
			.select()
			.from(branchDocumentSeries)
			.where(
				and(eq(branchDocumentSeries.companyId, companyId), eq(branchDocumentSeries.isActive, true))
			)
			.orderBy(branchDocumentSeries.branchCode)
		const permits = ready.branchSeries ? await this.branchPermits(companyId) : new Map()
		const headOffice = directory.find(branch => branch.code === HEAD_OFFICE_SERIES_CODE)
		const companySeries = companyRows
			.filter(row =>
				["sales_invoice", "service_invoice", "commercial_invoice", "invoice"].includes(
					String(row.documentType)
				)
			)
			.map(row => {
				const documentType = row.documentType === "invoice" ? "sales_invoice" : row.documentType
				const counterLast = lastIssuedSerial(Number(row.nextNo), Number(row.startNo))
				const issuedLast = issued.get(`${HEAD_OFFICE_SERIES_CODE}:${documentType}`) ?? null
				const lastIssued =
					issuedLast === null
						? counterLast
						: counterLast === null
							? issuedLast
							: Math.max(counterLast, issuedLast)
				return {
					id: row.id,
					branchCode: HEAD_OFFICE_SERIES_CODE,
					branchName: headOffice?.name || "Head Office",
					documentType,
					prefix: "",
					startNo: Number(row.startNo),
					nextNo: Number(row.nextNo),
					endNo: Number(row.endNo),
					lastIssued,
					atpNo: row.atpNo,
					ptuNo: row.ptuNo,
					source: "company" as const,
				}
			})
		const branchSeries = branchRows
			.filter(row => !isHeadOfficeSeriesCode(row.branchCode))
			.map(row => {
				const code = seriesBranchCode(row.branchCode) ?? row.branchCode
				const permit = permits.get(row.id)
				const counterLast = lastIssuedSerial(Number(row.nextNo), Number(row.startNo))
				const issuedLast = issued.get(`${code}:${row.documentType}`) ?? null
				return {
					id: row.id,
					branchCode: code,
					branchName: directory.find(branch => branch.code === code)?.name || `Branch ${code}`,
					documentType: row.documentType,
					prefix: row.prefix,
					startNo: Number(row.startNo),
					nextNo: Number(row.nextNo),
					endNo: Number(row.endNo),
					lastIssued:
						issuedLast === null
							? counterLast
							: counterLast === null
								? issuedLast
								: Math.max(counterLast, issuedLast),
					atpNo: permit?.atpNo ?? null,
					ptuNo: permit?.ptuNo ?? null,
					source: "branch" as const,
				}
			})
		return [...companySeries, ...branchSeries]
	}

	async branchDirectory(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		const ready = await schemaCapability(this.db)
		const branches = await this.branchNames(actor.companyId, ready.branchSeries)
		const series = ready.birFunctional ? await this.branchSeries(actorId) : []
		return {
			ready: ready.branchSeries,
			canWrite: canWriteCompanyAccounting(actor),
			actorBranchId: actor.branchId ?? null,
			branches,
			series,
		}
	}

	async saveBranch(input: V1Inputs["einvoiceFunctional"]["saveBranch"], actorId: string) {
		const ready = await schemaCapability(this.db)
		if (!ready.branchSeries) throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const actor = await requireCompanyActor(actorId)
		if (!canWriteCompanyAccounting(actor))
			throw new ForbiddenException("Accounting write access is required to change branches.")
		const companyId = actor.companyId
		const seriesCode = seriesBranchCode(input.code)
		if (!seriesCode)
			throw new BadRequestException(
				"Branch code must be 000 for the head office or 001, 002, and so on."
			)
		const storedCode = fiveDigitBranchCode(seriesCode)
		const suffix = (input.tinBranchSuffix?.trim() || storedCode).padStart(
			Math.max(3, (input.tinBranchSuffix?.trim() || storedCode).length),
			"0"
		)
		const now = new Date()
		try {
			if (input.id) {
				const updated = rowsOf<{ id: number }>(
					await this.db.execute(sql`
						UPDATE branches
						SET code = ${storedCode},
							name = ${input.name},
							address = ${input.address},
							series_code = ${seriesCode},
							tin_branch_suffix = ${suffix},
							is_head_office = ${seriesCode === HEAD_OFFICE_SERIES_CODE},
							updated_at = ${now}
						WHERE id = ${input.id} AND company_id = ${companyId}
						RETURNING id
					`)
				)
				if (!updated[0]) throw new NotFoundException("Branch not found in this workspace.")
			} else {
				await this.db.execute(sql`
					INSERT INTO branches (
						company_id, code, name, address, rdo_code, permit_to_use_no,
						is_head_office, is_active, status, series_code, tin_branch_suffix, created_at, updated_at
					)
					VALUES (
						${companyId}, ${storedCode}, ${input.name}, ${input.address}, '', '',
						${seriesCode === HEAD_OFFICE_SERIES_CODE}, true, 'active'::branch_status, ${seriesCode}, ${suffix},
						${now}, ${now}
					)
				`)
			}
		} catch (error) {
			const code = (error as { code?: string; cause?: { code?: string } }).code
			const cause = (error as { cause?: { code?: string } }).cause?.code
			if (code === "23505" || cause === "23505")
				throw new ConflictException("That branch code is already used in this workspace.")
			throw error
		}
		const saved = (await this.branchNames(companyId, true)).find(
			branch => branch.code === seriesCode
		)
		if (!saved) throw new BadRequestException("The branch was not saved.")
		return saved
	}

	private async branchNames(companyId: string, seriesReady: boolean) {
		if (!seriesReady) {
			const rows = rowsOf<{
				id: number
				code: string
				name: string
				address: string
				isHeadOffice: boolean
			}>(
				await this.db.execute(sql`
					SELECT id, code, name, address, is_head_office AS "isHeadOffice"
					FROM branches WHERE company_id = ${companyId}
					ORDER BY is_head_office DESC, code
				`)
			)
			return rows.map(row => ({
				id: row.id,
				code: seriesBranchCode(row.code) ?? row.code,
				name: row.name,
				address: row.address,
				tinBranchSuffix: /^\d{5}$/.test(row.code) ? row.code : "",
				isHeadOffice: row.isHeadOffice || seriesBranchCode(row.code) === HEAD_OFFICE_SERIES_CODE,
			}))
		}
		const rows = rowsOf<{
			id: number
			code: string
			name: string
			address: string
			tinBranchSuffix: string | null
			isHeadOffice: boolean
		}>(
			await this.db.execute(sql`
				SELECT id, COALESCE(series_code, code) AS code, name, address,
					tin_branch_suffix AS "tinBranchSuffix", is_head_office AS "isHeadOffice"
				FROM branches WHERE company_id = ${companyId}
				ORDER BY is_head_office DESC, series_code NULLS LAST, code
			`)
		)
		return rows.map(row => ({
			id: row.id,
			code: seriesBranchCode(row.code) ?? row.code,
			name: row.name,
			address: row.address,
			tinBranchSuffix: row.tinBranchSuffix ?? "",
			isHeadOffice: row.isHeadOffice || seriesBranchCode(row.code) === HEAD_OFFICE_SERIES_CODE,
		}))
	}

	private async issuedNumbers(companyId: string) {
		const rows = rowsOf<{ branchCode: string; documentType: string; lastIssued: number | string }>(
			await this.db.execute(sql`
				SELECT series_branch_code AS "branchCode",
					CASE WHEN document_type::text = 'invoice' THEN 'sales_invoice' ELSE document_type::text END AS "documentType",
					MAX(series_number) AS "lastIssued"
				FROM sales_invoice
				WHERE company_id = ${companyId} AND series_number IS NOT NULL AND series_branch_code IS NOT NULL
				GROUP BY 1, 2
			`)
		)
		return new Map(
			rows.map(row => [`${row.branchCode}:${row.documentType}`, Number(row.lastIssued)])
		)
	}

	private async branchPermits(companyId: string) {
		const rows = rowsOf<{ id: number; atpNo: string | null; ptuNo: string | null }>(
			await this.db.execute(sql`
				SELECT id, atp_no AS "atpNo", ptu_no AS "ptuNo"
				FROM branch_document_series
				WHERE company_id = ${companyId}
			`)
		)
		return new Map(rows.map(row => [row.id, row]))
	}

	private async manualDetails(ids: number[]) {
		const details = new Map<
			number,
			{
				manualSerial: string | null
				downtimeReason: string | null
				downtimeFrom: string | null
				downtimeTo: string | null
			}
		>()
		if (!ids.length) return details
		const rows = rowsOf<{
			id: number
			manualSerial: string | null
			downtimeReason: string | null
			downtimeFrom: string | null
			downtimeTo: string | null
		}>(
			await this.db.execute(sql`
				SELECT id, manual_serial AS "manualSerial", downtime_reason AS "downtimeReason",
					downtime_from::text AS "downtimeFrom", downtime_to::text AS "downtimeTo"
				FROM sales_invoice WHERE id IN (${sql.join(
					ids.map(id => sql`${id}`),
					sql`, `
				)})
			`)
		)
		for (const row of rows) details.set(row.id, row)
		return details
	}

	async schemaStatus() {
		return schemaCapability(this.db)
	}

	sendReceipt(paymentId: number, actorId: string) {
		return this.invoices.deliverPaymentReceipt(paymentId, actorId)
	}

	sendToBuyer(id: number, actorId: string) {
		return this.invoices.deliverBuyerCopy(id, actorId, false)
	}

	customerLink(id: number, actorId: string) {
		return this.invoices.issueCustomerLink(id, actorId)
	}

	revokeCustomerLinks(id: number, actorId: string) {
		return this.invoices.revokeCustomerLinks(id, actorId)
	}

	publicInvoice(token: string) {
		return this.invoices.publicBuyerInvoice(token)
	}

	publicInvoicePdf(token: string) {
		return this.invoices.publicBuyerInvoicePdf(token)
	}
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}
