import {
	BadRequestException,
	Controller,
	Get,
	Header,
	Param,
	ParseIntPipe,
	Query,
	StreamableFile,
	Version,
} from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { GetGlLedgerBookSchema } from "@repo/contracts/src/modules/v1/general-ledger/general-ledger.schema"

import { RequireAnyPage } from "@/common/security/require-any-page"
import { v1 } from "@/config/api-versions.config"

import { GeneralLedgerService } from "./general-ledger.service"

@Controller()
export class GeneralLedgerController {
	constructor(private readonly service: GeneralLedgerService) {}

	@Get("general-ledger/book.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/general-ledger")
	async accountBookPdf(@Query() query: Record<string, unknown>, @Session() session: UserSession) {
		const queryNumber = (value: unknown) =>
			typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value
		const input = GetGlLedgerBookSchema.safeParse({
			...query,
			year: queryNumber(query.year),
			month: queryNumber(query.month),
			hideInactive:
				query.hideInactive === "true" || query.hideInactive === "false"
					? query.hideInactive === "true"
					: query.hideInactive,
		})
		if (!input.success) throw new BadRequestException("Invalid General Ledger book filters.")
		return new StreamableFile(await this.service.accountBookPdf(input.data, session.user.id), {
			type: "application/pdf",
			disposition: 'attachment; filename="general-ledger.pdf"',
		})
	}

	@Get("general-ledger/journal-entries/:id/voucher.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/general-journal", "/accounting/general-ledger")
	async journalVoucher(@Param("id", ParseIntPipe) id: number, @Session() session: UserSession) {
		return new StreamableFile(await this.service.journalVoucherPdf(id, session.user.id), {
			type: "application/pdf",
			disposition: `attachment; filename="journal-entry-voucher-${id}.pdf"`,
		})
	}

	@Get("general-ledger/general-journal.pdf")
	@Version("1")
	@Header("Cache-Control", "private, no-store")
	@RequireAnyPage("/accounting/general-journal")
	async generalJournalPdf(
		@Query("search") search: string | undefined,
		@Session() session: UserSession
	) {
		return new StreamableFile(
			await this.service.generalJournalPdf(
				session.user.id,
				typeof search === "string" ? search.slice(0, 200) : undefined
			),
			{
				type: "application/pdf",
				disposition: 'attachment; filename="general-journal.pdf"',
			}
		)
	}

	@Implement(v1.glChartAccounts.list)
	async listChartAccounts(@Session() session: UserSession) {
		return implement(v1.glChartAccounts.list).handler(async ({ input }) =>
			this.service.listChartAccounts(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.glChartAccounts.create)
	async createChartAccount(@Session() session: UserSession) {
		return implement(v1.glChartAccounts.create).handler(async ({ input }) =>
			this.service.createChartAccount(input, session.user.id)
		)
	}

	@Implement(v1.glChartAccounts.update)
	async updateChartAccount(@Session() session: UserSession) {
		return implement(v1.glChartAccounts.update).handler(async ({ input }) =>
			this.service.updateChartAccount(input, session.user.id)
		)
	}

	@Implement(v1.glChartAccounts.deactivate)
	async deactivateChartAccount(@Session() session: UserSession) {
		return implement(v1.glChartAccounts.deactivate).handler(async ({ input }) =>
			this.service.deactivateChartAccount(input.id, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.list)
	async listJournalEntries(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.list).handler(async ({ input }) =>
			this.service.listJournalEntries(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.create)
	async createJournalEntry(
		@Session()
		session: UserSession
	) {
		const actorRole = session.user.id
		return implement(v1.glJournalEntries.create).handler(async ({ input }) =>
			this.service.createJournalEntry({ ...input, createdById: session.user.id }, actorRole)
		)
	}

	@Implement(v1.glJournalEntries.update)
	async updateJournalEntry(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.update).handler(async ({ input }) =>
			this.service.updateJournalEntry({ ...input, updatedById: session.user.id }, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.post)
	async postJournalEntry(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.post).handler(async ({ input }) =>
			this.service.postJournalEntry(input.id, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.reverse)
	async reverseJournalEntry(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.reverse).handler(async ({ input }) =>
			this.service.reverseJournalEntry(input.id, input.reason, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.review)
	async reviewJournalEntry(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.review).handler(async ({ input }) =>
			this.service.reviewJournalEntry(input.id, session.user.id)
		)
	}

	@Implement(v1.glJournalEntries.delete)
	async deleteJournalEntry(@Session() session: UserSession) {
		return implement(v1.glJournalEntries.delete).handler(async ({ input }) =>
			this.service.deleteJournalEntry(input.id, session.user.id)
		)
	}

	@Implement(v1.glPeriods.list)
	async listPeriods(@Session() session: UserSession) {
		return implement(v1.glPeriods.list).handler(async ({ input }) =>
			this.service.listPeriods(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.glPeriods.create)
	async createPeriod(@Session() session: UserSession) {
		return implement(v1.glPeriods.create).handler(async ({ input }) =>
			this.service.createPeriod(input, session.user.id)
		)
	}

	@Implement(v1.glPeriods.open)
	async openPeriod(@Session() session: UserSession) {
		return implement(v1.glPeriods.open).handler(async ({ input }) =>
			this.service.openPeriod(input.id, session.user.id)
		)
	}

	@Implement(v1.glPeriods.close)
	async closePeriod(@Session() session: UserSession) {
		return implement(v1.glPeriods.close).handler(async ({ input }) =>
			this.service.closePeriod(input.id, session.user.id)
		)
	}

	@Implement(v1.glCurrencies.list)
	async listCurrencies() {
		return implement(v1.glCurrencies.list).handler(async ({ input }) =>
			this.service.listCurrencies(input ?? {})
		)
	}

	@Implement(v1.glCurrencies.create)
	async createCurrency(@Session() session: UserSession) {
		return implement(v1.glCurrencies.create).handler(async ({ input }) =>
			this.service.createCurrency(input, session.user.id)
		)
	}

	@Implement(v1.glCurrencies.update)
	async updateCurrency(@Session() session: UserSession) {
		return implement(v1.glCurrencies.update).handler(async ({ input }) =>
			this.service.updateCurrency(input, session.user.id)
		)
	}

	@Implement(v1.glCurrencies.delete)
	async deleteCurrency(@Session() session: UserSession) {
		return implement(v1.glCurrencies.delete).handler(async ({ input }) =>
			this.service.deleteCurrency(input.currencyCode, session.user.id)
		)
	}

	@Implement(v1.glAccountBalances.trend)
	async listAccountBalanceTrend(@Session() session: UserSession) {
		return implement(v1.glAccountBalances.trend).handler(async ({ input }) =>
			this.service.getAccountBalanceTrend(input ?? {}, session.user.id)
		)
	}

	@Implement(v1.glAccountBalances.book)
	async getAccountBook(@Session() session: UserSession) {
		return implement(v1.glAccountBalances.book).handler(async ({ input }) =>
			this.service.getAccountBook(input, session.user.id)
		)
	}

	@Implement(v1.glAccountBalances.ledger)
	async getAccountLedger(@Session() session: UserSession) {
		return implement(v1.glAccountBalances.ledger).handler(async ({ input }) =>
			this.service.getAccountLedger(input, session.user.id)
		)
	}

	@Implement(v1.glLedger.export)
	async exportLedger(@Session() session: UserSession) {
		return implement(v1.glLedger.export).handler(async ({ input }) =>
			this.service.exportLedger(input, session.user.id)
		)
	}
}
