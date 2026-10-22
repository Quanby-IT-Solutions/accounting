import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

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
			this.service.listBankAccounts(input ?? {})
		)
	}

	@Implement(v1.treasuryBankAccounts.create)
	async createBankAccount() {
		return implement(v1.treasuryBankAccounts.create).handler(async ({ input }) =>
			this.service.createBankAccount(input)
		)
	}

	@Implement(v1.treasuryBankAccounts.update)
	async updateBankAccount() {
		return implement(v1.treasuryBankAccounts.update).handler(async ({ input }) =>
			this.service.updateBankAccount(input)
		)
	}

	@Implement(v1.treasuryBankAccounts.deactivate)
	async deactivateBankAccount() {
		return implement(v1.treasuryBankAccounts.deactivate).handler(async ({ input }) =>
			this.service.deactivateBankAccount(input.id)
		)
	}

	@Implement(v1.treasuryBankTransactions.list)
	async listBankTransactions() {
		return implement(v1.treasuryBankTransactions.list).handler(async ({ input }) =>
			this.service.listBankTransactions(input ?? {})
		)
	}

	@Implement(v1.treasuryBankTransactions.create)
	async createBankTransaction() {
		return implement(v1.treasuryBankTransactions.create).handler(async ({ input }) =>
			this.service.createBankTransaction(input)
		)
	}

	@Implement(v1.treasuryBankTransactions.importStatement)
	async importStatement() {
		return implement(v1.treasuryBankTransactions.importStatement).handler(async ({ input }) =>
			this.service.importBankStatement(input)
		)
	}

	@Implement(v1.treasuryBankTransactions.createTransfer)
	async createTransfer() {
		return implement(v1.treasuryBankTransactions.createTransfer).handler(async ({ input }) =>
			this.service.createTransfer(input)
		)
	}

	@Implement(v1.treasuryBankTransactions.reverse)
	async reverseTransaction() {
		return implement(v1.treasuryBankTransactions.reverse).handler(async ({ input }) =>
			this.service.reverseTransaction(input)
		)
	}

	@Implement(v1.treasuryBankTransactions.delete)
	async deleteTransaction() {
		return implement(v1.treasuryBankTransactions.delete).handler(async ({ input }) =>
			this.service.deleteTransaction(input)
		)
	}

	@Implement(v1.treasuryCashPosition.get)
	async getCashPosition() {
		return implement(v1.treasuryCashPosition.get).handler(async ({ input }) =>
			this.service.getCashPosition(input ?? {})
		)
	}

	@Implement(v1.treasuryReleaseUtilization.list)
	async listReleaseUtilization() {
		return implement(v1.treasuryReleaseUtilization.list).handler(async ({ input }) =>
			this.service.listReleaseUtilization(input ?? {})
		)
	}
}
