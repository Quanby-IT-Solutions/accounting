import { and, eq } from "drizzle-orm"

import { roleHasCapability, toAppRole } from "@repo/contracts"
import { payrollPeriodRange } from "@repo/contracts/src/payroll-period"
import { createDBClient } from "@repo/db/client"
import { auditLogs, gamPageCollections, userPageAccess, users } from "@repo/db/schema"

import { canWriteCompanyAccounting, type CurrentActor } from "@/common/security/actor-policy"
import { getWorkspaceActor } from "@/common/security/workspace-context"
import { workspaceUser } from "@/common/security/workspace-user"

import {
	accountingRecordModule,
	accountingRecordModules,
	newAccountingRecord,
	parseAccountingRecord,
	type SavedAccountingRecord,
} from "./accounting-records.model"
import { findOfflineReceipt, writeOfflineReceipt } from "./offline-receipts"
import { parseOfflinePlan, type OfflineMutationIdentity } from "./offline.model"
import type { DataSession } from "./types"

function backupAuditAction(
	module: string,
	existing: boolean,
	saved: SavedAccountingRecord
): "create" | "update" | "backup" | "restore_test" {
	if (module !== "backup-disaster-recovery") return existing ? "update" : "create"
	const text = `${saved.backupType ?? ""} ${saved.restoreResult ?? ""} ${saved.status ?? ""}`
	return /restore/i.test(text) ? "restore_test" : "backup"
}

class RecordRequestError extends Error {
	constructor(
		message: string,
		readonly status: number
	) {
		super(message)
	}
}

function assertPayrollPlanningWriter(
	actor: Pick<CurrentActor, "companyId" | "isAdmin" | "role" | "branchId" | "mustChangePassword">
) {
	if (
		actor.mustChangePassword ||
		!canWriteCompanyAccounting(actor) ||
		(!actor.isAdmin && actor.branchId != null)
	)
		throw new RecordRequestError("Company-wide payroll accounting access is required.", 403)
}

async function context(session: DataSession, moduleKey: string) {
	if (!session?.user.id) throw new RecordRequestError("Authentication required.", 401)
	const module = accountingRecordModule(moduleKey)
	if (!module) throw new RecordRequestError("Unsupported accounting record module.", 404)
	const db = createDBClient()
	const [storedActor] = await db
		.select({
			id: users.id,
			role: users.role,
			name: users.name,
			companyId: users.companyId,
			branchId: users.branchId,
			isAdmin: users.isAdmin,
			mustChangePassword: users.mustChangePassword,
			suspended: users.isSuspended,
			lockedAt: users.lockedAt,
		})
		.from(users)
		.where(eq(users.id, session.user.id))
		.limit(1)
	const scoped = getWorkspaceActor(session.user.id)
	const actor = workspaceUser(session.user.id, storedActor)
	const role = toAppRole(actor?.role)
	if (
		!actor ||
		actor.suspended ||
		actor.lockedAt ||
		!role ||
		!roleHasCapability(role, accountingRecordModules[module].capability)
	)
		throw new RecordRequestError("You do not have access to these accounting records.", 403)
	if (role !== "super_administrator" && !scoped?.isClientWorkspace) {
		const [grant] = await db
			.select({ userId: userPageAccess.userId })
			.from(userPageAccess)
			.where(
				and(
					eq(userPageAccess.userId, actor.id),
					eq(userPageAccess.routePath, `/accounting/${module}`)
				)
			)
			.limit(1)
		if (!grant)
			throw new RecordRequestError("This accounting page is not enabled for your account.", 403)
	}
	if (!actor.companyId)
		throw new RecordRequestError("Set up your company before saving accounting records.", 409)
	return { db, actor, module, companyId: actor.companyId, storageKey: `accounting:${module}` }
}

function payload(value: unknown): SavedAccountingRecord[] {
	if (!Array.isArray(value))
		throw new RecordRequestError(
			"Saved accounting records are invalid. Contact an administrator.",
			500
		)
	return value as SavedAccountingRecord[]
}

function errorResponse(error: unknown) {
	if (error instanceof RecordRequestError)
		return Response.json({ message: error.message }, { status: error.status })
	console.error("[accounting-records]", error)
	return Response.json(
		{ message: "The accounting records could not be saved or loaded. Please retry." },
		{ status: 500 }
	)
}

export async function GET(session: DataSession, moduleKey: string): Promise<Response> {
	try {
		const { db, module, storageKey, companyId } = await context(session, moduleKey)
		const [collection] = await db
			.select({ payload: gamPageCollections.payload })
			.from(gamPageCollections)
			.where(
				and(
					eq(gamPageCollections.moduleKey, storageKey),
					eq(gamPageCollections.collectionKey, companyId)
				)
			)
			.limit(1)
		return Response.json({ module, records: collection ? payload(collection.payload) : [] })
	} catch (error) {
		return errorResponse(error)
	}
}

export async function SAVE(
	session: DataSession,
	moduleKey: string,
	request: Request,
	offline?: OfflineMutationIdentity
): Promise<Response> {
	try {
		const { db, actor, module, storageKey, companyId } = await context(session, moduleKey)
		if (offline && module !== "schedules" && module !== "backup-disaster-recovery")
			throw new RecordRequestError("This accounting module does not support offline sync.", 400)
		if (offline && (offline.userId !== actor.id || offline.companyId !== companyId))
			throw new RecordRequestError(
				"The offline workspace does not match your current account.",
				403
			)
		let fields: Record<string, string>
		try {
			const input: unknown = await request.json()
			fields = offline
				? parseOfflinePlan(module === "schedules" ? "schedule" : "backup-plan", input)
				: parseAccountingRecord(module, input)
		} catch (error) {
			throw new RecordRequestError(
				error instanceof Error ? error.message : "Invalid record fields.",
				400
			)
		}
		if (offline) {
			const receipt = await findOfflineReceipt(db, offline)
			if (receipt) return Response.json({ offlineSync: receipt })
		}
		const record = await db.transaction(async tx => {
			await tx
				.insert(gamPageCollections)
				.values({
					moduleKey: storageKey,
					collectionKey: companyId,
					payload: [],
					updatedBy: actor.id,
				})
				.onConflictDoNothing()
			const [collection] = await tx
				.select()
				.from(gamPageCollections)
				.where(
					and(
						eq(gamPageCollections.moduleKey, storageKey),
						eq(gamPageCollections.collectionKey, companyId)
					)
				)
				.for("update")
			const records = payload(collection?.payload)
			const existing = fields.id ? records.find(record => record.id === fields.id) : undefined
			if (fields.id && !existing)
				throw new RecordRequestError("This record no longer exists in your company workspace.", 404)
			if (existing && (!fields.updatedAt || fields.updatedAt !== existing.updatedAt))
				throw new RecordRequestError(
					"This record changed since you opened it. Reload before editing.",
					409
				)
			const updatedFields = existing ? { ...existing, ...fields } : fields
			if (module === "payroll" && updatedFields.payrollType) {
				assertPayrollPlanningWriter(actor)
				if (existing && !fields.payFrequency && fields.payrollPeriod !== existing.payrollPeriod)
					throw new RecordRequestError("The pay period is set by the saved payroll plan.", 409)
			}
			const nextRange =
				module === "payroll" && updatedFields.payrollType ? payrollPeriodRange(updatedFields) : null
			if (
				nextRange &&
				records.some(record => {
					if (record.id === existing?.id || record.payrollType !== updatedFields.payrollType)
						return false
					const savedRange = payrollPeriodRange(record)
					return (
						savedRange && nextRange.start <= savedRange.end && savedRange.start <= nextRange.end
					)
				})
			)
				throw new RecordRequestError(
					"A payroll run already exists for this payroll type and an overlapping period. Open the existing run instead.",
					409
				)
			if (!existing && records.length >= 2000)
				throw new RecordRequestError("This collection has reached its record limit.", 409)
			const now = new Date()
			const saved = existing
				? { ...existing, ...updatedFields, updatedAt: now.toISOString() }
				: newAccountingRecord(module, fields, now)
			const next = existing
				? records.map(record => (record.id === existing.id ? saved : record))
				: [saved, ...records]
			await tx
				.update(gamPageCollections)
				.set({ payload: next, updatedBy: actor.id, updatedAt: now })
				.where(
					and(
						eq(gamPageCollections.moduleKey, storageKey),
						eq(gamPageCollections.collectionKey, companyId)
					)
				)
			await tx.insert(auditLogs).values({
				companyId,
				userId: actor.id,
				userName: actor.name,
				action: backupAuditAction(module, Boolean(existing), saved),
				module,
				entityName: "Accounting record",
				entityId: saved.id,
				activity: `${existing ? "Updated" : "Created"} ${saved.referenceNo}`,
				oldValues: existing ?? null,
				newValues: saved,
			})
			if (offline) {
				await writeOfflineReceipt(tx, offline, {
					mutationId: offline.mutationId,
					kind: module === "schedules" ? "schedule" : "backup-plan",
					recordId: saved.id,
					referenceNo: saved.referenceNo,
					syncedAt: saved.createdAt,
				})
			}
			return saved
		})
		return Response.json(
			{
				record,
				...(offline
					? {
							offlineSync: {
								mutationId: offline.mutationId,
								kind: module === "schedules" ? "schedule" : "backup-plan",
								recordId: record.id,
								referenceNo: record.referenceNo,
								syncedAt: record.createdAt,
							},
						}
					: {}),
			},
			{ status: fields.id ? 200 : 201 }
		)
	} catch (error) {
		// A racing retry loses the receipt's unique key. Its record and audit were
		// rolled back; the committed receipt is the original operation's result.
		if (offline && !(error instanceof RecordRequestError)) {
			try {
				const receipt = await findOfflineReceipt(createDBClient(), offline)
				if (receipt) return Response.json({ offlineSync: receipt })
			} catch (receiptError) {
				if (receiptError instanceof Error && "getStatus" in receiptError)
					return Response.json(
						{ message: receiptError.message },
						{
							status: (receiptError as { getStatus(): number }).getStatus(),
						}
					)
			}
		}
		return errorResponse(error)
	}
}

export async function DELETE(
	session: DataSession,
	moduleKey: string,
	request: Request
): Promise<Response> {
	try {
		const { db, actor, module, storageKey, companyId } = await context(session, moduleKey)
		let body: { id?: unknown; updatedAt?: unknown }
		try {
			const input: unknown = await request.json()
			if (!input || typeof input !== "object" || Array.isArray(input))
				throw new Error("Invalid deletion request.")
			body = input as { id?: unknown; updatedAt?: unknown }
		} catch {
			throw new RecordRequestError("Invalid deletion request.", 400)
		}
		if (typeof body.id !== "string" || typeof body.updatedAt !== "string")
			throw new RecordRequestError("A record ID and version are required.", 400)
		await db.transaction(async tx => {
			const [collection] = await tx
				.select()
				.from(gamPageCollections)
				.where(
					and(
						eq(gamPageCollections.moduleKey, storageKey),
						eq(gamPageCollections.collectionKey, companyId)
					)
				)
				.for("update")
			const records = collection ? payload(collection.payload) : []
			const existing = records.find(record => record.id === body.id)
			if (!existing)
				throw new RecordRequestError("This record no longer exists in your company workspace.", 404)
			if (module === "payroll" && existing.payrollType) assertPayrollPlanningWriter(actor)
			if (body.updatedAt !== existing.updatedAt)
				throw new RecordRequestError(
					"This record changed since you opened it. Reload before deleting.",
					409
				)
			await tx
				.update(gamPageCollections)
				.set({
					payload: records.filter(record => record.id !== existing.id),
					updatedBy: actor.id,
					updatedAt: new Date(),
				})
				.where(
					and(
						eq(gamPageCollections.moduleKey, storageKey),
						eq(gamPageCollections.collectionKey, companyId)
					)
				)
			await tx.insert(auditLogs).values({
				companyId,
				userId: actor.id,
				userName: actor.name,
				action: "delete",
				module,
				entityName: "Accounting record",
				entityId: existing.id,
				activity: `Deleted ${existing.referenceNo}`,
				oldValues: existing,
			})
		})
		return Response.json({ deleted: true })
	} catch (error) {
		return errorResponse(error)
	}
}
