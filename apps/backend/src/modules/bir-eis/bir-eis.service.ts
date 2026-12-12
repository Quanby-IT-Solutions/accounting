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

import {
	canWriteCompanyAccounting,
	requireCompanyActor,
	type CurrentActor,
} from "@/common/security/actor-policy"
import { requireCompanyBranchScope } from "@/common/security/company-branch-scope"
import { assertActionPageAccess } from "@/common/security/page-access"
import type { V1Inputs, V1Outputs } from "@/config/contract-types"

import { capturePostedInvoiceForEis } from "./eis-capture"
import { loadEisCertificationConfig } from "./eis-config"
import { loadInvoiceReconciliation } from "./eis-reconciliation"
import { PgEisRepository } from "./eis-repository"
import { eisValidationMessage } from "./eis-result-messages"
import {
	isStandaloneEisAuthorized,
	STANDALONE_EIS_GATE_CONFIG,
	STANDALONE_EIS_GATE_MESSAGE,
	STANDALONE_EIS_GATE_REASONS,
} from "./eis-standalone-policy"
import { CertificationEisTransport } from "./eis-transport"
import type { EisSubmissionSummary } from "./eis-types"
import { EisWorker } from "./eis-worker"

const PAGES = {
	routes: ["/accounting/sales-invoice", "/accounting/sales-invoice-official-receipt"] as const,
}
const RETRYABLE = new Set(["configuration_required", "retry", "awaiting_result", "needs_review"])

@Injectable()
export class BirEisService implements OnModuleInit, OnModuleDestroy {
	private readonly db = createDBClient()
	private readonly repository = new PgEisRepository(this.db)
	private readonly worker = new EisWorker(this.repository, new CertificationEisTransport(), {
		timeoutMs: 60_000,
		pendingDelayMs: 10_000,
	})
	private readonly logger = new Logger(BirEisService.name)
	private timer?: ReturnType<typeof setInterval>
	private running = false
	private stopped = false
	private activatedCompany: string | null = null
	private lastWarningAt = 0

	onModuleInit() {
		if (!isStandaloneEisAuthorized()) return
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
		archiveDocumentId: string | null
	) {
		if (!isStandaloneEisAuthorized()) return null
		return capturePostedInvoiceForEis(tx, invoiceId, archiveDocumentId)
	}
	private async drain() {
		if (!isStandaloneEisAuthorized()) return
		if (this.running || this.stopped) return
		this.running = true
		try {
			const config = loadEisCertificationConfig()
			if (!config.ready || !config.companyId) {
				this.activatedCompany = null
				return
			}
			if (this.activatedCompany !== config.companyId) {
				await this.repository.resumeConfigured(config.companyId)
				this.activatedCompany = config.companyId
			}
			for (let index = 0; index < 10 && !this.stopped; index++)
				if (!(await this.worker.process(config.companyId))) break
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
		actor: CurrentActor
	): V1Outputs["birEis"]["list"][number] {
		const config = loadEisCertificationConfig()
		return {
			...row,
			canRetry:
				isStandaloneEisAuthorized() &&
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
			integrationStatus: "gated",
			gateReasons: [...STANDALONE_EIS_GATE_REASONS],
			ready: false,
			missingConfig: [
				...new Set([
					...STANDALONE_EIS_GATE_CONFIG,
					...config.missingConfig,
					...(!bound ? ["BIR_EIS_COMPANY_ID"] : []),
					...(process.env.BACKGROUND_JOBS_ENABLED === "false" ? ["BACKGROUND_JOBS_ENABLED"] : []),
				]),
			],
		}
	}
	async reconciliation(input: V1Inputs["birEis"]["reconciliation"], actorId: string) {
		await this.actor(actorId)
		const scope = await requireCompanyBranchScope(actorId, {}, this.db)
		return loadInvoiceReconciliation(this.db, scope, input)
	}
	async list(
		input: V1Inputs["birEis"]["list"],
		actorId: string
	): Promise<V1Outputs["birEis"]["list"]> {
		const actor = await this.actor(actorId)
		return (await this.repository.list(actor.companyId, input ?? {})).map(row =>
			this.decorate(row, actor)
		)
	}
	async get(id: string, actorId: string): Promise<V1Outputs["birEis"]["get"]> {
		const actor = await this.actor(actorId),
			detail = await this.repository.detail(actor.companyId, id)
		if (!detail) throw new NotFoundException("EIS submission not found")
		return {
			...this.decorate(detail.submission, actor),
			attempts: detail.attempts.map(attempt => ({
				...attempt,
				rejectionMessage:
					attempt.rejectionMessage ?? eisValidationMessage(attempt.resultCode ?? attempt.error),
				documentResults: (attempt.documentResults ?? []).map(({ invoiceUid, status, code }) => ({
					invoiceUid,
					status,
					code,
					message: eisValidationMessage(code),
				})),
			})),
		}
	}
	async retry(id: string, actorId: string): Promise<V1Outputs["birEis"]["retry"]> {
		const actor = await this.actor(actorId)
		if (!canWriteCompanyAccounting(actor) || actor.workspaceRole === "viewer")
			throw new ForbiddenException("Accounting write access is required")
		if (!isStandaloneEisAuthorized()) throw new ConflictException(STANDALONE_EIS_GATE_MESSAGE)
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
