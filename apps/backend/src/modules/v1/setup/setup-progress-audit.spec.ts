import { ForbiddenException } from "@nestjs/common"

import { recordPageDenial } from "@/common/security/audit-page-denial"

import { requireSetupAdministrator } from "./setup.controller"

// WSP-3 (P15): skip-step and finish-onboarding refuse a non-administrator the
// same way the service does (`requireAdmin`), and the refusal is audited.
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))
jest.mock("./setup.service", () => ({ SetupService: class {} }))
jest.mock("@/common/security/audit-page-denial", () => {
	const actual = jest.requireActual("@/common/security/audit-page-denial")
	return { ...actual, recordPageDenial: jest.fn(async () => undefined) }
})

const actor = (isAdmin: boolean) => ({
	id: "user-1",
	companyId: "company-1",
	isAdmin,
	role: "super_administrator",
})

describe("setup progress administrator rule (WSP-3)", () => {
	beforeEach(() => jest.mocked(recordPageDenial).mockClear())

	it("lets an administrator through without auditing", async () => {
		await expect(
			requireSetupAdministrator({
				currentActor: actor(true) as never,
				method: "POST",
				path: "/api/v1/setup/skip-step",
			})
		).resolves.toBeUndefined()
		expect(recordPageDenial).not.toHaveBeenCalled()
	})

	it("refuses a non-administrator with the service's message, audited with its reason", async () => {
		const request = {
			currentActor: actor(false) as never,
			method: "POST",
			path: "/api/v1/setup/finish-onboarding",
		}
		await expect(requireSetupAdministrator(request)).rejects.toThrow(
			new ForbiddenException("Company administrator access is required for Company Profile.")
		)
		expect(recordPageDenial).toHaveBeenCalledTimes(1)
		expect(jest.mocked(recordPageDenial).mock.calls[0]).toEqual([
			request.currentActor,
			{ routes: ["/accounting/company-profile"] },
			request,
			{ module: "setup", entityName: "Setup progress" },
			"administrator_required",
		])
	})
})
