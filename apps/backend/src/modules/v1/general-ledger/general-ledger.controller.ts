import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { GeneralLedgerService } from "./general-ledger.service"

@Controller()
export class GeneralLedgerController {
	constructor(private readonly service: GeneralLedgerService) {}

	@Implement(v1.glChartAccounts.list)
	async listChartAccounts() {
		return implement(v1.glChartAccounts.list).handler(async ({ input }) =>
			this.service.listChartAccounts(input ?? {})
		)
	}

	@Implement(v1.glChartAccounts.create)
	async createChartAccount() {
		return implement(v1.glChartAccounts.create).handler(async ({ input }) =>
			this.service.createChartAccount(input)
		)
	}

	@Implement(v1.glChartAccounts.update)
	async updateChartAccount() {
		return implement(v1.glChartAccounts.update).handler(async ({ input }) =>
			this.service.updateChartAccount(input)
		)
	}

	@Implement(v1.glChartAccounts.deactivate)
	async deactivateChartAccount() {
		return implement(v1.glChartAccounts.deactivate).handler(async ({ input }) =>
			this.service.deactivateChartAccount(input.id)
		)
	}

	@Implement(v1.glJournalEntries.list)
	async listJournalEntries() {
		return implement(v1.glJournalEntries.list).handler(async ({ input }) =>
			this.service.listJournalEntries(input ?? {})
		)
	}

	@Implement(v1.glJournalEntries.create)
	async createJournalEntry(
		@Session()
		session: UserSession
	) {
		const actorRole = (session.user as { role?: string }).role
		return implement(v1.glJournalEntries.create).handler(async ({ input }) =>
			this.service.createJournalEntry({ ...input, createdById: input.createdById ?? session.user.id }, actorRole)
		)
	}

	@Implement(v1.glJournalEntries.update)
	async updateJournalEntry() {
		return implement(v1.glJournalEntries.update).handler(async ({ input }) =>
			this.service.updateJournalEntry(input)
		)
	}

	@Implement(v1.glJournalEntries.post)
	async postJournalEntry() {
		return implement(v1.glJournalEntries.post).handler(async ({ input }) =>
			this.service.postJournalEntry(input.id, input.updatedById)
		)
	}

	@Implement(v1.glJournalEntries.reverse)
	async reverseJournalEntry() {
		return implement(v1.glJournalEntries.reverse).handler(async ({ input }) =>
			this.service.reverseJournalEntry(input.id, input.reason, input.reversedById)
		)
	}

	@Implement(v1.glJournalEntries.review)
	async reviewJournalEntry() {
		return implement(v1.glJournalEntries.review).handler(async ({ input }) =>
			this.service.reviewJournalEntry(input.id, input.reviewedById)
		)
	}

	@Implement(v1.glJournalEntries.delete)
	async deleteJournalEntry() {
		return implement(v1.glJournalEntries.delete).handler(async ({ input }) =>
			this.service.deleteJournalEntry(input.id)
		)
	}

	@Implement(v1.glPeriods.list)
	async listPeriods() {
		return implement(v1.glPeriods.list).handler(async ({ input }) =>
			this.service.listPeriods(input ?? {})
		)
	}

	@Implement(v1.glPeriods.create)
	async createPeriod() {
		return implement(v1.glPeriods.create).handler(async ({ input }) =>
			this.service.createPeriod(input)
		)
	}

	@Implement(v1.glPeriods.open)
	async openPeriod() {
		return implement(v1.glPeriods.open).handler(async ({ input }) =>
			this.service.openPeriod(input.id)
		)
	}

	@Implement(v1.glPeriods.close)
	async closePeriod() {
		return implement(v1.glPeriods.close).handler(async ({ input }) =>
			this.service.closePeriod(input.id, input.updatedById)
		)
	}

	@Implement(v1.glCurrencies.list)
	async listCurrencies() {
		return implement(v1.glCurrencies.list).handler(async ({ input }) =>
			this.service.listCurrencies(input ?? {})
		)
	}

	@Implement(v1.glCurrencies.create)
	async createCurrency() {
		return implement(v1.glCurrencies.create).handler(async ({ input }) =>
			this.service.createCurrency(input)
		)
	}

	@Implement(v1.glCurrencies.update)
	async updateCurrency() {
		return implement(v1.glCurrencies.update).handler(async ({ input }) =>
			this.service.updateCurrency(input)
		)
	}

	@Implement(v1.glCurrencies.delete)
	async deleteCurrency() {
		return implement(v1.glCurrencies.delete).handler(async ({ input }) =>
			this.service.deleteCurrency(input.currencyCode)
		)
	}

	@Implement(v1.glAccountBalances.trend)
	async listAccountBalanceTrend() {
		return implement(v1.glAccountBalances.trend).handler(async ({ input }) =>
			this.service.getAccountBalanceTrend(input ?? {})
		)
	}

	@Implement(v1.glAccountBalances.ledger)
	async getAccountLedger() {
		return implement(v1.glAccountBalances.ledger).handler(async ({ input }) =>
			this.service.getAccountLedger(input)
		)
	}

	@Implement(v1.glLedger.export)
	async exportLedger() {
		return implement(v1.glLedger.export).handler(async ({ input }) =>
			this.service.exportLedger(input)
		)
	}
}
