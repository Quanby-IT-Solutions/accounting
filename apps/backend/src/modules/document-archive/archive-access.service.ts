import {
	BadRequestException,
	ForbiddenException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"

import { createDBClient } from "@repo/db/client"
import { users } from "@repo/db/schema"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import {
	canWriteCompanyAccounting,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"
import { isReadOnlyTransactionError } from "@/common/security/api-error"
import { resolveCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"
import { homeCompanyForWorkspace, workspaceUser } from "@/common/security/workspace-user"

const PAGES = ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] as const
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
type Scope = { actor: CurrentActor; companyId: string; branchId: number | null }
type AuthorizedArchiveLookup = Scope & { invoiceId: number; paymentId: number | null }
type AuthorizedArchiveDocument = Scope & {
	invoiceId: number
	documentId: string
	archivedBranchId: number | null
}
type Source = { id: number; companyId: string; branchId: number | null }
type ArchiveIdentity = {
	id: string
	companyId: string
	invoiceId: number
	paymentId: number | null
	sourceIdentity: unknown
	legacyReceipt: unknown
}
const rows = <T>(result: unknown): T[] =>
	Array.isArray(result) ? result : ((result as { rows?: T[] } | null)?.rows ?? [])
const object = (value: unknown): Record<string, unknown> | null =>
	value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null
const positiveId = (value: unknown): value is number =>
	typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647
const notFound = () => new NotFoundException("Document not found")
const provenanceReview = () =>
	new ForbiddenException("Archive branch provenance needs company-wide authorized review.")
const IDENTITY = sql`d.id,d.company_id AS "companyId",d.invoice_id AS "invoiceId",d.payment_id AS "paymentId",
	d.snapshot->'sourceIdentity' AS "sourceIdentity",
	jsonb_build_object('companyId',d.snapshot->'receipt'->'companyId','branchId',d.snapshot->'receipt'->'branchId') AS "legacyReceipt"`

/** Authorize source identity before archive metadata, storage, preparation or repair is exposed. */
@Injectable()
export class ArchiveAccessService {
	private readonly db = createDBClient()

	private async scope(actorId: string | undefined, write = false): Promise<Scope> {
		const actor = await requireCompanyActor(actorId)
		const [home] = rows<{ branchId: number | null; isAdmin: boolean; role: CurrentActor["role"] }>(
			await this.db.execute(sql`
			SELECT branch_id AS "branchId",${users.isAdmin} AS "isAdmin",role FROM users
			WHERE id=${actor.id} AND company_id=${homeCompanyForWorkspace(actor.id, actor.companyId)}
			AND is_suspended=false AND locked_at IS NULL AND must_change_password=false LIMIT 1
		`)
		)
		const current = workspaceUser(actor.id, home)
		if (!current) throw new ForbiddenException("The account's company assignment is unavailable.")
		const verified = { ...actor, ...current }
		await assertActionPageAccess(verified, { routes: PAGES }, {})
		if (write && (!canWriteCompanyAccounting(verified) || verified.workspaceRole === "viewer"))
			throw new ForbiddenException(
				"Accounting write access is required to retry document preparation."
			)
		const { branchId } = await resolveCompanyBranchScope(
			{ ...verified, companyId: actor.companyId },
			{ write },
			this.db
		)
		if (branchId !== null) {
			if (!positiveId(branchId))
				throw new ForbiddenException("The account's branch assignment is unavailable.")
			const [branch] = rows<{ id: number }>(
				await this.db.execute(sql`
				SELECT id FROM branches WHERE id=${branchId} AND company_id=${actor.companyId} LIMIT 1
			`)
			)
			if (!branch) throw new ForbiddenException("The account's branch assignment is unavailable.")
		}
		return { actor: verified, companyId: actor.companyId, branchId }
	}

	private async invoice(scope: Scope, id: number): Promise<Source | null> {
		const source =
			rows<Source>(
				await this.db.execute(sql`
			SELECT id,company_id AS "companyId",branch_id AS "branchId" FROM sales_invoice
			WHERE id=${id} AND company_id=${scope.companyId} LIMIT 1
		`)
			)[0] ?? null
		if (source && source.id !== id) throw notFound()
		return source
	}
	private async paymentInvoice(scope: Scope, id: number) {
		return (
			rows<{ invoiceId: number }>(
				await this.db.execute(sql`
			SELECT p.sales_invoice_id AS "invoiceId" FROM sales_payments p
			JOIN sales_invoice i ON i.id=p.sales_invoice_id AND i.company_id=${scope.companyId}
			WHERE p.id=${id} LIMIT 1
		`)
			)[0]?.invoiceId ?? null
		)
	}
	private liveBranch(scope: Scope, source: Source | null) {
		if (source && (source.companyId !== scope.companyId || !positiveId(source.id))) throw notFound()
		if (source && scope.branchId !== null && source.branchId !== scope.branchId) throw notFound()
	}
	private capturedBranch(document: ArchiveIdentity) {
		const receipt = object(document.legacyReceipt)
		if (
			receipt?.companyId !== undefined &&
			receipt.companyId !== null &&
			receipt.companyId !== document.companyId
		)
			throw notFound()
		if (document.sourceIdentity !== undefined && document.sourceIdentity !== null) {
			const source = object(document.sourceIdentity)
			if (
				!source ||
				source.companyId !== document.companyId ||
				source.invoiceId !== document.invoiceId ||
				!positiveId(source.invoiceId) ||
				source.paymentId !== document.paymentId ||
				(source.paymentId !== null && !positiveId(source.paymentId)) ||
				(source.branchId !== null && !positiveId(source.branchId))
			)
				throw notFound()
			return { known: true, branchId: source.branchId as number | null }
		}
		// Legacy receipt.branchId may be a display/TIN code. Never turn a string into an internal ID.
		return receipt?.companyId === document.companyId && positiveId(receipt.branchId)
			? { known: true, branchId: receipt.branchId }
			: { known: false, branchId: null }
	}
	private authorizeIdentity(scope: Scope, document: ArchiveIdentity, source: Source | null) {
		if (
			document.companyId !== scope.companyId ||
			!positiveId(document.invoiceId) ||
			(document.paymentId !== null && !positiveId(document.paymentId))
		)
			throw notFound()
		const captured = this.capturedBranch(document)
		if (scope.branchId !== null) {
			this.liveBranch(scope, source)
			if (source && captured.known && captured.branchId !== source.branchId)
				throw provenanceReview()
			if (!source && !captured.known) throw provenanceReview()
			if (captured.known && captured.branchId !== scope.branchId) throw notFound()
		}
		return captured.known ? captured.branchId : (source?.branchId ?? null)
	}

	async authorizeList(
		actorId: string | undefined,
		filter: { invoiceId?: number; paymentId?: number }
	) {
		const scope = await this.scope(actorId)
		if (
			(!filter.invoiceId && !filter.paymentId) ||
			(filter.invoiceId !== undefined && !positiveId(filter.invoiceId)) ||
			(filter.paymentId !== undefined && !positiveId(filter.paymentId))
		)
			throw new BadRequestException("Select a valid invoice or payment.")
		const paymentInvoiceId = filter.paymentId
			? await this.paymentInvoice(scope, filter.paymentId)
			: null
		if (
			paymentInvoiceId !== null &&
			filter.invoiceId !== undefined &&
			paymentInvoiceId !== filter.invoiceId
		)
			throw notFound()
		const invoiceId = filter.invoiceId ?? paymentInvoiceId
		let source = invoiceId ? await this.invoice(scope, invoiceId) : null
		this.liveBranch(scope, source)
		const invoiceFilter =
			filter.invoiceId === undefined ? sql`` : sql`AND d.invoice_id=${filter.invoiceId}`
		const paymentFilter =
			filter.paymentId === undefined ? sql`` : sql`AND d.payment_id=${filter.paymentId}`
		const documents = rows<ArchiveIdentity>(
			await this.db.execute(sql`
			SELECT ${IDENTITY} FROM transaction_documents d WHERE d.company_id=${scope.companyId} ${invoiceFilter} ${paymentFilter}
		`)
		)
		if (
			!documents.length &&
			(!source || (filter.paymentId !== undefined && paymentInvoiceId === null))
		)
			throw notFound()
		const sourceIds = new Set(documents.map(document => document.invoiceId))
		if (filter.paymentId !== undefined && sourceIds.size > 1) throw notFound()
		if (!invoiceId && documents.length) {
			source = await this.invoice(scope, documents[0]!.invoiceId)
			this.liveBranch(scope, source)
		}
		for (const document of documents) {
			if (
				(invoiceId && document.invoiceId !== invoiceId) ||
				(filter.paymentId !== undefined && document.paymentId !== filter.paymentId)
			)
				throw notFound()
			this.authorizeIdentity(scope, document, source)
		}
		const resolvedInvoiceId = invoiceId ?? documents[0]?.invoiceId
		if (!positiveId(resolvedInvoiceId)) throw notFound()
		return { ...scope, invoiceId: resolvedInvoiceId, paymentId: filter.paymentId ?? null }
	}

	async authorizeDocument(
		actorId: string | undefined,
		id: string,
		options: { write?: boolean } = {}
	) {
		const scope = await this.scope(actorId, options.write === true)
		if (!UUID.test(id)) throw notFound()
		id = id.toLowerCase()
		const [document] = rows<ArchiveIdentity>(
			await this.db.execute(sql`
			SELECT ${IDENTITY} FROM transaction_documents d WHERE d.id=${id}::uuid AND d.company_id=${scope.companyId} LIMIT 1
		`)
		)
		if (
			!document ||
			document.id !== id ||
			document.companyId !== scope.companyId ||
			!positiveId(document.invoiceId)
		)
			throw notFound()
		const source = await this.invoice(scope, document.invoiceId)
		this.liveBranch(scope, source)
		if (document.paymentId !== null) {
			const invoiceId = await this.paymentInvoice(scope, document.paymentId)
			if (invoiceId !== null && invoiceId !== document.invoiceId) throw notFound()
		}
		const archivedBranchId = this.authorizeIdentity(scope, document, source)
		return { ...scope, invoiceId: document.invoiceId, documentId: document.id, archivedBranchId }
	}

	/** Read the original issued invoice after applying the saved-document access policy. */
	async readIssuedInvoice(actorId: string, invoiceId: number) {
		const scope = await this.scope(actorId)
		if (!positiveId(invoiceId)) throw new BadRequestException("Select a valid invoice.")
		const source = await this.invoice(scope, invoiceId)
		this.liveBranch(scope, source)
		const issued = sql`d.company_id=${scope.companyId} AND d.invoice_id=${invoiceId}
			AND d.kind='invoice' AND d.event='invoice_posted' AND d.payment_id IS NULL`
		const [document] = rows<ArchiveIdentity>(
			await this.db.execute(sql`
			SELECT ${IDENTITY} FROM transaction_documents d WHERE ${issued}
			ORDER BY d.created_at ASC,d.id ASC LIMIT 1
		`)
		)
		if (!document || document.invoiceId !== invoiceId || document.paymentId !== null)
			throw notFound()
		const archivedBranchId = this.authorizeIdentity(scope, document, source)
		const [record] = rows<{ documentNumber: string; snapshot: unknown }>(
			await this.db.execute(sql`
			SELECT d.document_number AS "documentNumber",d.snapshot FROM transaction_documents d
			WHERE d.id=${document.id}::uuid AND ${issued} LIMIT 1
		`)
		)
		if (!record) throw notFound()
		return {
			companyId: scope.companyId,
			...record,
			auditAccess: { ...scope, invoiceId, documentId: document.id, archivedBranchId },
		}
	}

	/** Audit the exact delivered representation before returning the response. */
	async recordDocumentDelivery(
		scope: AuthorizedArchiveDocument,
		format: "pdf" | "json" | "zip",
		bytes: Buffer,
		profile?: "quanby-invoice-sales-data-v1" | "bir-cas-v2.2-preview" | "bir-cas-v2.2-files-preview"
	) {
		await this.recordAccess({
			companyId: scope.companyId,
			// The verified workspace branch is a live FK. The saved branch can be retired.
			branchId: scope.branchId,
			userId: scope.actor.id,
			actorRole: scope.actor.role,
			action: format === "pdf" ? "read" : "export",
			module: "sales-invoice",
			entityName: "transaction_documents",
			entityId: scope.documentId,
			activity:
				format === "pdf"
					? "Served saved invoice or receipt PDF"
					: "Prepared issued invoice JSON for download",
			newValues: {
				invoiceId: scope.invoiceId,
				archiveBranchId: scope.archivedBranchId,
				format,
				...(profile ? { profile } : {}),
				byteSize: bytes.length,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			},
		})
	}

	async recordArchiveLookup(scope: AuthorizedArchiveLookup, documentCount: number) {
		await this.recordAccess({
			companyId: scope.companyId,
			branchId: scope.branchId,
			userId: scope.actor.id,
			actorRole: scope.actor.role,
			action: "read",
			module: "sales-invoice",
			entityName: "sales_invoice",
			entityId: String(scope.invoiceId),
			activity: "Read saved invoice document metadata",
			newValues: {
				accessMethod: "archive-metadata",
				invoiceId: scope.invoiceId,
				paymentId: scope.paymentId,
				documentCount,
			},
		})
	}

	async recordRenderedInvoicePdf(actorId: string, invoice: Source, bytes: Buffer) {
		const scope = await this.scope(actorId)
		this.liveBranch(scope, invoice)
		await this.recordAccess({
			companyId: scope.companyId,
			branchId: invoice.branchId,
			userId: scope.actor.id,
			actorRole: scope.actor.role,
			action: "read",
			module: "sales-invoice",
			entityName: "sales_invoice",
			entityId: String(invoice.id),
			activity: "Served a rendered PDF for a saved invoice",
			newValues: {
				accessMethod: "invoice-pdf-render",
				invoiceId: invoice.id,
				format: "pdf",
				byteSize: bytes.length,
				sha256: createHash("sha256").update(bytes).digest("hex"),
			},
		})
	}

	private async recordAccess(input: Parameters<typeof recordWorkspaceAudit>[1]) {
		try {
			const id = await recordWorkspaceAudit(this.db, input)
			if (id) return
		} catch (error) {
			if (isReadOnlyTransactionError(error))
				throw new ServiceUnavailableException({
					code: "DOCUMENT_AUDIT_READ_ONLY",
					message: "The server is read-only and cannot record the required document audit.",
				})
		}
		throw new ServiceUnavailableException("The requested document could not be audited. Try again.")
	}
}
