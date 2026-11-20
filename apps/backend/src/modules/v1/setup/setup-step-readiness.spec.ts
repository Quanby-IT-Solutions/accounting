import { PgDialect } from "drizzle-orm/pg-core"

import type { CurrentActor } from "@/common/security/actor-policy"
import type { SetupCompletionState } from "@/common/security/setup-completion"
import { bindWorkspaceActor, runWorkspaceContext } from "@/common/security/workspace-context"

import { SetupService } from "./setup.service"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))

const requirements = {
	companyProfile: true,
	chartOfAccounts: false,
	taxConfiguration: false,
	documentSeries: true,
	openingTrialBalance: false,
	productsServices: false,
	customers: false,
	usersRoles: true,
}

function fixture(state: Partial<SetupCompletionState> = {}, useRealReadiness = false) {
	const service = new SetupService()
	const execute = jest.fn()
	Object.defineProperty(service, "db", { value: { execute } })
	const ensureCompany = jest
		.spyOn(service as any, "ensureCompanyForUser")
		.mockResolvedValue("selected-client")
	const saveAccounts = jest
		.spyOn(service as any, "ensureRequiredAccounts")
		.mockResolvedValue(undefined)
	const saveTax = jest.spyOn(service as any, "ensureTaxConfigurations").mockResolvedValue(undefined)
	const markSaved = jest.spyOn(service as any, "markSavedSetupStep").mockResolvedValue(undefined)
	if (!useRealReadiness)
		jest.spyOn(service as any, "loadSetupCompletionState").mockResolvedValue({
			companyId: "selected-client",
			isComplete: false,
			requirements,
			...state,
		})
	return { service, execute, ensureCompany, saveAccounts, saveTax, markSaved }
}

describe("continuing account and tax setup without a new record", () => {
	it.each([
		["accounts", "Activate at least one posting account"],
		["tax", "Add and activate the required tax configurations"],
	] as const)(
		"rejects empty %s Continue for a client with 41 Draft / 6 For Review accounts and no tax rules",
		async (step, message) => {
			// This is the live readiness projection for the affected workspace: its
			// 47 saved accounts are inactive, and it has no saved tax configuration.
			const f = fixture()
			await expect(f.service.saveStep({ step, draft: {} }, "accountant")).rejects.toThrow(message)
			await expect(f.service.saveStep({ step, draft: {} }, "accountant")).rejects.toThrow(
				"Skip for now"
			)
			expect(f.ensureCompany).not.toHaveBeenCalled()
			expect(f.saveAccounts).not.toHaveBeenCalled()
			expect(f.saveTax).not.toHaveBeenCalled()
			expect(f.markSaved).not.toHaveBeenCalled()
			expect(f.execute).not.toHaveBeenCalled()
		}
	)

	it.each([
		["accounts", "chartOfAccounts"],
		["tax", "taxConfiguration"],
	] as const)(
		"continues already-ready %s without creating records or marking another save",
		async (step, key) => {
			const f = fixture({ requirements: { ...requirements, [key]: true } })
			await expect(f.service.saveStep({ step, draft: {} }, "accountant")).resolves.toEqual({
				ok: true,
				companyId: "selected-client",
				step,
			})
			expect(f.ensureCompany).not.toHaveBeenCalled()
			expect(f.saveAccounts).not.toHaveBeenCalled()
			expect(f.saveTax).not.toHaveBeenCalled()
			expect(f.markSaved).not.toHaveBeenCalled()
			expect(f.execute).not.toHaveBeenCalled()
		}
	)

	it.each(["accounts", "tax"] as const)(
		"does not substitute an old completion marker for live %s records",
		async step => {
			const f = fixture({ isComplete: true })
			await expect(f.service.saveStep({ step, draft: {} }, "accountant")).rejects.toMatchObject({
				status: 409,
			})
			expect(f.markSaved).not.toHaveBeenCalled()
			expect(f.ensureCompany).not.toHaveBeenCalled()
		}
	)

	it.each(["accounts", "tax"] as const)(
		"cannot continue %s when there is no selected company",
		async step => {
			const f = fixture({
				companyId: null,
				requirements: { ...requirements, chartOfAccounts: true, taxConfiguration: true },
			})
			await expect(f.service.saveStep({ step }, "accountant")).rejects.toMatchObject({
				status: 409,
			})
			expect(f.ensureCompany).not.toHaveBeenCalled()
			expect(f.markSaved).not.toHaveBeenCalled()
		}
	)

	it.each([
		["accounts", { accountCode: "4010" }],
		["accounts", { accountName: "Service Revenue" }],
		["accounts", { status: "Draft" }],
		["tax", { code: "VAT12" }],
		["tax", { name: "VAT 12%" }],
		["tax", { code: " ", name: "VAT 12%" }],
	] as const)(
		"rejects a partial %s record before creating a company or changing saved steps: %j",
		async (step, draft) => {
			const f = fixture()
			await expect(f.service.saveStep({ step, draft }, "accountant")).rejects.toMatchObject({
				status: 400,
			})
			expect(f.ensureCompany).not.toHaveBeenCalled()
			expect(f.saveAccounts).not.toHaveBeenCalled()
			expect(f.saveTax).not.toHaveBeenCalled()
			expect(f.markSaved).not.toHaveBeenCalled()
			expect(f.execute).not.toHaveBeenCalled()
		}
	)

	it.each(["Draft", "For Review"])(
		"still saves an explicitly entered %s account without activating it",
		async status => {
			const f = fixture()
			const draft = { accountCode: "4010", accountName: "Service Revenue", status }
			await expect(
				f.service.saveStep({ step: "accounts", draft }, "accountant")
			).resolves.toMatchObject({ ok: true })
			expect(f.saveAccounts).toHaveBeenCalledWith("selected-client", draft)
			expect(draft.status).toBe(status)
			expect(f.markSaved).toHaveBeenCalledWith("selected-client", "accountant", "accounts")
		}
	)

	it("still passes a fully entered tax Draft through normal validation and persistence", async () => {
		const f = fixture()
		const draft = {
			code: "VAT12",
			name: "VAT 12%",
			status: "Draft",
			taxType: "VATable",
			rate: "12",
		}
		await expect(f.service.saveStep({ step: "tax", draft }, "accountant")).resolves.toMatchObject({
			ok: true,
		})
		expect(f.saveTax).toHaveBeenCalledWith("selected-client", draft)
		expect(draft.status).toBe("Draft")
		expect(f.markSaved).toHaveBeenCalledWith("selected-client", "accountant", "tax")
	})

	it.each(["accounts", "tax"] as const)(
		"checks the active client for %s rather than the accountant's ready home",
		async step => {
			const f = fixture({}, true)
			const queries: ReturnType<PgDialect["sqlToQuery"]>[] = []
			f.execute.mockImplementation(async statement => {
				const query = new PgDialect().sqlToQuery(statement)
				queries.push(query)
				const companyId = query.params[0]
				return {
					rows: [
						{
							companyId,
							...requirements,
							chartOfAccounts: companyId === "ready-home",
							taxConfiguration: companyId === "ready-home",
							companyMarkedComplete: false,
							checklistComplete: false,
						},
					],
				}
			})
			const home = {
				id: "accountant",
				companyId: "ready-home",
				role: "accountant",
				isAdmin: false,
			} as CurrentActor
			await runWorkspaceContext(async () => {
				bindWorkspaceActor(
					{
						...home,
						companyId: "selected-client",
						homeCompanyId: home.companyId,
						isClientWorkspace: true,
						workspaceRole: "accountant",
					},
					home,
					"session"
				)
				await expect(f.service.saveStep({ step, draft: {} }, home.id)).rejects.toMatchObject({
					status: 409,
				})
			})
			expect(queries).toHaveLength(1)
			expect(queries[0]?.params).toEqual(["selected-client"])
			expect(queries[0]?.sql).not.toContain("target_user")
			expect(f.markSaved).not.toHaveBeenCalled()
			expect(f.ensureCompany).not.toHaveBeenCalled()
		}
	)
})
