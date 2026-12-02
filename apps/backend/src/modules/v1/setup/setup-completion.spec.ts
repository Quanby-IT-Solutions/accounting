import { PgDialect } from "drizzle-orm/pg-core"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const columns = new Set([
	"id",
	"company_id",
	"company_profile_completed",
	"chart_of_accounts_completed",
	"tax_configuration_completed",
	"products_services_completed",
	"customers_completed",
	"users_roles_completed",
	"completed_by_id",
	"completed_at",
	"status",
	"created_at",
	"updated_at",
])

function fixture(overrides: Record<string, unknown> = {}) {
	const service = new SetupService()
	const checklist = {
		id: 7,
		status: "complete",
		companyMarkedComplete: false,
		companyProfileCompleted: true,
		chartOfAccountsCompleted: true,
		taxConfigurationCompleted: true,
		productsServicesCompleted: true,
		customersCompleted: true,
		usersRolesCompleted: true,
		completedById: "original-admin",
		...overrides,
	}
	const execute = jest.fn().mockResolvedValue({ rows: [checklist] })
	Object.defineProperty(service, "db", { value: { execute } })
	jest.spyOn(service as any, "tableExists").mockResolvedValue(true)
	jest.spyOn(service as any, "getTableColumns").mockResolvedValue(columns)
	return { service, execute }
}

describe("saving steps after setup completion", () => {
	it("finishes invoice setup without requiring or changing accounting completion", async () => {
		const { service, execute } = fixture()
		const requirements = {
			companyProfile: true,
			chartOfAccounts: false,
			taxConfiguration: true,
			documentSeries: true,
			openingTrialBalance: false,
			productsServices: true,
			customers: true,
			usersRoles: true,
		}
		jest.spyOn(service as any, "loadSetupCompletionState").mockResolvedValue({
			companyId: "company-a",
			isComplete: true,
			requirements,
		})
		await expect(service.complete("setup-admin")).resolves.toEqual({
			ok: true,
			redirectTo: "/accounting/sales-invoice",
		})
		const writes = execute.mock.calls.map(([statement]) => new PgDialect().sqlToQuery(statement))
		expect(writes).toHaveLength(2)
		expect(writes[1]!.sql).not.toContain("chart_of_accounts_completed")
		expect(writes[1]!.sql).not.toContain("opening_trial_balance")
	})

	it.each(["company", "accounts", "tax"])(
		"preserves completed company checklist and original completion metadata after editing %s",
		async step => {
			const { service, execute } = fixture()
			await (service as any).markSavedSetupStep("company-a", "different-admin", step)
			expect(execute).toHaveBeenCalledTimes(1)
			const query = new PgDialect().sqlToQuery(execute.mock.calls[0]![0])
			expect(query.sql.trimStart()).toMatch(/^SELECT\b/)
			expect(query.params).toContain("company-a")
		}
	)

	it.each([7, null])(
		"preserves the company completion marker when checklist ID is %s and status is pending",
		async id => {
			const { service, execute } = fixture({
				id,
				status: "pending",
				companyMarkedComplete: true,
			})
			await (service as any).markSavedSetupStep("company-a", "different-admin", "company")
			expect(execute).toHaveBeenCalledTimes(1)
		}
	)

	it("continues tracking the saved step for a genuinely incomplete company", async () => {
		const { service, execute } = fixture({
			status: "pending",
			companyProfileCompleted: true,
			chartOfAccountsCompleted: false,
			taxConfigurationCompleted: false,
			productsServicesCompleted: false,
			customersCompleted: false,
			usersRolesCompleted: false,
			completedById: "setup-admin",
		})
		await (service as any).markSavedSetupStep("company-a", "setup-admin", "accounts")
		expect(execute).toHaveBeenCalledTimes(2)
		const query = new PgDialect().sqlToQuery(execute.mock.calls[1]![0])
		expect(query.sql).toContain("INSERT INTO setup_checklist")
		expect(query.sql).toContain('"chart_of_accounts_completed" = true')
		expect(query.params).toEqual(expect.arrayContaining(["company-a", "setup-admin"]))
		// Only this step is updated; another member's completed work and metadata survive.
		const update = query.sql.split("DO UPDATE SET")[1]!
		expect(update).not.toContain("company_profile_completed")
		expect(update).not.toContain("tax_configuration_completed")
		expect(update).not.toContain("completed_by_id")
		expect(update).not.toContain("status")
	})
})
