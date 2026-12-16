import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
	Optional,
	ServiceUnavailableException,
	UnauthorizedException,
} from "@nestjs/common"
import { randomUUID } from "node:crypto"
import { and, asc, count, eq, gt, ilike, or, sql } from "drizzle-orm"
import { z } from "zod"

import { CORE_APP_ROUTE_PATHS } from "@repo/contracts"
import {
	APPLICANT_DOCUMENT_MAX_BYTES,
	APPLICANT_DOCUMENT_MAX_COUNT,
	APPLICANT_DOCUMENT_MAX_PER_KIND,
	APPLICANT_ONBOARDING_COLLECTION,
	APPLICANT_ONBOARDING_PATH,
	ApplicantApplicationSchema,
	ApplicantUserIdSchema,
	initialApplicantApplication,
	type ApplicantApplication,
	type ApplicantDecision,
	type ApplicantDetails,
	type ApplicantDocument,
	type ApplicantDocumentKind,
	type ApplicantReviewSummary,
} from "@repo/contracts/applicant-onboarding"
import { recordAuditEvent } from "@repo/db/audit-log"
import { createDBClient, type DBClient } from "@repo/db/client"
import {
	companies,
	companyOnboardingProgress,
	companyWorkspaceMemberships,
	gamPageCollections,
	userPageAccess,
	users,
} from "@repo/db/schema"

import { ensureHeadOffice } from "@/common/company/head-office"
import { assertOnboardingAdministrator } from "@/common/security/onboarding-administration"

import { S3Service } from "../../s3/s3.service"
import { detectUploadType, validateUpload } from "../../upload/upload-policy"
import { EmailService } from "../users/email.service"
import { emailLinkUrl } from "../users/email/link-url"
import { buildApplicationApprovedEmailTemplate } from "../users/email/templates/application-approved-email.template"
import { buildApplicationCorrectionsEmailTemplate } from "../users/email/templates/application-corrections-email.template"
import { companyDetailsFromApplication } from "./applicant-company-details"
import {
	assertApplicantVersion,
	assertCanSubmitApplication,
	assertEditableApplication,
	normalizedApplicantTin,
} from "./applicant-onboarding-policy"
import { buildApplicantRevision } from "./applicant-revision"

const storedApplication = ApplicantApplicationSchema.omit({
	userId: true,
	email: true,
	name: true,
	updatedAt: true,
	companyId: true,
}).extend({
	consentedAt: z.iso.datetime().optional(),
	reviewedAt: z.iso.datetime().optional(),
	reviewedById: z.string().optional(),
	// The application as it was when corrections were requested. Never sent to the browser.
	beforeCorrections: ApplicantApplicationSchema.pick({ details: true, documents: true }).optional(),
})

const selection = {
	userId: users.id,
	email: users.email,
	name: users.name,
	companyId: users.companyId,
	isSuspended: users.isSuspended,
	lockedAt: users.lockedAt,
	mustChangePassword: users.mustChangePassword,
	payload: gamPageCollections.payload,
	updatedAt: gamPageCollections.updatedAt,
}

type Query = Pick<DBClient, "select" | "insert" | "update" | "execute">
type StoredApplication = z.infer<typeof storedApplication>
type ApplicationRow = {
	userId: string
	email: string
	name: string
	companyId: string | null
	isSuspended: boolean
	lockedAt: Date | null
	mustChangePassword: boolean
	updatedAt: Date
	payload: StoredApplication
}

const allowedTypes = {
	"application/pdf": "pdf",
	"image/jpeg": "jpg",
	"image/png": "png",
} as const

const reviewLimit = 25
const reviewPageSize = 10

function applicationKey(userId: string) {
	return and(
		eq(gamPageCollections.moduleKey, APPLICANT_ONBOARDING_COLLECTION),
		eq(gamPageCollections.collectionKey, userId)
	)
}

function presentApplication(row: ApplicationRow): ApplicantApplication {
	const { status, version, details, documents, reviewNote, corrections, revision, submittedAt } =
		row.payload
	return {
		userId: row.userId,
		email: row.email,
		name: row.name,
		companyId: row.companyId,
		updatedAt: row.updatedAt.toISOString(),
		status,
		version,
		details,
		documents,
		reviewNote,
		...(corrections?.length ? { corrections } : {}),
		...(revision ? { revision } : {}),
		submittedAt,
	}
}

function assertApplicantAvailable(row: ApplicationRow) {
	if (row.isSuspended || row.lockedAt || row.mustChangePassword)
		throw new UnauthorizedException("This account is unavailable.")
}

function assertSubmitted(row: ApplicationRow) {
	if (row.payload.status === "draft") throw new NotFoundException("Application not found.")
}

function reviewApplication(application: ApplicantApplication): ApplicantApplication {
	return application.status === "changes_requested"
		? { ...application, documents: [] }
		: application
}

function assertDocumentRoom(row: ApplicationRow, kind: ApplicantDocumentKind) {
	const { documents } = row.payload
	if (documents.length >= APPLICANT_DOCUMENT_MAX_COUNT)
		throw new BadRequestException("An application can include at most 20 documents.")
	if (
		documents.filter(document => document.kind === kind).length >= APPLICANT_DOCUMENT_MAX_PER_KIND
	)
		throw new BadRequestException("Each document category can include at most three files.")
}

/**
 * How long storage may take for one applicant document. Unset keeps today's 20 seconds;
 * APPLICANT_DOCUMENT_STORAGE_TIMEOUT_MS (5000 to 300000) lets a slow link, such as a
 * development machine far from the bucket, finish larger photos.
 */
function documentStorageTimeoutMs() {
	const configured = Number(process.env.APPLICANT_DOCUMENT_STORAGE_TIMEOUT_MS)
	return Number.isInteger(configured) && configured >= 5_000 && configured <= 300_000
		? configured
		: 20_000
}

function documentKey(userId: string, document: ApplicantDocument) {
	return `applicant-onboarding/v1/${userId}/${document.id}.${allowedTypes[document.mimeType]}`
}

function parsedRow(row: Omit<ApplicationRow, "payload"> & { payload: unknown }): ApplicationRow {
	const payload = storedApplication.safeParse(row.payload)
	if (!payload.success)
		throw new ServiceUnavailableException("This application cannot be loaded right now.")
	return { ...row, payload: payload.data }
}

@Injectable()
export class ApplicantOnboardingService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(ApplicantOnboardingService.name)

	constructor(
		private readonly storage: S3Service,
		@Optional() private readonly email?: EmailService
	) {}

	private async find(db: Query, userId: string, lock = false): Promise<ApplicationRow | null> {
		const query = db
			.select(selection)
			.from(gamPageCollections)
			.innerJoin(users, eq(users.id, gamPageCollections.collectionKey))
			.where(applicationKey(userId))
			.limit(1)
		const [row] = await (lock ? query.for("update") : query)
		return row ? parsedRow(row) : null
	}

	private async requireApplication(db: Query, userId: string, lock = false) {
		const row = await this.find(db, userId, lock)
		if (!row) throw new NotFoundException("Application not found.")
		return row
	}

	private async commit(db: Query, row: ApplicationRow, changes: Partial<StoredApplication>) {
		const payload = { ...row.payload, ...changes, version: row.payload.version + 1 }
		const updatedAt = new Date()
		await db
			.update(gamPageCollections)
			.set({ payload, updatedAt })
			.where(applicationKey(row.userId))
		return presentApplication({ ...row, payload, updatedAt })
	}

	private async edit(
		userId: string,
		version: number,
		update: (row: ApplicationRow) => Partial<StoredApplication>
	) {
		return this.db.transaction(async tx => {
			const row = await this.requireApplication(tx, userId, true)
			assertApplicantAvailable(row)
			assertApplicantVersion(row.payload.version, version)
			assertEditableApplication(row.payload.status)
			return this.commit(tx, row, update(row))
		})
	}

	private async initializeDraft(userId: string) {
		return this.db.transaction(async tx => {
			const [applicant] = await tx
				.select({
					restrictedRedirectPath: users.restrictedRedirectPath,
					role: users.role,
					isAdmin: users.isAdmin,
					companyId: users.companyId,
					isSuspended: users.isSuspended,
					lockedAt: users.lockedAt,
					mustChangePassword: users.mustChangePassword,
				})
				.from(users)
				.where(eq(users.id, userId))
				.limit(1)
				.for("update")
			if (
				!applicant ||
				applicant.restrictedRedirectPath !== APPLICANT_ONBOARDING_PATH ||
				applicant.role !== "accountant" ||
				applicant.isAdmin ||
				applicant.companyId !== null ||
				applicant.isSuspended ||
				applicant.lockedAt ||
				applicant.mustChangePassword
			)
				return null

			await tx
				.insert(gamPageCollections)
				.values({
					moduleKey: APPLICANT_ONBOARDING_COLLECTION,
					collectionKey: userId,
					payload: initialApplicantApplication,
					updatedBy: userId,
				})
				.onConflictDoNothing({
					target: [gamPageCollections.moduleKey, gamPageCollections.collectionKey],
				})
			return this.find(tx, userId)
		})
	}

	async current(userId: string): Promise<ApplicantApplication | null> {
		// Google accounts are created by Better Auth, outside password registration.
		const row = (await this.find(this.db, userId)) ?? (await this.initializeDraft(userId))
		if (!row) return null
		assertApplicantAvailable(row)
		return presentApplication(row)
	}

	save(userId: string, version: number, details: ApplicantDetails) {
		return this.edit(userId, version, () => ({ details }))
	}

	submit(userId: string, version: number, consent: boolean) {
		return this.edit(userId, version, ({ payload }) => {
			const details = assertCanSubmitApplication(
				payload.details,
				payload.documents.map(item => item.kind),
				consent
			)
			const now = new Date().toISOString()
			return {
				status: "submitted",
				reviewNote: null,
				corrections: undefined,
				beforeCorrections: undefined,
				...(payload.status === "changes_requested"
					? {
							revision: buildApplicantRevision(payload, payload.beforeCorrections, {
								details,
								documents: payload.documents,
							}),
						}
					: {}),
				details,
				submittedAt: now,
				consentedAt: now,
			}
		})
	}

	async assertApplicantCanUpload(userId: string) {
		const row = await this.requireApplication(this.db, userId)
		assertApplicantAvailable(row)
		assertEditableApplication(row.payload.status)
		return row
	}

	async upload(
		userId: string,
		version: number,
		kind: ApplicantDocumentKind,
		file: Express.Multer.File
	) {
		const initial = await this.assertApplicantCanUpload(userId)
		assertApplicantVersion(initial.payload.version, version)
		assertDocumentRoom(initial, kind)
		if (!file || !Object.hasOwn(allowedTypes, file.mimetype))
			throw new BadRequestException("Upload a PDF, JPEG or PNG document.")
		const type = validateUpload(file, "supplier-documents", APPLICANT_DOCUMENT_MAX_BYTES)
		const document: ApplicantDocument = {
			id: randomUUID(),
			kind,
			name:
				file.originalname
					.replace(/[\\/\u0000-\u001f\u007f]/g, " ")
					.trim()
					.slice(0, 160) || "Document",
			size: file.size,
			mimeType: type.mime as ApplicantDocument["mimeType"],
		}
		const key = documentKey(userId, document)
		await this.storage.uploadBuffer(
			file.buffer,
			key,
			document.mimeType,
			undefined,
			AbortSignal.timeout(documentStorageTimeoutMs())
		)
		try {
			return await this.edit(userId, version, row => {
				assertDocumentRoom(row, kind)
				return { documents: [...row.payload.documents, document] }
			})
		} catch (error) {
			// If a commit lost its response, recheck the database before removing the object.
			// An unconfirmed cleanup must never delete a referenced document.
			await this.cleanupUpload(userId, document)
			throw error
		}
	}

	private async cleanupUpload(userId: string, document: ApplicantDocument) {
		try {
			const referenced = await this.db.transaction(async tx => {
				const row = await this.find(tx, userId, true)
				return row?.payload.documents.some(item => item.id === document.id)
			})
			if (!referenced) await this.storage.deleteFile(documentKey(userId, document))
		} catch {
			this.logger.warn("A private applicant attachment could not be cleaned up.")
		}
	}

	async removeDocument(userId: string, version: number, documentId: string) {
		let removed: ApplicantDocument | undefined
		const application = await this.edit(userId, version, row => {
			removed = row.payload.documents.find(item => item.id === documentId)
			if (!removed) throw new NotFoundException("Document not found.")
			return { documents: row.payload.documents.filter(item => item.id !== documentId) }
		})
		if (removed) await this.cleanupUpload(userId, removed)
		return application
	}

	async download(actorId: string, userId: string, documentId: string) {
		const isOwner = actorId === userId
		if (!isOwner) await assertOnboardingAdministrator(actorId)
		const row = await this.requireApplication(this.db, userId)
		if (isOwner) assertApplicantAvailable(row)
		else {
			assertSubmitted(row)
			if (row.payload.status === "changes_requested")
				throw new NotFoundException("Document not found.")
		}
		const document = row.payload.documents.find(item => item.id === documentId)
		if (!document) throw new NotFoundException("Document not found.")
		let bytes: Buffer
		try {
			bytes = await this.storage.getFile(
				documentKey(userId, document),
				APPLICANT_DOCUMENT_MAX_BYTES,
				AbortSignal.timeout(documentStorageTimeoutMs())
			)
		} catch (error) {
			const failure = error as { code?: string; name?: string }
			if (failure?.code === "ENOENT" || ["NotFound", "NoSuchKey"].includes(failure?.name ?? ""))
				throw new NotFoundException("Document not found.")
			throw new ServiceUnavailableException("The document is temporarily unavailable.")
		}
		if (bytes.length !== document.size || detectUploadType(bytes)?.mime !== document.mimeType)
			throw new ServiceUnavailableException("The document is temporarily unavailable.")
		return { bytes, filename: `${document.kind}.${allowedTypes[document.mimeType]}` }
	}

	async listReview(
		actorId: string,
		{ cursor, page, search }: { cursor?: string; page?: number; search?: string } = {}
	) {
		await assertOnboardingAdministrator(actorId)
		if (cursor && !ApplicantUserIdSchema.safeParse(cursor).success)
			throw new BadRequestException("Invalid review cursor.")
		const { collectionKey, payload } = gamPageCollections
		const limit = page ? reviewPageSize : reviewLimit
		const pattern = search ? `%${search.replace(/[\\%_]/g, "\\$&")}%` : undefined
		const where = and(
			eq(gamPageCollections.moduleKey, APPLICANT_ONBOARDING_COLLECTION),
			sql`${payload}->>'status' in ('submitted', 'changes_requested', 'approved')`,
			cursor ? gt(collectionKey, cursor) : undefined,
			pattern
				? or(
						ilike(users.name, pattern),
						ilike(users.email, pattern),
						sql`${payload}->'details'->>'legalName' ilike ${pattern}`,
						sql`${payload}->'details'->>'tin' ilike ${pattern}`
					)
				: undefined
		)
		const order = page
			? [
					sql`(${payload}->>'status' = 'submitted') desc`,
					sql`${payload}->>'submittedAt' desc`,
					asc(collectionKey),
				]
			: [asc(collectionKey)]
		const rows = await this.db
			.select(selection)
			.from(gamPageCollections)
			.innerJoin(users, eq(users.id, collectionKey))
			.where(where)
			.orderBy(...order)
			.limit(limit + 1)
			.offset(page ? (page - 1) * limit : 0)
		const items: ApplicantReviewSummary[] = rows.slice(0, limit).map(record => {
			const row = parsedRow(record)
			return {
				userId: row.userId,
				email: row.email,
				name: row.name,
				status: row.payload.status,
				legalName: row.payload.details.legalName ?? "",
				submittedAt: row.payload.submittedAt,
				resubmitted: Boolean(row.payload.revision),
				updatedAt: row.updatedAt.toISOString(),
			}
		})
		const nextCursor = !page && rows.length > limit ? (items.at(-1)?.userId ?? null) : null
		if (!page) return { items, nextCursor }
		const [counted] = await this.db
			.select({ total: count() })
			.from(gamPageCollections)
			.innerJoin(users, eq(users.id, collectionKey))
			.where(where)
		return { items, nextCursor, total: counted?.total ?? 0 }
	}

	async getReview(actorId: string, userId: string) {
		await assertOnboardingAdministrator(actorId)
		const row = await this.requireApplication(this.db, userId)
		assertSubmitted(row)
		return reviewApplication(presentApplication(row))
	}

	async decide(actorId: string, input: ApplicantDecision) {
		const reviewer = await assertOnboardingAdministrator(actorId)
		if (actorId === input.userId)
			throw new ForbiddenException("A different reviewer must decide your application.")
		try {
			const decided = await this.db.transaction(async tx => {
				const row = await this.requireApplication(tx, input.userId, true)
				assertSubmitted(row)
				assertApplicantVersion(row.payload.version, input.version)
				if (row.payload.status !== "submitted")
					throw new ConflictException("Only submitted applications can be reviewed.")
				if (input.decision === "request_changes" && !input.note && !input.corrections?.length)
					throw new BadRequestException("Enter the corrections the applicant needs to make.")
				const approved = input.decision === "approve"
				const corrections = approved ? undefined : input.corrections
				const companyId = approved ? await this.provisionCompany(tx, row, actorId) : null
				const reviewedAt = new Date()
				const result = await this.commit(
					tx,
					{ ...row, companyId },
					{
						status: approved ? "approved" : "changes_requested",
						reviewNote: input.note ?? null,
						corrections,
						...(approved
							? {}
							: {
									revision: undefined,
									beforeCorrections: {
										details: row.payload.details,
										documents: row.payload.documents,
									},
								}),
						reviewedById: reviewer.id,
						reviewedAt: reviewedAt.toISOString(),
					}
				)
				await recordAuditEvent(tx, {
					companyId,
					userId: reviewer.id,
					userName: reviewer.name,
					action: "update",
					module: APPLICANT_ONBOARDING_COLLECTION,
					entityName: "applicant_application",
					entityId: row.userId,
					activity: approved
						? "Approved an onboarding application"
						: "Requested onboarding corrections",
					oldValues: { status: row.payload.status },
					newValues: {
						status: result.status,
						...(corrections?.length ? { corrections: corrections.map(({ item }) => item) } : {}),
					},
					createdAt: reviewedAt,
				})
				return reviewApplication(result)
			})
			void this.notifyApplicant(decided)
			return decided
		} catch (error) {
			const databaseError = error as { code?: string; cause?: { code?: string } }
			if (databaseError.code === "23505" || databaseError.cause?.code === "23505")
				throw new ConflictException("A company with this TIN already exists.")
			throw error
		}
	}

	/** Runs after the decision is committed, so a mail failure never undoes or delays it. */
	private async notifyApplicant(application: ApplicantApplication) {
		const recipient = {
			name: application.name,
			businessName: application.details.legalName || "your business",
			frontendUrl: emailLinkUrl(),
		}
		try {
			const sent =
				application.status === "approved"
					? await this.email?.sendApplicationApprovedEmail(
							application.email,
							buildApplicationApprovedEmailTemplate(recipient)
						)
					: await this.email?.sendApplicationCorrectionsEmail(
							application.email,
							buildApplicationCorrectionsEmailTemplate({
								...recipient,
								corrections: application.corrections ?? [],
								note: application.reviewNote,
							})
						)
			if (!sent?.success) this.logger.warn("An application decision email was not delivered.")
		} catch {
			this.logger.warn("An application decision email could not be sent.")
		}
	}

	private async provisionCompany(tx: Query, row: ApplicationRow, reviewerId: string) {
		assertApplicantAvailable(row)
		if (row.companyId)
			throw new ConflictException("This applicant already belongs to a company workspace.")
		const details = assertCanSubmitApplication(
			row.payload.details,
			row.payload.documents.map(item => item.kind),
			!!row.payload.consentedAt
		)
		const tin = normalizedApplicantTin(details.tin)
		await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`client-tin:${tin}`}))`)
		const [existing] = await tx
			.select({ id: companies.id })
			.from(companies)
			.where(sql`left(regexp_replace(${companies.tin}, '[^0-9]', '', 'g'), 9) = ${tin}`)
			.limit(1)
		if (existing) throw new ConflictException("This TIN already belongs to a company workspace.")
		const id = randomUUID()
		await tx.insert(companies).values({
			id,
			legalName: details.legalName,
			tradeName: details.tradeName || details.legalName,
			tin,
			branchCode: details.branchCode || "00000",
			rdoCode: details.rdo,
			birCertificateOfRegistrationNo: "",
			businessAddress: details.address,
			...companyDetailsFromApplication(details, row.email),
			workspaceType: "business",
			workspaceStatus: "active",
			status: "draft",
			accountsInitializedAt: null,
			taxCodesInitializedAt: null,
			createdById: row.userId,
		})
		await tx.insert(companyOnboardingProgress).values({ companyId: id, updatedById: reviewerId })
		await tx.insert(companyWorkspaceMemberships).values({
			companyId: id,
			userId: row.userId,
			role: "administrator",
			grantedByUserId: reviewerId,
		})
		await tx
			.update(users)
			.set({
				companyId: id,
				branchId: null,
				role: "super_administrator",
				isAdmin: true,
				restrictedRedirectPath: "/dashboard",
				updatedAt: new Date(),
			})
			.where(eq(users.id, row.userId))
		await tx
			.insert(userPageAccess)
			.values(
				CORE_APP_ROUTE_PATHS.map(routePath => ({
					routePath,
					userId: row.userId,
					grantedById: reviewerId,
				}))
			)
			.onConflictDoNothing()
		await ensureHeadOffice(tx as DBClient, id, reviewerId)
		return id
	}
}
