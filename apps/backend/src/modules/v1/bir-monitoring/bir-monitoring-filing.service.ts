import {
	ConflictException,
	ForbiddenException,
	HttpException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common"
import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"

import { recordAuditEvent } from "@repo/db/audit-log"
import { createDBClient, type DBClient } from "@repo/db/client"

import { requireBirMonitoringAccess } from "@/common/security/bir-monitoring-access"

import { BIR_MONITORING_MAX_PAGE, BIR_MONITORING_PAGE_SIZE } from "./bir-monitoring.query"

type FilingScope = { companyId: string; id: string }
type FilingPayload = { from: string; to: string; payload: string; sha256: string }
type FilingListRow = Omit<FilingPayload, "payload"> & {
	id: string
	publishedAt: Date | string
	acknowledgedAt: Date | string | null
}
type FilingRead = { companyId: string; year: number; page: number }

function unavailable() {
	return new ServiceUnavailableException(
		"The operational report filing could not be read and recorded. Try again."
	)
}

@Injectable()
export class BirMonitoringFilingService {
	private readonly db = createDBClient()

	private async withCompany<T>(
		actorId: string,
		companyId: string,
		run: (tx: Pick<DBClient, "execute" | "insert">) => Promise<T>
	) {
		try {
			return await this.db.transaction(async tx => {
				const { companyIds } = await requireBirMonitoringAccess(actorId, tx)
				if (!companyIds.includes(companyId))
					throw new ForbiddenException("This taxpayer is outside your assigned monitoring scope.")
				await tx.execute(sql`SET LOCAL statement_timeout = '6s'`)
				const { rows } = await tx.execute(sql`
					SELECT id FROM public.companies WHERE id = ${companyId}
						AND workspace_status IN ('active', 'archived') FOR SHARE
				`)
				if (!rows.length) throw new NotFoundException("The authorized taxpayer is unavailable.")
				return run(tx)
			})
		} catch (error) {
			if (error instanceof HttpException) throw error
			throw unavailable()
		}
	}

	private async audit(
		tx: Pick<DBClient, "insert">,
		actorId: string,
		companyId: string,
		filingId: string | null,
		action: "read" | "export" | "create",
		activity: string,
		facts: Record<string, unknown>
	) {
		const id = await recordAuditEvent(tx, {
			companyId,
			userId: actorId,
			actorRole: "bir-monitoring-officer",
			action,
			module: "bir-monitoring",
			entityName: filingId ? "Operational report filing package" : "Operational report filings",
			entityId: filingId ?? companyId,
			activity,
			newValues: facts,
		})
		if (!id) throw unavailable()
	}

	async list(actorId: string, { companyId, year, page }: FilingRead) {
		return this.withCompany(actorId, companyId, async tx => {
			const { rows } = await tx.execute<FilingListRow>(sql`
				SELECT f.id, f.period_from::text AS "from", f.period_to::text AS "to", f.sha256,
					d.published_at AS "publishedAt", a.acknowledged_at AS "acknowledgedAt"
				FROM public.operations_report_filing_deliveries d
				JOIN public.operations_report_filings f ON f.company_id = d.company_id AND f.id = d.filing_id
				LEFT JOIN public.operations_report_filing_acknowledgments a ON a.company_id = d.company_id
					AND a.filing_id = d.filing_id AND a.officer_id = ${actorId}
				WHERE d.company_id = ${companyId} AND f.period_to >= ${`${year}-01-01`}::date
					AND f.period_to < ${`${year + 1}-01-01`}::date
				ORDER BY d.published_at DESC, f.id DESC
				LIMIT ${BIR_MONITORING_PAGE_SIZE + 1} OFFSET ${(page - 1) * BIR_MONITORING_PAGE_SIZE}
			`)
			const filings = rows.slice(0, BIR_MONITORING_PAGE_SIZE).map(row => ({
				...row,
				publishedAt: new Date(row.publishedAt).toISOString(),
				acknowledgedAt: row.acknowledgedAt ? new Date(row.acknowledgedAt).toISOString() : null,
			}))
			await this.audit(
				tx,
				actorId,
				companyId,
				null,
				"read",
				"Viewed shared operational report filings",
				{
					year,
					page,
					recordCount: filings.length,
				}
			)
			return {
				companyId,
				year,
				page,
				hasMore: rows.length > BIR_MONITORING_PAGE_SIZE && page < BIR_MONITORING_MAX_PAGE,
				filings,
			}
		})
	}

	private async verifiedPackage(tx: Pick<DBClient, "execute">, { companyId, id }: FilingScope) {
		const {
			rows: [filing],
		} = await tx.execute<FilingPayload>(sql`
			SELECT f.period_from::text AS "from", f.period_to::text AS "to", f.payload, f.sha256
			FROM public.operations_report_filing_deliveries d
			JOIN public.operations_report_filings f ON f.company_id = d.company_id AND f.id = d.filing_id
			WHERE d.company_id = ${companyId} AND d.filing_id = ${id}::uuid
		`)
		if (!filing) throw new NotFoundException("The shared operational report filing is unavailable.")
		const bytes = Buffer.from(filing.payload, "utf8")
		if (createHash("sha256").update(bytes).digest("hex") !== filing.sha256)
			throw new ServiceUnavailableException(
				"The operational report filing failed its checksum verification."
			)
		return {
			bytes,
			sha256: filing.sha256,
			fileName: `esp-operational-report-${filing.from}-to-${filing.to}-${id}.json`,
		}
	}

	async download(actorId: string, input: FilingScope) {
		return this.withCompany(actorId, input.companyId, async tx => {
			const packet = await this.verifiedPackage(tx, input)
			await this.audit(
				tx,
				actorId,
				input.companyId,
				input.id,
				"export",
				"Downloaded a shared operational report filing package",
				{
					sha256: packet.sha256,
					byteSize: packet.bytes.byteLength,
				}
			)
			return packet
		})
	}

	async acknowledge(actorId: string, input: FilingScope & { sha256: string }) {
		const { companyId, id } = input
		return this.withCompany(actorId, companyId, async tx => {
			const { sha256 } = await this.verifiedPackage(tx, input)
			if (input.sha256 !== sha256)
				throw new ConflictException(
					"The report checksum changed. Refresh the shared filings and try again."
				)
			const result = await tx.execute<{ acknowledgedAt: Date | string }>(sql`
				INSERT INTO public.operations_report_filing_acknowledgments (company_id, filing_id, officer_id, acknowledged_at)
				VALUES (${companyId}, ${id}::uuid, ${actorId}, clock_timestamp())
				ON CONFLICT (company_id, filing_id, officer_id) DO NOTHING
				RETURNING acknowledged_at AS "acknowledgedAt"
			`)
			const [inserted] = result.rows
			if (inserted) {
				await this.audit(
					tx,
					actorId,
					companyId,
					id,
					"create",
					"Acknowledged a shared operational report filing package",
					{ sha256 }
				)
				return {
					companyId,
					id,
					sha256,
					acknowledgedAt: new Date(inserted.acknowledgedAt).toISOString(),
				}
			}
			const {
				rows: [existing],
			} = await tx.execute<{ acknowledgedAt: Date | string }>(sql`
				SELECT acknowledged_at AS "acknowledgedAt" FROM public.operations_report_filing_acknowledgments
				WHERE company_id = ${companyId} AND filing_id = ${id}::uuid AND officer_id = ${actorId}
			`)
			if (!existing) throw unavailable()
			return {
				companyId,
				id,
				sha256,
				acknowledgedAt: new Date(existing.acknowledgedAt).toISOString(),
			}
		})
	}
}
