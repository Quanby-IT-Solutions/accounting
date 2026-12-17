import {
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	Logger,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { sql } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { requireBirMonitoringAccess } from "@/common/security/bir-monitoring-access"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { S3Service } from "@/modules/s3/s3.service"

import {
	exportTooLarge,
	sha256,
	TAXPAYER_EXPORT_FILE_LIMIT,
	TAXPAYER_EXPORT_FORMAT,
	TaxpayerExportPackage,
	type TaxpayerExportMode,
} from "./taxpayer-export-format"
import {
	captureArchiveSources,
	captureDataset,
	readCheckpoint,
	type PdfSource,
} from "./taxpayer-export.repository"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HASH = /^[0-9a-f]{64}$/
const ARCHIVE_KINDS = new Set(["invoice", "payment-receipt", "refund-receipt"])

/** A fixed reason only: database messages can hold record values. */
function failureCode(error: unknown) {
	let current = error
	for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
		const { code, name, cause } = current as { code?: unknown; name?: unknown; cause?: unknown }
		if (typeof code === "string" && /^[A-Z0-9_]{3,40}$/.test(code)) return code
		if (name === "AbortError" || name === "TimeoutError") return name
		current = cause
	}
	return "UNKNOWN"
}

function incompleteArchive() {
	return new ConflictException({
		code: "TAXPAYER_EXPORT_ARCHIVE_INCOMPLETE",
		message:
			"An archived PDF is missing, awaiting rendering, or failed its integrity check. Recover the verified file before retrying.",
	})
}

function authorizedPdfSource(companyId: string, source: PdfSource) {
	if (
		!companyId ||
		companyId.includes("/") ||
		!Number.isSafeInteger(source.invoiceId) ||
		source.invoiceId <= 0 ||
		!source.sha256 ||
		!HASH.test(source.sha256) ||
		source.status !== "ready"
	)
		return false
	if (source.replica === "legacyInvoice")
		return source.key === `invoices/${companyId}/${source.invoiceId}/service-invoice.pdf`
	if (
		!UUID.test(source.id) ||
		!ARCHIVE_KINDS.has(source.kind) ||
		source.byteSize === null ||
		!Number.isSafeInteger(source.byteSize) ||
		source.byteSize <= 0 ||
		source.byteSize > TAXPAYER_EXPORT_FILE_LIMIT
	)
		return false
	const prefix = `documents/${companyId}/${source.invoiceId}/${source.kind}/`
	const documentKey = source.key.slice(prefix.length)
	return (
		source.key.startsWith(prefix) &&
		documentKey.endsWith(".pdf") &&
		UUID.test(documentKey.slice(0, -4)) &&
		(source.replica === "archiveRepair" || documentKey === `${source.id}.pdf`)
	)
}

function verifyPdf(source: PdfSource, bytes: unknown): bytes is Buffer {
	return (
		Buffer.isBuffer(bytes) &&
		bytes.length <= TAXPAYER_EXPORT_FILE_LIMIT &&
		(source.byteSize === null || source.byteSize === bytes.length) &&
		bytes.subarray(0, 5).toString("ascii") === "%PDF-" &&
		sha256(bytes) === source.sha256
	)
}

@Injectable()
export class TaxpayerExportService {
	private readonly db = createDBClient()
	private readonly logger = new Logger(TaxpayerExportService.name)
	private exporting = false

	constructor(private readonly storage: S3Service) {}

	async export(actorId: string, request: AbortSignal, mode: TaxpayerExportMode = "complete") {
		const { actor, companyId } = await this.requireCompanyExportScope(actorId)
		return this.buildExport(companyId, actor, request, mode)
	}

	private async requireCompanyExportScope(
		actorId: string,
		db: Pick<DBClient, "execute"> = this.db
	) {
		const scope = await requireCompanyBranchScope(actorId, {}, db)
		const { actor, companyId } = scope
		if (
			scope.branchId !== null ||
			!actor.isAdmin ||
			actor.workspaceRole === "viewer" ||
			(actor.homeCompanyId &&
				actor.homeCompanyId !== companyId &&
				!(actor.isFirmAdmin && actor.isClientWorkspace && actor.workspaceRole === "administrator"))
		)
			throw new ForbiddenException(
				"A company administrator must select the All branches workspace to export taxpayer data."
			)
		return scope
	}

	async exportForOfficer(
		actorId: string,
		companyId: string,
		request: AbortSignal,
		mode: TaxpayerExportMode
	) {
		const { actor, companyIds } = await requireBirMonitoringAccess(actorId)
		if (!companyIds.includes(companyId))
			throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")
		return this.buildExport(companyId, actor, request, mode, true)
	}

	private async buildExport(
		companyId: string,
		actor: { id: string; name: string; role: string },
		request: AbortSignal,
		mode: TaxpayerExportMode,
		officer = false
	) {
		if (this.exporting)
			throw new ConflictException(
				"A taxpayer export is already being prepared. Retry after it completes."
			)
		this.exporting = true
		const signal = AbortSignal.any([request, AbortSignal.timeout(90_000)])
		try {
			const output = new TaxpayerExportPackage()
			const { capturedAt, sources } = await this.db.transaction(
				async tx => {
					await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
					await tx.execute(sql`SET LOCAL TIME ZONE 'UTC'`)
					if (officer) {
						const { rows } = await tx.execute(sql`
							SELECT id FROM public.companies
							WHERE id = ${companyId} AND workspace_status IN ('active','archived')
						`)
						if (!rows.length) throw new NotFoundException("The authorized taxpayer is unavailable.")
					}
					const {
						rows: [timestamp],
					} = await tx.execute<{ capturedAt: string }>(sql`
					SELECT TO_CHAR(transaction_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "capturedAt"
				`)
					const sources = mode === "complete" ? await captureArchiveSources(tx, companyId) : []
					await captureDataset(tx, companyId, output, signal)
					return { capturedAt: timestamp!.capturedAt, sources }
				},
				{ isolationLevel: "repeatable read", accessMode: "read only" }
			)

			if (mode === "complete") await this.exportPdfs(output, companyId, sources, signal)
			else output.add("pdfs", 0, "[]")
			const bytes = output.finish(companyId, capturedAt, mode)
			const digest = sha256(bytes)
			signal.throwIfAborted()
			const audit = {
				companyId,
				userId: actor.id,
				userName: actor.name,
				actorRole: officer ? "bir-monitoring-officer" : actor.role,
				action: "export",
				module: officer ? "bir-monitoring" : "taxpayer-export",
				entityName: "companies",
				entityId: companyId,
				activity:
					mode === "records"
						? "Prepared the company taxpayer records-only export"
						: "Prepared the company taxpayer invoice export",
				newValues: {
					format: TAXPAYER_EXPORT_FORMAT,
					mode,
					pdfEvidenceIncluded: mode === "complete",
					capturedAt,
					pdfCount: sources.length,
					byteSize: bytes.length,
					sha256: digest,
				},
			} satisfies Parameters<typeof recordWorkspaceAudit>[1]
			await this.db.transaction(async tx => {
				await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
				if (officer) {
					const { companyIds } = await requireBirMonitoringAccess(actor.id, tx)
					if (!companyIds.includes(companyId))
						throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")
				} else {
					const scope = await this.requireCompanyExportScope(actor.id, tx)
					if (scope.companyId !== companyId)
						throw new ForbiddenException("Return to the company workspace before exporting.")
					audit.userName = scope.actor.name
					audit.actorRole = scope.actor.role
				}
				signal.throwIfAborted()
				if (!(await recordWorkspaceAudit(tx, audit)))
					throw new Error("The taxpayer export audit could not be recorded.")
			})
			return { bytes, digest, capturedAt, mode }
		} catch (error) {
			if (error instanceof HttpException) throw error
			this.logger?.error(`Taxpayer export failed [${failureCode(error)}] mode=${mode}`)
			throw new ServiceUnavailableException({
				code: "TAXPAYER_EXPORT_UNAVAILABLE",
				message:
					"The taxpayer export could not be completed and saved in the audit trail. Retry or contact support.",
			})
		} finally {
			this.exporting = false
		}
	}

	private async exportPdfs(
		output: TaxpayerExportPackage,
		companyId: string,
		sources: PdfSource[],
		signal: AbortSignal
	) {
		for (const source of sources)
			if (!authorizedPdfSource(companyId, source)) throw incompleteArchive()

		const entries: string[] = []
		let sectionBytes = 2
		for (const source of sources) {
			signal.throwIfAborted()
			if (
				source.byteSize !== null &&
				4 * Math.ceil(source.byteSize / 3) > output.availableBytes - sectionBytes
			)
				throw exportTooLarge()
			const bytes = await this.readPdf(companyId, source, sources, signal)
			const entry = JSON.stringify({
				sourceId: source.id,
				invoiceId: source.invoiceId,
				kind: source.kind,
				replica: source.replica,
				byteSize: bytes.length,
				sha256: source.sha256,
				base64: bytes.toString("base64"),
			})
			sectionBytes += Buffer.byteLength(entry) + (entries.length ? 1 : 0)
			if (sectionBytes > output.availableBytes) throw exportTooLarge()
			entries.push(entry)
		}
		output.add("pdfs", entries.length, `[${entries.join(",")}]`)
	}

	private async readPdf(
		companyId: string,
		source: PdfSource,
		sources: PdfSource[],
		signal: AbortSignal
	) {
		const readStorage = async (candidate: PdfSource) => {
			try {
				const bytes = await this.storage.getFile(
					candidate.key,
					candidate.byteSize ?? TAXPAYER_EXPORT_FILE_LIMIT,
					AbortSignal.any([signal, AbortSignal.timeout(8_000)])
				)
				if (verifyPdf(candidate, bytes)) return bytes
			} catch {
				signal.throwIfAborted()
			}
			return undefined
		}
		let bytes = await readStorage(source)
		if (!bytes && source.replica === "archiveOriginal") {
			const retained = await readCheckpoint(this.db, companyId, source)
			if (verifyPdf(source, retained)) bytes = retained
			const repair = sources.find(
				candidate =>
					candidate.replica === "archiveRepair" &&
					candidate.id === source.id &&
					candidate.sha256 === source.sha256 &&
					candidate.byteSize === source.byteSize
			)
			if (!bytes && repair) bytes = await readStorage(repair)
		}
		if (!bytes) throw incompleteArchive()
		return bytes
	}
}
