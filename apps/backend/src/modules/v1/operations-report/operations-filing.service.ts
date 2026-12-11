import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	InternalServerErrorException,
	NotFoundException,
} from "@nestjs/common"
import { createHash, randomUUID } from "node:crypto"
import { sql } from "drizzle-orm"

import { createDBClient, type DBClient } from "@repo/db/client"

import { recordWorkspaceAudit } from "@/common/audit/record-workspace-audit"
import { parsePhilippineBusinessDate } from "@/common/dates/philippine-business-date"
import { assertPlatformAdministrator } from "@/common/security/actor-policy"
import { hasBirMonitoringCompanyGrant } from "@/common/security/bir-monitoring-access"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { OperationsReportService } from "./operations-report.service"

type Inputs = V1Inputs["operationsReport"]
type Filing = V1Outputs["operationsReport"]["prepareFiling"]
type Receipt = NonNullable<Filing["receipt"]>
type FilingRow = Omit<Filing, "generatedAt" | "delivery"> & {
	generatedAt: string | Date
	financialSustainabilityReference: string | null
	publishedAt: string | Date | null
	firstAcknowledgedAt: string | Date | null
}

const DAY = 86_400_000
const MAX_PACKAGE_BYTES = 262_144
const filingRows = sql`
	SELECT f.id, f.period_from::text AS "from", f.period_to::text AS "to",
		f.generated_at AS "generatedAt", f.sha256,
		f.financial_sustainability_reference AS "financialSustainabilityReference",
		d.published_at AS "publishedAt",
		ack.first_acknowledged_at AS "firstAcknowledgedAt",
		CASE WHEN r.filing_id IS NOT NULL THEN jsonb_build_object(
			'channel', r.channel,
			'receiptReference', r.receipt_reference,
			'evidenceReference', r.evidence_reference,
			'submittedAt', r.submitted_at,
			'recordedAt', r.recorded_at
		) END AS receipt
	FROM public.operations_report_filings f
	LEFT JOIN public.operations_report_filing_receipts r ON r.company_id = f.company_id AND r.filing_id = f.id
	LEFT JOIN public.operations_report_filing_deliveries d ON d.company_id = f.company_id AND d.filing_id = f.id
	LEFT JOIN LATERAL (
		SELECT min(a.acknowledged_at) AS first_acknowledged_at
		FROM public.operations_report_filing_acknowledgments a
		WHERE a.company_id = d.company_id AND a.filing_id = d.filing_id
	) ack ON TRUE
`

function validatePeriod(from: string, to: string) {
	const start = parsePhilippineBusinessDate(from, "Report start date")
	const end = parsePhilippineBusinessDate(to, "Report end date")
	if (end < start || end.getTime() - start.getTime() >= 366 * DAY)
		throw new BadRequestException("Choose a reporting period of up to 366 days.")
}

function toFiling(row: FilingRow): Filing {
	return {
		id: row.id,
		from: row.from,
		to: row.to,
		generatedAt: new Date(row.generatedAt).toISOString(),
		sha256: row.sha256,
		receipt: row.receipt
			? {
					...row.receipt,
					submittedAt: new Date(row.receipt.submittedAt).toISOString(),
					recordedAt: new Date(row.receipt.recordedAt).toISOString(),
				}
			: null,
		...(row.publishedAt
			? {
					delivery: {
						publishedAt: new Date(row.publishedAt).toISOString(),
						firstAcknowledgedAt: row.firstAcknowledgedAt
							? new Date(row.firstAcknowledgedAt).toISOString()
							: null,
					},
				}
			: {}),
	}
}

function sha256(payload: string) {
	return createHash("sha256").update(payload, "utf8").digest("hex")
}

@Injectable()
export class OperationsFilingService {
	private readonly db = createDBClient()

	constructor(private readonly reports: OperationsReportService) {}

	private async workspace(actorId: string, companyId: string) {
		const actor = await assertPlatformAdministrator(actorId)
		if (actor.companyId !== companyId) throw new ForbiddenException("Company access denied")
		if (
			actor.isAdmin !== true ||
			actor.isClientWorkspace === true ||
			(actor.homeCompanyId ?? actor.companyId) !== companyId
		)
			throw new ForbiddenException(
				"Home company administrator access is required for filing packages"
			)
	}

	private async appendAudit(
		db: Pick<DBClient, "insert">,
		companyId: string,
		actorId: string,
		id: string,
		action: "create" | "export" | "update",
		activity: string,
		facts: Record<string, unknown>
	) {
		const auditId = await recordWorkspaceAudit(db, {
			companyId,
			userId: actorId,
			action,
			module: "operations-report",
			entityName: "Operational report filing package",
			entityId: id,
			activity,
			newValues: facts,
		})
		if (!auditId)
			throw new InternalServerErrorException("The filing audit event could not be retained")
	}

	async prepareFiling(actorId: string, input: Inputs["prepareFiling"]): Promise<Filing> {
		const { companyId, from, to, requestId } = input
		const financialSustainabilityReference = input.financialSustainabilityReference ?? null
		await this.workspace(actorId, companyId)
		validatePeriod(from, to)

		const findExisting = async (db: Pick<DBClient, "execute">) => {
			const {
				rows: [existing],
			} = await db.execute<FilingRow>(sql`
				${filingRows} WHERE f.company_id = ${companyId} AND f.request_id = ${requestId}::uuid
			`)
			if (!existing) return null
			if (
				existing.from !== from ||
				existing.to !== to ||
				existing.financialSustainabilityReference !== financialSustainabilityReference
			)
				throw new ConflictException("This request ID already identifies a different filing package")
			return toFiling(existing)
		}
		const existing = await findExisting(this.db)
		if (existing) return existing

		const report = await this.reports.report(actorId, { companyId, from, to })
		const id = randomUUID()
		const generatedAt = new Date().toISOString()
		const payload = `${JSON.stringify(
			{
				format: "quanby-esp-operational-report",
				version: 1,
				filingId: id,
				generatedAt,
				reportingScope: "workspace",
				reportingTimeZone: "Asia/Manila",
				financialSustainabilityReference,
				report,
			},
			null,
			2
		)}\n`
		if (Buffer.byteLength(payload) > MAX_PACKAGE_BYTES)
			throw new InternalServerErrorException("The report exceeds the filing package size limit")
		const digest = sha256(payload)

		return this.db.transaction(async db => {
			const { rows } = await db.execute<{ id: string }>(sql`
				INSERT INTO public.operations_report_filings (
					company_id, id, request_id, period_from, period_to, generated_at, generated_by,
					payload, sha256, financial_sustainability_reference
				) VALUES (
					${companyId}, ${id}::uuid, ${requestId}::uuid, ${from}::date, ${to}::date,
					${generatedAt}::timestamptz, ${actorId}, ${payload}, ${digest}, ${financialSustainabilityReference}
				)
				ON CONFLICT (company_id, request_id) DO NOTHING
				RETURNING id
			`)
			if (!rows.length) {
				const saved = await findExisting(db)
				if (!saved)
					throw new InternalServerErrorException("The saved filing package could not be read")
				return saved
			}
			await this.appendAudit(
				db,
				companyId,
				actorId,
				id,
				"create",
				"Prepared an operational report filing package",
				{
					from,
					to,
					sha256: digest,
				}
			)
			return { id, from, to, generatedAt, sha256: digest, receipt: null }
		})
	}

	async filings(actorId: string, { companyId, from, to }: Inputs["filings"]) {
		await this.workspace(actorId, companyId)
		validatePeriod(from, to)
		const { rows } = await this.db.execute<FilingRow>(sql`
			${filingRows} WHERE f.company_id = ${companyId} AND f.period_from = ${from}::date AND f.period_to = ${to}::date
			ORDER BY f.generated_at DESC, f.id DESC LIMIT 100
		`)
		return { filings: rows.map(toFiling) }
	}

	async filingPackage(actorId: string, { companyId, id }: Inputs["filingPackage"]) {
		await this.workspace(actorId, companyId)
		const {
			rows: [row],
		} = await this.db.execute<Pick<FilingRow, "from" | "to" | "sha256"> & { payload: string }>(sql`
			SELECT period_from::text AS "from", period_to::text AS "to", payload, sha256
			FROM public.operations_report_filings WHERE company_id = ${companyId} AND id = ${id}::uuid
		`)
		if (!row) throw new NotFoundException("Filing package not found")
		if (sha256(row.payload) !== row.sha256)
			throw new InternalServerErrorException("The filing package failed its checksum verification")
		await this.appendAudit(
			this.db,
			companyId,
			actorId,
			id,
			"export",
			"Downloaded an operational report filing package",
			{
				sha256: row.sha256,
			}
		)
		return {
			filename: `esp-operational-report-${row.from}-to-${row.to}-${id}.json`,
			payload: row.payload,
			sha256: row.sha256,
		}
	}

	async publishFiling(
		actorId: string,
		{ companyId, id, sha256: expectedSha256 }: Inputs["publishFiling"]
	): Promise<V1Outputs["operationsReport"]["publishFiling"]> {
		await this.workspace(actorId, companyId)
		return this.db.transaction(async db => {
			const {
				rows: [packageVersion],
			} = await db.execute<{
				sha256: string
				payload: string
				publishedAt: string | Date | null
			}>(sql`
				SELECT f.sha256, f.payload, d.published_at AS "publishedAt"
				FROM public.operations_report_filings f
				LEFT JOIN public.operations_report_filing_deliveries d
					ON d.company_id = f.company_id AND d.filing_id = f.id
				WHERE f.company_id = ${companyId} AND f.id = ${id}::uuid
			`)
			if (!packageVersion) throw new NotFoundException("Filing package not found")
			if (packageVersion.sha256 !== expectedSha256)
				throw new ConflictException("The filing package checksum has changed. Reload the package.")
			if (sha256(packageVersion.payload) !== expectedSha256)
				throw new InternalServerErrorException(
					"The filing package failed its checksum verification"
				)
			if (!packageVersion.publishedAt) {
				if (!hasBirMonitoringCompanyGrant(companyId))
					throw new ConflictException(
						"No BIR monitoring officer access is configured for this company"
					)
				const {
					rows: [published],
				} = await db.execute<{ publishedAt: string | Date }>(sql`
					INSERT INTO public.operations_report_filing_deliveries (company_id, filing_id, published_by)
					VALUES (${companyId}, ${id}::uuid, ${actorId})
					ON CONFLICT (company_id, filing_id) DO NOTHING
					RETURNING published_at AS "publishedAt"
				`)
				if (published)
					await this.appendAudit(
						db,
						companyId,
						actorId,
						id,
						"update",
						"Shared an operational report filing with BIR Monitoring",
						{ sha256: expectedSha256, publishedAt: new Date(published.publishedAt).toISOString() }
					)
			}
			const {
				rows: [saved],
			} = await db.execute<FilingRow>(sql`
				${filingRows} WHERE f.company_id = ${companyId} AND f.id = ${id}::uuid
			`)
			const filing = saved && toFiling(saved)
			if (!filing?.delivery)
				throw new InternalServerErrorException("The report handoff could not be confirmed")
			return { ...filing, delivery: filing.delivery }
		})
	}

	async recordFilingReceipt(
		actorId: string,
		{
			companyId,
			id,
			channel,
			receiptReference,
			evidenceReference,
			submittedAt,
		}: Inputs["recordFilingReceipt"]
	): Promise<Filing> {
		await this.workspace(actorId, companyId)
		return this.db.transaction(async db => {
			const load = async () => {
				const {
					rows: [row],
				} = await db.execute<FilingRow>(sql`
					${filingRows} WHERE f.company_id = ${companyId} AND f.id = ${id}::uuid
				`)
				if (!row) throw new NotFoundException("Filing package not found")
				return toFiling(row)
			}
			const filing = await load()
			const submitted = new Date(submittedAt)
			if (!Number.isFinite(submitted.getTime()))
				throw new BadRequestException("Enter a valid submission time")
			const submittedIso = submitted.toISOString()
			const checkReceipt = (existing: Receipt | null) => {
				if (!existing) return false
				if (
					existing.channel !== channel ||
					existing.receiptReference !== receiptReference ||
					existing.evidenceReference !== evidenceReference ||
					existing.submittedAt !== submittedIso
				)
					throw new ConflictException(
						"A different receipt is already recorded for this filing package"
					)
				return true
			}
			if (checkReceipt(filing.receipt)) return filing
			const recordedAt = new Date()
			if (submitted < new Date(filing.generatedAt) || submitted > recordedAt)
				throw new BadRequestException("Submission time must be between package preparation and now")
			const { rows } = await db.execute<{ filing_id: string }>(sql`
				INSERT INTO public.operations_report_filing_receipts (
					company_id, filing_id, channel, receipt_reference, evidence_reference, submitted_at,
					recorded_at, recorded_by
				) VALUES (
					${companyId}, ${id}::uuid, ${channel}, ${receiptReference}, ${evidenceReference},
					${submittedIso}::timestamptz, ${recordedAt.toISOString()}::timestamptz, ${actorId}
				)
				ON CONFLICT (company_id, filing_id) DO NOTHING
				RETURNING filing_id
			`)
			if (!rows.length) {
				const saved = await load()
				if (!checkReceipt(saved.receipt))
					throw new InternalServerErrorException("The saved filing receipt could not be read")
				return saved
			}
			await this.appendAudit(
				db,
				companyId,
				actorId,
				id,
				"update",
				"Recorded external operational report filing receipt evidence",
				{
					submittedAt: submittedIso,
					sha256: filing.sha256,
				}
			)
			return {
				...filing,
				receipt: {
					channel,
					receiptReference,
					evidenceReference,
					submittedAt: submittedIso,
					recordedAt: recordedAt.toISOString(),
				},
			}
		})
	}
}
