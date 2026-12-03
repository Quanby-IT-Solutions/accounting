import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	UnauthorizedException,
} from "@nestjs/common"
import { eq, sql } from "drizzle-orm"

import {
	ACCOUNTANT_APP_ROUTE_PATHS,
	APP_ROUTE_PATHS,
	COMPANY_ADMIN_APP_ROUTE_PATHS,
	CORE_APP_ROUTE_PATHS,
	normalizeAllowedRoutes,
	roleHasCapability,
	toAppRole,
} from "@repo/contracts"
import { CreateSalesInvoiceSchema } from "@repo/contracts/src/modules/v1/sales-invoice-official-receipt/sales-invoice-official-receipt.schema"
import { createDBClient } from "@repo/db/client"
import { salesInvoices, userPageAccess, users } from "@repo/db/schema"

import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import { workspaceUser } from "@/common/security/workspace-user"

import { SalesInvoiceOfficialReceiptService } from "../sales-invoice-official-receipt/sales-invoice-official-receipt.service"
import { SAVE } from "./accounting-records"
import { findOfflineReceipt } from "./offline-receipts"
import {
	canonicalOfflineJson,
	offlineLeaseExpiresAt,
	offlinePermissions,
	offlinePlanModule,
	offlineRequestHash,
	offlineSyncSchema,
	parseOfflinePlan,
	type OfflineMutationIdentity,
	type OfflineSyncResult,
} from "./offline.model"

type OfflineSession = {
	user: { id: string }
	session?: { expiresAt?: Date | string | number }
} | null

@Injectable()
export class OfflineService {
	private readonly db = createDBClient()
	constructor(private readonly invoices: SalesInvoiceOfficialReceiptService) {}

	private async workspace(session: OfflineSession) {
		if (!session?.user?.id) throw new UnauthorizedException("Authentication required.")
		let expiresAt: string
		try {
			expiresAt = offlineLeaseExpiresAt(session.session?.expiresAt)
		} catch {
			throw new UnauthorizedException("Your session has expired. Sign in again.")
		}
		const [storedActor] = await this.db
			.select({
				id: users.id,
				companyId: users.companyId,
				name: users.name,
				role: users.role,
				suspended: users.isSuspended,
				lockedAt: users.lockedAt,
			})
			.from(users)
			.where(eq(users.id, session.user.id))
			.limit(1)
		const scoped = getWorkspaceActor(session.user.id)
		const actor = workspaceUser(session.user.id, storedActor)
		const role = toAppRole(actor?.role)
		if (!actor || actor.suspended || actor.lockedAt || !role)
			throw new ForbiddenException("Your account cannot access this workspace.")
		if (!actor.companyId)
			throw new ConflictException("Set up your company before enabling offline work.")
		const branchScope = await requireCompanyBranchScope(session.user.id, {}, this.db)
		const grants = scoped?.isClientWorkspace
			? scoped.isAdmin
				? COMPANY_ADMIN_APP_ROUTE_PATHS
				: scoped.role === "accountant"
					? ACCOUNTANT_APP_ROUTE_PATHS
					: CORE_APP_ROUTE_PATHS
			: actor.role === "super_administrator"
				? APP_ROUTE_PATHS
				: (
						await this.db
							.select({ routePath: userPageAccess.routePath })
							.from(userPageAccess)
							.where(eq(userPageAccess.userId, actor.id))
					).map(grant => grant.routePath)
		return {
			actor,
			role,
			companyId: actor.companyId,
			branchId: branchScope.branchId,
			allowedRoutes: normalizeAllowedRoutes(grants),
			expiresAt,
		}
	}

	private async lastInvoiceNumber(companyId: string) {
		try {
			const high = (await this.db.execute(sql`
					SELECT COALESCE(MAX(CASE WHEN invoice_no ~ '^[0-9]+$' THEN invoice_no::bigint END), 0) AS high
					FROM sales_invoice
					WHERE company_id = ${companyId} AND record_origin IS DISTINCT FROM 'historical'
				`)) as { rows?: { high?: string | number }[] } | { high?: string | number }[]
			const highRows = Array.isArray(high) ? high : (high.rows ?? [])
			const series = (await this.db.execute(sql`
					SELECT start_no AS "startNo"
					FROM document_series
					WHERE company_id = ${companyId}
						AND document_type IN ('sales_invoice', 'invoice')
						AND is_primary = true AND is_active = true
					ORDER BY CASE WHEN document_type = 'sales_invoice' THEN 0 ELSE 1 END
					LIMIT 1
				`)) as { rows?: { startNo?: string | number }[] } | { startNo?: string | number }[]
			const seriesRows = Array.isArray(series) ? series : (series.rows ?? [])
			const issued = Number(highRows[0]?.high ?? 0)
			const floor = Math.max(0, Number(seriesRows[0]?.startNo ?? 1) - 1)
			return Math.max(Number.isFinite(issued) ? issued : 0, floor)
		} catch {
			return 0
		}
	}

	async context(session: OfflineSession) {
		const { actor, companyId, branchId, allowedRoutes, expiresAt } = await this.workspace(session)
		return {
			userId: actor.id,
			companyId,
			branchId,
			name: actor.name,
			allowedRoutes,
			expiresAt,
			lastInvoiceNumber: await this.lastInvoiceNumber(companyId),
		}
	}

	async sync(session: OfflineSession, body: unknown): Promise<OfflineSyncResult> {
		const parsed = offlineSyncSchema.safeParse(body)
		if (!parsed.success)
			throw new BadRequestException(
				"Invalid offline operation. Reload the offline workspace and retry."
			)
		const input = parsed.data
		if (canonicalOfflineJson(input.payload).length > 128 * 1024)
			throw new BadRequestException("This offline draft is too large to sync.")
		const workspace = await this.workspace(session)
		if (input.companyId !== workspace.companyId)
			throw new ForbiddenException(
				"Sign in to the company that created this offline draft before syncing."
			)
		const permission = offlinePermissions[input.kind]
		if (
			!workspace.allowedRoutes.some(route => route === permission.route) ||
			!roleHasCapability(workspace.role, permission.capability)
		)
			throw new ForbiddenException("This accounting page is no longer enabled for your account.")

		let payload: Record<string, unknown>
		try {
			if (input.kind === "sales-draft") {
				payload = CreateSalesInvoiceSchema.strict().parse(input.payload)
				if (payload.companyId !== workspace.companyId)
					throw new Error("The invoice belongs to another company workspace.")
				payload.cashierId = workspace.actor.id
			} else payload = parseOfflinePlan(input.kind, input.payload)
		} catch (error) {
			throw new BadRequestException(
				error instanceof Error ? error.message : "Invalid offline draft."
			)
		}
		const identity: OfflineMutationIdentity = {
			userId: workspace.actor.id,
			companyId: workspace.companyId,
			mutationId: input.mutationId,
			requestHash: offlineRequestHash(
				workspace.actor.id,
				workspace.companyId,
				input.mutationId,
				input.kind,
				payload,
				input.createdAt && input.offlineReference
					? { offlineCreatedAt: input.createdAt, offlineReference: input.offlineReference }
					: undefined
			),
			...(input.createdAt && input.offlineReference
				? { offlineCreatedAt: input.createdAt, offlineReference: input.offlineReference }
				: {}),
		}
		if (input.kind === "sales-draft")
			await requireCompanyBranchScope(
				workspace.actor.id,
				{
					write: true,
					requestedBranchId: payload.branchId as number | undefined,
					requireConcrete: true,
				},
				this.db
			)
		// Permissions are checked before looking up a receipt, including on retries.
		const completed = await findOfflineReceipt(this.db, identity)
		if (completed) {
			if (input.kind === "sales-draft")
				await this.invoices.get(Number(completed.recordId), workspace.actor.id)
			return completed
		}

		if (input.kind === "sales-draft") {
			const transactionNo = `OFFLINE-${input.mutationId}`
			const existing = await this.findSalesDraft(transactionNo, identity)
			if (existing) return existing
			try {
				await this.invoices.create(
					CreateSalesInvoiceSchema.parse(payload),
					{
						transactionNo,
						qlegalRequestHash: identity.requestHash,
						draftOnly: true,
						offlineReceipt: identity,
					},
					workspace.actor.id
				)
			} catch (error) {
				// Unique-key races and a lost connection after COMMIT both replay the
				// receipt. No retry ever invokes the posting/payment workflow.
				const receipt = await findOfflineReceipt(this.db, identity)
				if (receipt) {
					await this.invoices.get(Number(receipt.recordId), workspace.actor.id)
					return receipt
				}
				const duplicate = await this.findSalesDraft(transactionNo, identity)
				if (duplicate) return duplicate
				throw error
			}
			const receipt = await findOfflineReceipt(this.db, identity)
			if (!receipt)
				throw new ConflictException(
					"The draft sync result could not be confirmed. Retry the same draft."
				)
			return receipt
		}

		const response = await SAVE(
			session,
			offlinePlanModule(input.kind),
			new Request("http://backend/offline/sync", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(payload),
			}),
			identity
		)
		const result = (await response.json()) as { message?: string; offlineSync?: OfflineSyncResult }
		if (!response.ok)
			throw new HttpException(
				result.message ?? "The offline plan could not be synced.",
				response.status
			)
		if (!result.offlineSync)
			throw new ConflictException(
				"The plan sync result could not be confirmed. Retry the same draft."
			)
		return result.offlineSync
	}

	private async findSalesDraft(
		transactionNo: string,
		identity: OfflineMutationIdentity
	): Promise<OfflineSyncResult | null> {
		const [invoice] = await this.db
			.select({
				id: salesInvoices.id,
				companyId: salesInvoices.companyId,
				cashierId: salesInvoices.cashierId,
				requestHash: salesInvoices.qlegalRequestHash,
				invoiceNo: salesInvoices.invoiceNo,
				receiptNo: salesInvoices.receiptNo,
				createdAt: salesInvoices.createdAt,
				offlineReference: salesInvoices.offlineReference,
				offlineCreatedAt: salesInvoices.offlineCreatedAt,
			})
			.from(salesInvoices)
			.where(eq(salesInvoices.transactionNo, transactionNo))
			.limit(1)
		if (!invoice) return null
		await this.invoices.get(invoice.id, identity.userId)
		if (
			invoice.companyId !== identity.companyId ||
			invoice.cashierId !== identity.userId ||
			invoice.requestHash !== identity.requestHash ||
			(invoice.offlineReference ?? undefined) !== identity.offlineReference ||
			invoice.offlineCreatedAt?.toISOString() !== identity.offlineCreatedAt
		)
			throw new ConflictException(
				"This offline draft ID was already used with different details. Keep the original operation or create a new draft."
			)
		return {
			mutationId: identity.mutationId,
			kind: "sales-draft",
			recordId: String(invoice.id),
			referenceNo: invoice.invoiceNo ?? invoice.receiptNo,
			syncedAt: invoice.createdAt.toISOString(),
			...(invoice.offlineReference && invoice.offlineCreatedAt
				? {
						offlineReference: invoice.offlineReference,
						offlineCreatedAt: invoice.offlineCreatedAt.toISOString(),
					}
				: {}),
		}
	}
}
