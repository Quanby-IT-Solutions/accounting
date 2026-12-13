import {
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common"

import { createDBClient } from "@repo/db/client"
import { auditLogs } from "@repo/db/schema"

import { philippineDateOnly } from "@/common/dates/philippine-business-date"
import { spreadsheetCsv } from "@/common/reporting/spreadsheet-csv"
import {
	canWriteCompanyAccounting,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"
import { assertActionPageAccess } from "@/common/security/page-access"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { capturePostedInvoiceForEis } from "./eis-capture"
import { loadEisCertificationConfig } from "./eis-config"
import { PgEisRepository } from "./eis-repository"
import { CertificationEisTransport } from "./eis-transport"
import type { EisSubmissionSummary } from "./eis-types"
import { EisWorker } from "./eis-worker"

const PAGES = {
	routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] as const,
}
const RETRYABLE = new Set(["configuration_required", "retry", "awaiting_result", "needs_review"])
const REPORT_PAGE_SIZE = 25
const REPORT_EXPORT_LIMIT = 5_000

@Injectable()
export class BirEisService implements OnModuleInit, OnModuleDestroy {
	private readonly db = createDBClient()
	private readonly repository = new PgEisRepository(this.db)
	private readonly worker = new EisWorker(this.repository, new CertificationEisTransport())
	private readonly logger = new Logger(BirEisService.name)
	private timer?: ReturnType<typeof setInterval>
	private running = false
	private stopped = false
	private activatedCompany: string | null = null
	private lastWarningAt = 0

	onModuleInit() {
		if (process.env.BACKGROUND_JOBS_ENABLED === "false") return
		this.timer = setInterval(() => {
			void this.drain()
		}, 5_000)
		this.timer.unref()
		void this.drain()
	}
	onModuleDestroy() {
		this.stopped = true
		if (this.timer) clearInterval(this.timer)
	}
	async capture(
		tx: Parameters<typeof capturePostedInvoiceForEis>[0],
		invoiceId: number,
		lines: Record<string, unknown>[]
	) {
		return capturePostedInvoiceForEis(tx, invoiceId, lines)
	}
	private async drain() {
		if (this.running || this.stopped) return
		this.running = true
		try {
			const config = loadEisCertificationConfig()
			if (!config.ready) this.activatedCompany = null
			if (config.ready && config.companyId && this.activatedCompany !== config.companyId) {
				await this.repository.resumeConfigured(config.companyId)
				this.activatedCompany = config.companyId
			}
			for (let index = 0; index < 10 && !this.stopped; index++)
				if (
					!(await this.worker.process(config.ready ? (config.companyId ?? undefined) : undefined))
				)
					break
		} catch {
			// Raw SQL, payloads, upstream responses and connection details never reach logs.
			if (Date.now() - this.lastWarningAt > 60_000) {
				this.lastWarningAt = Date.now()
				this.logger.warn(
					"EIS_QUEUE_UNAVAILABLE: check the EIS migration and database availability; queued work is retained"
				)
			}
		} finally {
			this.running = false
		}
	}
	private async actor(actorId: string) {
		const actor = await requireCompanyActor(actorId)
		await assertActionPageAccess(actor, PAGES, {})
		return actor
	}
	private decorate(
		row: EisSubmissionSummary,
		actor: CurrentActor,
		config = loadEisCertificationConfig()
	): V1Outputs["birEis"]["list"][number] {
		return {
			...row,
			canRetry:
				canWriteCompanyAccounting(actor) &&
				actor.workspaceRole !== "viewer" &&
				config.ready &&
				process.env.BACKGROUND_JOBS_ENABLED !== "false" &&
				config.companyId === actor.companyId &&
				row.lastError !== "EIS_PARTIALLY_ACCEPTED" &&
				RETRYABLE.has(row.status),
		}
	}
	async health(actorId: string): Promise<V1Outputs["birEis"]["health"]> {
		const actor = await this.actor(actorId),
			config = loadEisCertificationConfig()
		const bound = config.companyId === actor.companyId
		return {
			environment: "certification",
			enabled: config.enabled && bound,
			ready: config.ready && bound && process.env.BACKGROUND_JOBS_ENABLED !== "false",
			missingConfig: [
				...new Set([
					...config.missingConfig,
					...(!bound ? ["BIR_EIS_COMPANY_ID"] : []),
					...(process.env.BACKGROUND_JOBS_ENABLED === "false" ? ["BACKGROUND_JOBS_ENABLED"] : []),
				]),
			],
		}
	}
	async list(
		input: V1Inputs["birEis"]["list"],
		actorId: string
	): Promise<V1Outputs["birEis"]["list"]> {
		const actor = await this.actor(actorId)
		const config = loadEisCertificationConfig()
		return (await this.repository.list(actor.companyId, input ?? {})).map(row =>
			this.decorate(row, actor, config)
		)
	}
	async report(
		input: V1Inputs["birEis"]["report"],
		actorId: string
	): Promise<V1Outputs["birEis"]["report"]> {
		const actor = await this.actor(actorId)
		const rows = await this.repository.report(actor.companyId, input, REPORT_PAGE_SIZE + 1)
		const config = loadEisCertificationConfig()
		return {
			submissions: rows.slice(0, REPORT_PAGE_SIZE).map(row => this.decorate(row, actor, config)),
			nextCursor: rows.length > REPORT_PAGE_SIZE ? rows[REPORT_PAGE_SIZE - 1]!.id : null,
		}
	}
	async exportReport(
		input: V1Inputs["birEis"]["exportReport"],
		actorId: string
	): Promise<V1Outputs["birEis"]["exportReport"]> {
		const actor = await this.actor(actorId)
		const rows = await this.repository.report(actor.companyId, input, REPORT_EXPORT_LIMIT + 1)
		if (rows.length > REPORT_EXPORT_LIMIT)
			throw new ConflictException("Refine the filters to export 5,000 or fewer submissions.")
		const csv = spreadsheetCsv([
			[
				"Invoice Number",
				"Submission Record ID",
				"Environment",
				"Status",
				"BIR Submit ID",
				"Attempts",
				"Queued UTC",
				"Submitted UTC",
				"Accepted UTC",
				"Next Retry UTC",
				"Outcome Code",
			],
			...rows.map(row => [
				row.documentNo,
				row.id,
				row.environment,
				row.status,
				row.submitId,
				row.attemptCount,
				row.createdAt,
				row.submittedAt,
				row.acceptedAt,
				row.nextRetryAt,
				row.lastError,
			]),
		])
		await this.db.insert(auditLogs).values({
			companyId: actor.companyId,
			userId: actor.id,
			action: "export",
			module: "bir_eis",
			entityName: "eis_submission",
			activity: `Exported ${rows.length} EIS certification submission records.`,
			newValues: {
				period: input.period ?? null,
				status: input.status ?? null,
				rowCount: rows.length,
			},
		})
		return {
			filename: `eis-certification-sales-${input.period ?? philippineDateOnly(new Date())}.csv`,
			csv,
			rowCount: rows.length,
		}
	}
	async get(id: string, actorId: string): Promise<V1Outputs["birEis"]["get"]> {
		const actor = await this.actor(actorId),
			detail = await this.repository.detail(actor.companyId, id)
		if (!detail) throw new NotFoundException("EIS submission not found")
		return {
			...this.decorate(detail.submission, actor),
			acknowledgmentId: detail.acknowledgmentId,
			attempts: detail.attempts,
		}
	}
	async retry(id: string, actorId: string): Promise<V1Outputs["birEis"]["retry"]> {
		const actor = await this.actor(actorId)
		if (!canWriteCompanyAccounting(actor) || actor.workspaceRole === "viewer")
			throw new ForbiddenException("Accounting write access is required")
		const detail = await this.repository.detail(actor.companyId, id)
		if (!detail) throw new NotFoundException("EIS submission not found")
		if (!this.decorate(detail.submission, actor).canRetry)
			throw new ConflictException(
				"Configure EIS certification and select an eligible pending submission"
			)
		if (!(await this.repository.retry(actor.companyId, id, actor.id)))
			throw new ConflictException("The EIS submission changed; reload its status")
		void this.drain()
		const current = await this.repository.detail(actor.companyId, id)
		if (!current) throw new NotFoundException("EIS submission not found")
		return this.decorate(current.submission, actor)
	}
}
