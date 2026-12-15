import { BadRequestException, ConflictException, Injectable } from "@nestjs/common"
import { sql } from "drizzle-orm"

import { seriesBranchCode } from "@repo/contracts/bir-functional"
import {
	formatInvoiceNumber,
	normalizeInvoiceNumberDigits,
} from "@repo/contracts/receipt-template"
import { createDBClient } from "@repo/db/client"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"
import {
	assertOfflineNumberReservationAllowed,
	OFFLINE_RESERVATION_BLOCK_SIZE,
} from "@/modules/v1/sales-controls/offline-number-reservation-policy"

import { EinvoiceFunctionalService } from "./einvoice-functional.service"

/** The audit row that binds a block to its user, device, branch and request. */
export const RESERVATION_AUDIT = {
	module: "offline-numbers",
	entityName: "Offline number reservation",
} as const

type Reservation = V1Outputs["einvoiceFunctional"]["reserveOfflineNumbers"]
type Executor = Pick<ReturnType<typeof createDBClient>, "execute">

type Binding = {
	blockId: number | string
	userId: string | null
	createdAt: Date | string
	values: {
		requestId?: string
		deviceId?: string
		branchId?: number
		documentType?: string
		prefix?: string
		digits?: number
	} | null
}

function rowsOf<T>(result: unknown): T[] {
	if (Array.isArray(result)) return result as T[]
	if (result && typeof result === "object" && "rows" in result)
		return ((result as { rows?: T[] }).rows ?? []) as T[]
	return []
}

const BINDING_FIELDS = sql`a.entity_id AS "blockId", a.user_id AS "userId",
	a.created_at AS "createdAt", a.new_values AS "values"`
const BINDING_FILTER = sql`a.module = ${RESERVATION_AUDIT.module}
	AND a.entity_name = ${RESERVATION_AUDIT.entityName} AND a.action = 'create'`

/**
 * RON-340: offline number reservation for the mobile app. Off unless
 * OFFLINE_NUMBER_RESERVATION_ENABLED=true; unset, both routes answer the
 * unchanged offline gate (409). The branch is the session workspace's concrete
 * branch; the size is OFFLINE_RESERVATION_BLOCK_SIZE; numbers are carved from
 * the online counter under its row lock and never reissued.
 *
 * The schema has no user or request column on offline_number_blocks, so the
 * binding (user, branch, device, request UUID) is the reservation's audit row,
 * written in the same transaction as the block.
 */
@Injectable()
export class OfflineNumberReservationService {
	private readonly db = createDBClient()

	constructor(private readonly functional: EinvoiceFunctionalService) {}

	async reserve(
		input: V1Inputs["einvoiceFunctional"]["reserveOfflineNumbers"],
		actorId: string
	): Promise<Reservation> {
		assertOfflineNumberReservationAllowed()
		await this.assertReady()
		const scope = await requireCompanyBranchScope(
			actorId,
			{ write: true, requireConcrete: true },
			this.db
		)
		const branchId = scope.branchId as number
		const companyId = scope.companyId
		const documentType = input.documentType ?? "sales_invoice"
		return this.db.transaction(async tx => {
			// One reservation at a time per company: the request lookup, the open
			// block check and the allocation see each other's results.
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtextextended(${`offline-number-reservation:${companyId}`}, 0))`
			)
			const prior = rowsOf<Binding>(
				await tx.execute(sql`
					SELECT ${BINDING_FIELDS} FROM audit_logs a
					WHERE a.company_id = ${companyId} AND ${BINDING_FILTER}
						AND a.new_values->>'requestId' = ${input.requestId}
					ORDER BY a.id LIMIT 1
				`)
			)[0]
			if (prior) {
				if (
					prior.userId !== actorId ||
					prior.values?.deviceId !== input.deviceId ||
					Number(prior.values?.branchId) !== branchId ||
					prior.values?.documentType !== documentType
				)
					throw new ConflictException({
						message: "This request ID was already used for a different reservation.",
						reason: "REQUEST_ID_REUSED",
					})
				const [view] = await this.views(tx, companyId, [prior])
				if (!view) throw new ConflictException("The earlier reservation could not be read.")
				return { ...view, replayed: true }
			}
			const open = rowsOf<{ blockId: number }>(
				await tx.execute(sql`
					SELECT b.id AS "blockId" FROM audit_logs a
					JOIN offline_number_blocks b ON b.id::text = a.entity_id AND b.company_id = a.company_id
					WHERE a.company_id = ${companyId} AND ${BINDING_FILTER}
						AND a.user_id = ${actorId}
						AND a.new_values->>'deviceId' = ${input.deviceId}
						AND a.new_values->>'branchId' = ${String(branchId)}
						AND b.document_type = ${documentType}
						AND EXISTS (
							SELECT 1 FROM offline_number_usage u
							WHERE u.block_id = b.id AND u.status = 'unused'
						)
					ORDER BY b.id LIMIT 1
				`)
			)[0]
			if (open)
				throw new ConflictException({
					message:
						"This device still holds unused reserved numbers for this branch. Use them before reserving more.",
					reason: "BLOCK_STILL_OPEN",
					blockId: Number(open.blockId),
				})
			const seriesCode = await this.seriesCode(tx, companyId, branchId)
			const allocated = await this.functional.allocateReservedBlock(tx, {
				companyId,
				seriesCode,
				documentType,
				deviceId: input.deviceId,
				size: OFFLINE_RESERVATION_BLOCK_SIZE,
			})
			const { block, prefix, digits } = allocated
			const first = number(prefix, Number(block.startNo), digits)
			const last = number(prefix, Number(block.endNo), digits)
			await recordWorkspaceAudit(tx, {
				companyId,
				branchId,
				userId: actorId,
				action: "create",
				...RESERVATION_AUDIT,
				entityId: String(block.id),
				activity: `Reserved ${OFFLINE_RESERVATION_BLOCK_SIZE} offline invoice numbers for a device`,
				reference: `${first} to ${last}`,
				newValues: {
					requestId: input.requestId,
					deviceId: input.deviceId,
					branchId,
					branchCode: block.branchCode,
					documentType,
					counterScope: allocated.counterScope,
					prefix,
					digits,
					startNo: Number(block.startNo),
					endNo: Number(block.endNo),
					size: OFFLINE_RESERVATION_BLOCK_SIZE,
				},
			})
			const [view] = await this.views(tx, companyId, [
				{
					blockId: block.id,
					userId: actorId,
					createdAt: block.createdAt,
					values: {
						requestId: input.requestId,
						deviceId: input.deviceId,
						branchId,
						documentType,
						prefix,
						digits,
					},
				},
			])
			if (!view) throw new BadRequestException("The number block was not reserved.")
			return { ...view, replayed: false }
		})
	}

	async list(
		input: V1Inputs["einvoiceFunctional"]["offlineNumberReservations"],
		actorId: string
	): Promise<Reservation[]> {
		assertOfflineNumberReservationAllowed()
		await this.assertReady()
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		const bindings = rowsOf<Binding>(
			await this.db.execute(sql`
				SELECT ${BINDING_FIELDS} FROM audit_logs a
				WHERE a.company_id = ${scope.companyId} AND ${BINDING_FILTER}
					AND a.user_id = ${actorId}
					AND a.new_values->>'deviceId' = ${input.deviceId}
					${scope.branchId === null ? sql`` : sql`AND a.new_values->>'branchId' = ${String(scope.branchId)}`}
				ORDER BY a.id
			`)
		)
		return (await this.views(this.db, scope.companyId, bindings)).map(view => ({
			...view,
			replayed: false,
		}))
	}

	private async assertReady() {
		const ready = await schemaCapability(this.db)
		if (!ready.birFunctional || !ready.branchSeries)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
	}

	private async seriesCode(tx: Executor, companyId: string, branchId: number) {
		const row = rowsOf<{ code: string | null }>(
			await tx.execute(sql`
				SELECT CASE WHEN is_head_office THEN '000' ELSE COALESCE(NULLIF(series_code, ''), code) END AS code
				FROM branches WHERE id = ${branchId} AND company_id = ${companyId} LIMIT 1
			`)
		)[0]
		const code = seriesBranchCode(row?.code)
		if (!row?.code?.trim() || !code)
			throw new BadRequestException({
				message: "The selected branch has no valid invoice series code.",
				reason: "NO_SERIES",
			})
		return code
	}

	private async views(
		tx: Executor,
		companyId: string,
		bindings: Binding[]
	): Promise<Omit<Reservation, "replayed">[]> {
		const ids = bindings.map(binding => Number(binding.blockId)).filter(Number.isSafeInteger)
		if (!ids.length) return []
		const idList = sql.join(
			ids.map(id => sql`${id}`),
			sql`, `
		)
		const blocks = rowsOf<{
			id: number
			deviceId: string
			branchCode: string
			documentType: string
			startNo: number | string
			endNo: number | string
			createdAt: Date | string
		}>(
			await tx.execute(sql`
				SELECT id, device_id AS "deviceId", branch_code AS "branchCode",
					document_type AS "documentType", start_no AS "startNo", end_no AS "endNo",
					created_at AS "createdAt"
				FROM offline_number_blocks
				WHERE company_id = ${companyId} AND id IN (${idList})
			`)
		)
		const usage = rowsOf<{
			blockId: number
			numberValue: number | string
			status: string
			salesInvoiceId: number | null
		}>(
			await tx.execute(sql`
				SELECT block_id AS "blockId", number_value AS "numberValue", status,
					sales_invoice_id AS "salesInvoiceId"
				FROM offline_number_usage WHERE block_id IN (${idList})
				ORDER BY block_id, number_value
			`)
		)
		const byId = new Map(blocks.map(block => [Number(block.id), block]))
		return bindings.flatMap(binding => {
			const block = byId.get(Number(binding.blockId))
			const values = binding.values
			if (!block || !values?.requestId || !values.branchId) return []
			const digits = normalizeInvoiceNumberDigits(values.digits)
			const prefix = values.prefix ?? ""
			const numbers = usage
				.filter(row => Number(row.blockId) === Number(block.id))
				.map(row => ({
					seriesNumber: Number(row.numberValue),
					invoiceNo: number(prefix, Number(row.numberValue), digits),
					status: row.status,
					salesInvoiceId: row.salesInvoiceId === null ? null : Number(row.salesInvoiceId),
				}))
			const startNo = Number(block.startNo)
			const endNo = Number(block.endNo)
			return [
				{
					id: Number(block.id),
					requestId: values.requestId,
					deviceId: block.deviceId,
					branchId: Number(values.branchId),
					branchCode: block.branchCode,
					seriesCode: seriesBranchCode(block.branchCode) ?? block.branchCode,
					documentType: block.documentType,
					startNo,
					endNo,
					size: endNo - startNo + 1,
					unused: numbers.filter(row => row.status === "unused").length,
					numbers,
					reservedAt: new Date(block.createdAt).toISOString(),
				},
			]
		})
	}
}

function number(prefix: string, serial: number, digits: number) {
	const body = formatInvoiceNumber(serial, digits)
	return prefix ? `${prefix}${body}` : body
}
