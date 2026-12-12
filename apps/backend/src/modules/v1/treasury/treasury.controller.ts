import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { Session, type UserSession } from "@thallesp/nestjs-better-auth"

import { withHttpErrors } from "@/common/security/orpc-http-error"
import { PlatformAdministration } from "@/common/security/platform-administration"
import { v1 } from "@/config/api-versions.config"

import { TreasuryService } from "./treasury.service"

@PlatformAdministration()
@Controller()
export class TreasuryController {
	constructor(private readonly service: TreasuryService) {}

	@Implement(v1.treasuryBankAccounts.list)
	async listBankAccounts() {
		return implement(v1.treasuryBankAccounts.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listBankAccounts(input ?? {}))
		)
	}

	@Implement(v1.treasuryBankAccounts.create)
	async createBankAccount(@Session() session: UserSession) {
		return implement(v1.treasuryBankAccounts.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createBankAccount(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankAccounts.update)
	async updateBankAccount(@Session() session: UserSession) {
		return implement(v1.treasuryBankAccounts.update).handler(async ({ input }) =>
			withHttpErrors(() => this.service.updateBankAccount(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankAccounts.deactivate)
	async deactivateBankAccount(@Session() session: UserSession) {
		return implement(v1.treasuryBankAccounts.deactivate).handler(async ({ input }) =>
			withHttpErrors(() => this.service.deactivateBankAccount(input.id, session.user.id))
		)
	}

	@Implement(v1.treasuryBankTransactions.list)
	async listBankTransactions() {
		return implement(v1.treasuryBankTransactions.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listBankTransactions(input ?? {}))
		)
	}

	@Implement(v1.treasuryBankTransactions.create)
	async createBankTransaction(@Session() session: UserSession) {
		return implement(v1.treasuryBankTransactions.create).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createBankTransaction(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankTransactions.importStatement)
	async importStatement(@Session() session: UserSession) {
		return implement(v1.treasuryBankTransactions.importStatement).handler(async ({ input }) =>
			withHttpErrors(() => this.service.importBankStatement(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankTransactions.createTransfer)
	async createTransfer(@Session() session: UserSession) {
		return implement(v1.treasuryBankTransactions.createTransfer).handler(async ({ input }) =>
			withHttpErrors(() => this.service.createTransfer(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankTransactions.reverse)
	async reverseTransaction(@Session() session: UserSession) {
		return implement(v1.treasuryBankTransactions.reverse).handler(async ({ input }) =>
			withHttpErrors(() => this.service.reverseTransaction(input, session.user.id))
		)
	}

	@Implement(v1.treasuryBankTransactions.delete)
	async deleteTransaction(@Session() session: UserSession) {
		return implement(v1.treasuryBankTransactions.delete).handler(async ({ input }) =>
			withHttpErrors(() => this.service.deleteTransaction(input, session.user.id))
		)
	}

	@Implement(v1.treasuryCashPosition.get)
	async getCashPosition() {
		return implement(v1.treasuryCashPosition.get).handler(async ({ input }) =>
			withHttpErrors(() => this.service.getCashPosition(input ?? {}))
		)
	}

	@Implement(v1.treasuryReleaseUtilization.list)
	async listReleaseUtilization() {
		return implement(v1.treasuryReleaseUtilization.list).handler(async ({ input }) =>
			withHttpErrors(() => this.service.listReleaseUtilization(input ?? {}))
		)
	}
}
