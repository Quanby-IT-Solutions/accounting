import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"

import { v1 } from "@/config/api-versions.config"

import { AccountsMaintenanceService } from "./accounts-maintenance.service"

@Controller()
export class AccountsMaintenanceController {
	constructor(private readonly service: AccountsMaintenanceService) {}

	@Implement(v1.accountsMaintenanceChartAccounts.list)
	async listChartAccounts() {
		return implement(v1.accountsMaintenanceChartAccounts.list).handler(async ({ input }) =>
			this.service.listChartAccounts(input ?? {})
		)
	}

	@Implement(v1.accountsMaintenanceChartAccounts.create)
	async createChartAccount() {
		return implement(v1.accountsMaintenanceChartAccounts.create).handler(async ({ input }) =>
			this.service.createChartAccount(input)
		)
	}

	@Implement(v1.accountsMaintenanceChartAccounts.update)
	async updateChartAccount() {
		return implement(v1.accountsMaintenanceChartAccounts.update).handler(async ({ input }) =>
			this.service.updateChartAccount(input)
		)
	}

	@Implement(v1.accountsMaintenanceChartAccounts.deactivate)
	async deactivateChartAccount() {
		return implement(v1.accountsMaintenanceChartAccounts.deactivate).handler(async ({ input }) =>
			this.service.deactivateChartAccount(input.id)
		)
	}

	@Implement(v1.accountsMaintenanceCostCenters.list)
	async listCostCenters() {
		return implement(v1.accountsMaintenanceCostCenters.list).handler(async ({ input }) =>
			this.service.listCostCenters(input ?? {})
		)
	}

	@Implement(v1.accountsMaintenanceCostCenters.create)
	async createCostCenter() {
		return implement(v1.accountsMaintenanceCostCenters.create).handler(async ({ input }) =>
			this.service.createCostCenter(input)
		)
	}

	@Implement(v1.accountsMaintenanceCostCenters.update)
	async updateCostCenter() {
		return implement(v1.accountsMaintenanceCostCenters.update).handler(async ({ input }) =>
			this.service.updateCostCenter(input)
		)
	}

	@Implement(v1.accountsMaintenanceCostCenters.delete)
	async deleteCostCenter() {
		return implement(v1.accountsMaintenanceCostCenters.delete).handler(async ({ input }) =>
			this.service.deleteCostCenter(input.id)
		)
	}

	@Implement(v1.accountsMaintenanceFiscalYears.list)
	async listFiscalYears() {
		return implement(v1.accountsMaintenanceFiscalYears.list).handler(async ({ input }) =>
			this.service.listFiscalYears(input ?? {})
		)
	}

	@Implement(v1.accountsMaintenanceFiscalYears.create)
	async createFiscalYear() {
		return implement(v1.accountsMaintenanceFiscalYears.create).handler(async ({ input }) =>
			this.service.createFiscalYear(input)
		)
	}

	@Implement(v1.accountsMaintenanceFiscalYears.update)
	async updateFiscalYear() {
		return implement(v1.accountsMaintenanceFiscalYears.update).handler(async ({ input }) =>
			this.service.updateFiscalYear(input)
		)
	}

	@Implement(v1.accountsMaintenanceFiscalYears.deactivate)
	async deactivateFiscalYear() {
		return implement(v1.accountsMaintenanceFiscalYears.deactivate).handler(async ({ input }) =>
			this.service.deactivateFiscalYear(input.year)
		)
	}

	@Implement(v1.accountsMaintenanceFundSources.list)
	async listFundSources() {
		return implement(v1.accountsMaintenanceFundSources.list).handler(async ({ input }) =>
			this.service.listFundSources(input ?? {})
		)
	}

	@Implement(v1.accountsMaintenanceFundSources.create)
	async createFundSource() {
		return implement(v1.accountsMaintenanceFundSources.create).handler(async ({ input }) =>
			this.service.createFundSource(input)
		)
	}

	@Implement(v1.accountsMaintenanceFundSources.update)
	async updateFundSource() {
		return implement(v1.accountsMaintenanceFundSources.update).handler(async ({ input }) =>
			this.service.updateFundSource(input)
		)
	}

	@Implement(v1.accountsMaintenanceFundSources.deactivate)
	async deactivateFundSource() {
		return implement(v1.accountsMaintenanceFundSources.deactivate).handler(async ({ input }) =>
			this.service.deactivateFundSource(input.id)
		)
	}
}
