import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
	Optional,
	ServiceUnavailableException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm"
import { z } from "zod"

import { fiveDigitBranchCode } from "@repo/contracts/bir-functional"
import {
	BRANCH_DOCUMENT_MAX_BYTES,
	BRANCH_REQUESTS_COLLECTION,
	BRANCH_REQUIRED_DOCUMENTS,
	BranchDocumentKindSchema,
	BranchRequestDetailsSchema,
	BranchRequestSchema,
	type BranchDecision,
	type BranchDocument,
	type BranchDocumentKind,
	type BranchRequest,
	type BranchRequestInput,
	type BranchRequestItem,
} from "@repo/contracts/branch-requests"
import { recordAuditEvent } from "@repo/db/audit-log"
import { createDBClient, type DBClient } from "@repo/db/client"
import { companies, gamPageCollections, users } from "@repo/db/schema"
import { DATABASE_UPDATE_MESSAGE, schemaCapability } from "@repo/db/schema-capability"

import { canWriteCompanyAccounting, requireCompanyActor } from "@/common/security/actor-policy"
import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import { S3Service } from "../../s3/s3.service"
import { detectUploadType, validateUpload } from "../../upload/upload-policy"
import { EmailService } from "../users/email.service"
import { emailLinkUrl } from "../users/email/link-url"
import { buildBranchRequestEmailTemplate } from "../users/email/templates/branch-request-email.template"
import { branchCodeTaken, branchFieldRefusal } from "./branch-request-refusal"

const snapshot = BranchRequestSchema.pick({ details: true, documents: true })
const storedRequest = BranchRequestSchema.omit({
	id: true,
	companyName: true,
	requestedBy: true,
	updatedAt: true,
}).extend({
	requestedById: z.string(),
	reviewedById: z.string().optional(),
	reviewedAt: z.iso.datetime().optional(),
	// As it was when corrections were requested. Never sent to the browser.
	beforeCorrections: snapshot.optional(),
})

type Query = Pick<DBClient, "select" | "insert" | "update" | "execute">
type StoredRequest = z.infer<typeof storedRequest>
type RequestRow = {
	id: string
	payload: StoredRequest
	updatedAt: Date
	companyName: string | null
	requesterName: string | null
	requesterEmail: string | null
}
type SavedBranch = {
	id: number
	code: string
	name: string
	address: string
	rdo: string
	tinBranchSuffix: string
	isHeadOffice: boolean
}
export type BranchRequestFiles = Partial<Record<BranchDocumentKind, Express.Multer.File>>

const extensions = {
	"application/pdf": "pdf",
	"image/jpeg": "jpg",
	"image/png": "png",
} as const
const REVIEW_PAGE_SIZE = 10
const OPEN_REQUEST_LIMIT = 30

const { collectionKey, moduleKey } = gamPageCollections
const payloadText = (key: string) =>
	sql<string>`${gamPageCollections.payload}->>${sql.raw(`'${key}'`)}`
const inCollection = eq(moduleKey, BRANCH_REQUESTS_COLLECTION)
const isOpen = sql`${payloadText("status")} IN ('submitted', 'changes_requested')`

const selection = {
	id: collectionKey,
	payload: gamPageCollections.payload,
	updatedAt: gamPageCollections.updatedAt,
	companyName: companies.legalName,
	requesterName: users.name,
	requesterEmail: users.email,
}

function rowsOf<T>(result: unknown): T[] {
	return (Array.isArray(result) ? result : ((result as { rows?: T[] }).rows ?? [])) as T[]
}

function parsedRow(row: Omit<RequestRow, "payload"> & { payload: unknown }): RequestRow {
	const payload = storedRequest.safeParse(row.payload)
	if (!payload.success)
		throw new ServiceUnavailableException("This branch request cannot be loaded right now.")
	return { ...row, payload: payload.data }
}

function present(row: RequestRow): BranchRequest {
	// Parsing drops the fields that only the server uses.
	return BranchRequestSchema.parse({
		...row.payload,
		id: row.id,
		companyName: row.companyName ?? "",
		requestedBy: { name: row.requesterName ?? "", email: row.requesterEmail ?? "" },
		updatedAt: row.updatedAt.toISOString(),
	})
}

function documentKey(requestId: string, document: BranchDocument) {
	return `branch-requests/v1/${requestId}/${document.id}.${extensions[document.mimeType]}`
}

/** What differs from the request as the reviewer last saw it. */
export function changedItems(
	before: z.infer<typeof snapshot>,
	after: z.infer<typeof snapshot>
): BranchRequestItem[] {
	const fileId = (value: typeof before, kind: BranchDocumentKind) =>
		value.documents.find(document => document.kind === kind)?.id
	return [
		...BranchRequestDetailsSchema.keyof().options.filter(
			key => before.details[key] !== after.details[key]
		),
		...BranchDocumentKindSchema.options.filter(
			kind => fileId(before, kind) !== fileId(after, kind)
		),
	]
}

@Injectable()
export class BranchRequestsService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(BranchRequestsService.name)

	constructor(
		private readonly storage: S3Service,
		@Optional() private readonly email?: EmailService
	) {}

	async requireRequester(actorId: string, write = false) {
		const actor = await requireCompanyActor(actorId)
		if (actor.isAdmin !== true || (write && !canWriteCompanyAccounting(actor)))
			throw new ForbiddenException(
				"Company administrator access is required to manage branch requests."
			)
		return actor
	}

	private rows(db: Query) {
		return db
			.select(selection)
			.from(gamPageCollections)
			.leftJoin(companies, sql`${companies.id} = ${payloadText("companyId")}`)
			.leftJoin(users, sql`${users.id} = ${payloadText("requestedById")}`)
	}

	private async find(db: Query, id: string, where?: SQL) {
		const [row] = await this.rows(db)
			.where(and(inCollection, eq(collectionKey, id), where))
			.limit(1)
		if (!row) throw new NotFoundException("Branch request not found.")
		return parsedRow(row)
	}

	/** One request at a time per company, so two requests can never claim one branch. */
	private async lockCompany(db: Query, companyId: string) {
		await db.execute(
			sql`SELECT pg_advisory_xact_lock(hashtextextended(${`branch-requests:${companyId}`}, 0))`
		)
	}

	private async commit(
		db: Query,
		row: RequestRow,
		changes: Partial<StoredRequest>,
		actorId: string
	) {
		const payload = { ...row.payload, ...changes, version: row.payload.version + 1 }
		const updatedAt = new Date()
		await db
			.update(gamPageCollections)
			.set({ payload, updatedAt, updatedBy: actorId })
			.where(and(inCollection, eq(collectionKey, row.id)))
		return present({ ...row, payload, updatedAt })
	}

	async list(actorId: string) {
		const { companyId } = await this.requireRequester(actorId)
		const rows = await this.rows(this.db)
			.where(and(inCollection, sql`${payloadText("companyId")} = ${companyId}`, isOpen))
			.orderBy(desc(gamPageCollections.createdAt), asc(collectionKey))
			.limit(OPEN_REQUEST_LIMIT)
		return rows.map(row => present(parsedRow(row)))
	}

	private async branch(db: Query, companyId: string, branchId: number, lock = false) {
		const [branch] = rowsOf<SavedBranch>(
			await db.execute(sql`
				SELECT id, COALESCE(series_code, right(code, 3)) AS code, name, address, rdo_code AS rdo,
					COALESCE(tin_branch_suffix, code) AS "tinBranchSuffix", is_head_office AS "isHeadOffice"
				FROM branches WHERE id = ${branchId} AND company_id = ${companyId}
				${lock ? sql`FOR UPDATE` : sql``}
			`)
		)
		if (!branch) throw new NotFoundException("Branch not found in this company.")
		if (branch.isHeadOffice || branch.code === "000")
			throw new BadRequestException("The head office does not need a branch request.")
		return branch
	}

	private async assertCodeFree(db: Query, companyId: string, code: string, exceptId?: string) {
		const [taken] = rowsOf<{ id: number }>(
			await db.execute(sql`
				SELECT id FROM branches WHERE company_id = ${companyId}
					AND (series_code = ${code} OR code = ${fiveDigitBranchCode(code)}) LIMIT 1
			`)
		)
		if (taken) throw branchCodeTaken("That branch code is already used in this company.")
		await this.assertNoOpenRequest(
			db,
			companyId,
			sql`${payloadText("type")} = 'new' AND ${gamPageCollections.payload}->'details'->>'code' = ${code}`,
			branchCodeTaken("A request for that branch code is already open."),
			exceptId
		)
	}

	private async assertNoOpenRequest(
		db: Query,
		companyId: string,
		where: SQL,
		refusal: ConflictException,
		exceptId?: string
	) {
		const [open] = await db
			.select({ id: collectionKey })
			.from(gamPageCollections)
			.where(
				and(
					inCollection,
					sql`${payloadText("companyId")} = ${companyId}`,
					isOpen,
					where,
					exceptId ? sql`${collectionKey} <> ${exceptId}` : undefined
				)
			)
			.limit(1)
		if (open) throw refusal
	}

	/** Sends a new request, or an edited or corrected one, with its documents in one step. */
	async submit(actorId: string, input: BranchRequestInput, files: BranchRequestFiles) {
		const { companyId } = await this.requireRequester(actorId, true)
		if (!(await schemaCapability(this.db)).branchSeries)
			throw new BadRequestException(DATABASE_UPDATE_MESSAGE)
		const id = input.id ?? randomUUID()
		const uploads = BranchDocumentKindSchema.options.flatMap(kind => {
			const file = files[kind]
			if (!file) return []
			const type = validateUpload(file, "supplier-documents", BRANCH_DOCUMENT_MAX_BYTES)
			if (!Object.hasOwn(extensions, type.mime))
				throw new BadRequestException("Upload a PDF, JPG or PNG document.")
			const document: BranchDocument = {
				id: randomUUID(),
				kind,
				name:
					file.originalname
						.replace(/[\\/\u0000-\u001f\u007f]/g, " ")
						.trim()
						.slice(0, 160) || "Document",
				size: file.size,
				mimeType: type.mime as BranchDocument["mimeType"],
			}
			return [{ document, buffer: file.buffer }]
		})
		const added = uploads.map(upload => upload.document)
		const kept = (saved: BranchDocument[]) =>
			saved.filter(
				document =>
					input.keep.includes(document.kind) &&
					!added.some(replacement => replacement.kind === document.kind)
			)
		// Refuse what can never be saved before storing any file.
		if (!input.id) this.assertDocuments(added)
		else this.assertResendable(await this.find(this.db, id), companyId, input.version)

		const stored: BranchDocument[] = []
		let discarded: BranchDocument[] = []
		try {
			for (const { document, buffer } of uploads) {
				stored.push(document)
				await this.storage.uploadBuffer(
					buffer,
					documentKey(id, document),
					document.mimeType,
					undefined,
					AbortSignal.timeout(20_000)
				)
			}
			return await this.db.transaction(async tx => {
				await this.lockCompany(tx, companyId)
				const submittedAt = new Date().toISOString()
				if (input.id) {
					const row = await this.find(tx, id)
					this.assertResendable(row, companyId, input.version)
					const { payload } = row
					if (payload.type === "change" && payload.details.code !== input.details.code)
						throw new BadRequestException(
							branchFieldRefusal("code", "An approved branch keeps its branch code.")
						)
					if (payload.type === "new")
						await this.assertCodeFree(tx, companyId, input.details.code, id)
					const documents = [...kept(payload.documents), ...added]
					this.assertDocuments(documents)
					discarded = payload.documents.filter(
						document => !documents.some(current => current.id === document.id)
					)
					const after = { details: input.details, documents }
					// An edit before the review keeps its place in the queue, and adds to
					// what the reviewer is told changed since their last corrections.
					const corrected = payload.status === "changes_requested"
					const changed = changedItems(payload.beforeCorrections ?? payload, after)
					const request = await this.commit(
						tx,
						row,
						{
							...after,
							status: "submitted",
							submittedAt: corrected ? submittedAt : payload.submittedAt,
							updated: corrected
								? changed
								: payload.updated && [...new Set([...payload.updated, ...changed])],
							beforeCorrections: undefined,
						},
						actorId
					)
					await this.audit(
						tx,
						request,
						actorId,
						corrected ? "Sent a corrected branch request" : "Edited a branch request"
					)
					return request
				}
				const current = input.branchId
					? await this.branch(tx, companyId, input.branchId)
					: undefined
				if (current) {
					if (current.code !== input.details.code)
						throw new BadRequestException(
							branchFieldRefusal("code", "An approved branch keeps its branch code.")
						)
					await this.assertNoOpenRequest(
						tx,
						companyId,
						sql`${payloadText("branchId")} = ${String(current.id)}`,
						new ConflictException("A change request for this branch is already open.")
					)
				} else await this.assertCodeFree(tx, companyId, input.details.code)
				const [open] = await tx
					.select({ total: count() })
					.from(gamPageCollections)
					.where(and(inCollection, sql`${payloadText("companyId")} = ${companyId}`, isOpen))
				if ((open?.total ?? 0) >= OPEN_REQUEST_LIMIT)
					throw new ConflictException(
						"Too many branch requests are open. Wait for a decision first."
					)
				const payload: StoredRequest = {
					type: current ? "change" : "new",
					status: "submitted",
					version: 0,
					companyId,
					branchId: current?.id ?? null,
					requestedById: actorId,
					details: input.details,
					current: current
						? {
								code: current.code,
								tinBranchSuffix: current.tinBranchSuffix,
								name: current.name,
								address: current.address,
								rdo: current.rdo,
							}
						: null,
					documents: added,
					corrections: [],
					reviewNote: null,
					submittedAt,
				}
				await tx.insert(gamPageCollections).values({
					moduleKey: BRANCH_REQUESTS_COLLECTION,
					collectionKey: id,
					payload,
					updatedBy: actorId,
				})
				const request = present(await this.find(tx, id))
				await this.audit(
					tx,
					request,
					actorId,
					current ? "Requested a branch registration change" : "Requested a new branch"
				)
				return request
			})
		} catch (error) {
			discarded = stored
			throw error
		} finally {
			await this.deleteUnreferenced(id, discarded)
		}
	}

	private assertResendable(row: RequestRow, companyId: string, version: number | undefined) {
		if (row.payload.companyId !== companyId)
			throw new NotFoundException("Branch request not found.")
		// The version also stops a reviewer from approving what they have not seen.
		if (
			row.payload.version !== version ||
			!["submitted", "changes_requested"].includes(row.payload.status)
		)
			throw new ConflictException("This request changed. Refresh before sending it again.")
	}

	private assertDocuments(documents: BranchDocument[]) {
		if (BRANCH_REQUIRED_DOCUMENTS.some(kind => !documents.some(item => item.kind === kind)))
			throw new BadRequestException(
				branchFieldRefusal(
					"bir-registration",
					"Upload the branch's BIR Certificate of Registration (BIR Form 2303)."
				)
			)
	}

	/** An unconfirmed save must never lose a document that was saved after all. */
	private async deleteUnreferenced(requestId: string, documents: BranchDocument[]) {
		if (!documents.length) return
		try {
			const [row] = await this.rows(this.db)
				.where(and(inCollection, eq(collectionKey, requestId)))
				.limit(1)
			const used = row ? parsedRow(row).payload.documents : []
			for (const document of documents)
				if (!used.some(item => item.id === document.id))
					await this.storage.deleteFile(documentKey(requestId, document))
		} catch {
			this.logger.warn("A private branch document could not be cleaned up.")
		}
	}

	private audit(
		db: Query,
		request: BranchRequest,
		userId: string,
		activity: string,
		extra: { userName?: string | null; branchId?: number } = {}
	) {
		return recordAuditEvent(db, {
			companyId: request.companyId,
			branchId: extra.branchId ?? request.branchId,
			userId,
			userName: extra.userName ?? null,
			action: "update",
			module: BRANCH_REQUESTS_COLLECTION,
			entityName: "branch_request",
			entityId: request.id,
			activity: `${activity}: ${request.details.code}`,
			oldValues: request.current,
			newValues: {
				status: request.status,
				details: request.details,
				documents: request.documents.map(document => document.kind),
			},
		})
	}

	async cancel(actorId: string, id: string, version: number) {
		const { companyId } = await this.requireRequester(actorId, true)
		return this.db.transaction(async tx => {
			await this.lockCompany(tx, companyId)
			const row = await this.find(tx, id)
			if (row.payload.companyId !== companyId)
				throw new NotFoundException("Branch request not found.")
			if (
				row.payload.version !== version ||
				!["submitted", "changes_requested"].includes(row.payload.status)
			)
				throw new ConflictException("This request changed. Refresh before cancelling it.")
			const request = await this.commit(tx, row, { status: "cancelled" }, actorId)
			await this.audit(tx, request, actorId, "Cancelled a branch request")
			return request
		})
	}

	async listReview(actorId: string, { page, search }: { page: number; search?: string }) {
		await assertOnboardingAdministrator(actorId)
		const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : undefined
		const decided = sql`${payloadText("status")} <> 'cancelled'`
		const where = and(
			inCollection,
			decided,
			pattern
				? or(
						ilike(companies.legalName, pattern),
						sql`${gamPageCollections.payload}->'details'->>'name' ILIKE ${pattern}`,
						sql`${gamPageCollections.payload}->'details'->>'code' ILIKE ${pattern}`
					)
				: undefined
		)
		const rows = await this.rows(this.db)
			.where(where)
			.orderBy(
				sql`(${payloadText("status")} = 'submitted') DESC`,
				sql`${payloadText("submittedAt")} DESC`,
				asc(collectionKey)
			)
			.limit(REVIEW_PAGE_SIZE)
			.offset((page - 1) * REVIEW_PAGE_SIZE)
		const [total] = await this.db
			.select({ total: count() })
			.from(gamPageCollections)
			.leftJoin(companies, sql`${companies.id} = ${payloadText("companyId")}`)
			.where(where)
		const [pending] = await this.db
			.select({ total: count() })
			.from(gamPageCollections)
			.where(and(inCollection, sql`${payloadText("status")} = 'submitted'`))
		return {
			items: rows.map(row => present(parsedRow(row))),
			total: total?.total ?? 0,
			pending: pending?.total ?? 0,
		}
	}

	async decide(actorId: string, input: BranchDecision) {
		const reviewer = await assertOnboardingAdministrator(actorId)
		let decided: BranchRequest
		try {
			decided = await this.db.transaction(async tx => {
				const { companyId } = (await this.find(tx, input.id)).payload
				await this.lockCompany(tx, companyId)
				// Read again: another reviewer may have decided while this waited.
				const row = await this.find(tx, input.id)
				if (row.payload.requestedById === reviewer.id)
					throw new ForbiddenException("A different reviewer must decide your request.")
				if (row.payload.version !== input.version || row.payload.status !== "submitted")
					throw new ConflictException("This request changed. Refresh before deciding.")
				const review = { reviewedById: reviewer.id, reviewedAt: new Date().toISOString() }
				if (input.decision === "approve") {
					const branchId = await this.applyToBranch(tx, row.payload)
					const request = await this.commit(
						tx,
						row,
						{ ...review, status: "approved", branchId, corrections: [], reviewNote: null },
						reviewer.id
					)
					await this.audit(tx, request, reviewer.id, "Approved a branch request", {
						userName: reviewer.name,
						branchId,
					})
					return request
				}
				if (!input.note && !input.corrections?.length)
					throw new BadRequestException("Say what the client needs to correct.")
				const { details, documents } = row.payload
				const request = await this.commit(
					tx,
					row,
					{
						...review,
						status: "changes_requested",
						corrections: input.corrections ?? [],
						reviewNote: input.note ?? null,
						updated: undefined,
						beforeCorrections: { details, documents },
					},
					reviewer.id
				)
				await this.audit(tx, request, reviewer.id, "Requested branch corrections", {
					userName: reviewer.name,
				})
				return request
			})
		} catch (error) {
			const database = error as { code?: string; cause?: { code?: string } }
			if (database.code === "23505" || database.cause?.code === "23505")
				throw new ConflictException("That branch code is already used in this company.")
			throw error
		}
		void this.notify(decided)
		return decided
	}

	/** The only place a branch outside the head office is created or re-registered. */
	private async applyToBranch(tx: Query, payload: StoredRequest) {
		const { companyId, details, branchId } = payload
		const now = new Date()
		if (payload.type === "change") {
			const saved = await this.branch(tx, companyId, branchId!, true)
			if (saved.code !== details.code)
				throw new ConflictException("This branch's code changed. Ask for a new request.")
			await tx.execute(sql`
				UPDATE branches SET name = ${details.name}, address = ${details.address},
					rdo_code = ${details.rdo}, tin_branch_suffix = ${details.tinBranchSuffix},
					updated_at = ${now}
				WHERE id = ${saved.id} AND company_id = ${companyId}
			`)
			return saved.id
		}
		const [created] = rowsOf<{ id: number }>(
			await tx.execute(sql`
				INSERT INTO branches (
					company_id, code, name, address, rdo_code, permit_to_use_no,
					is_head_office, is_active, status, series_code, tin_branch_suffix, created_at, updated_at
				) VALUES (
					${companyId}, ${fiveDigitBranchCode(details.code)}, ${details.name}, ${details.address},
					${details.rdo}, '', false, true, 'active'::branch_status, ${details.code},
					${details.tinBranchSuffix}, ${now}, ${now}
				) RETURNING id
			`)
		)
		if (!created) throw new ServiceUnavailableException("The branch was not saved.")
		return created.id
	}

	/** Runs after the decision is committed, so a mail failure never undoes or delays it. */
	private async notify(request: BranchRequest) {
		try {
			const approved = request.status === "approved"
			const sent = await this.email?.sendBranchRequestEmail(
				request.requestedBy.email,
				approved ? "Your branch request is approved" : "Your branch request needs corrections",
				buildBranchRequestEmailTemplate({ request, frontendUrl: emailLinkUrl() })
			)
			if (!sent?.success) this.logger.warn("A branch decision email was not delivered.")
		} catch {
			this.logger.warn("A branch decision email could not be sent.")
		}
	}

	async download(actorId: string, id: string, documentId: string, reviewer: boolean) {
		const companyId = reviewer ? null : (await this.requireRequester(actorId)).companyId
		if (reviewer) await assertOnboardingAdministrator(actorId)
		const { payload } = await this.find(this.db, id)
		if (companyId !== null && payload.companyId !== companyId)
			throw new NotFoundException("Document not found.")
		const document = payload.documents.find(item => item.id === documentId)
		if (!document || payload.status === "cancelled")
			throw new NotFoundException("Document not found.")
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(
				documentKey(id, document),
				BRANCH_DOCUMENT_MAX_BYTES,
				AbortSignal.timeout(20_000)
			)
		} catch {
			throw new ServiceUnavailableException("The document is temporarily unavailable.")
		}
		if (bytes.length !== document.size || detectUploadType(bytes)?.mime !== document.mimeType)
			throw new ServiceUnavailableException("The document is temporarily unavailable.")
		return { bytes, filename: `${document.kind}.${extensions[document.mimeType]}` }
	}
}
