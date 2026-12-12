import { ForbiddenException } from "@nestjs/common"
import { Test } from "@nestjs/testing"

import { BirTechnicalModule } from "./bir-technical.module"
import { BirTechnicalService } from "./bir-technical.service"

jest.mock("./bir-technical.controller", () => ({ BirTechnicalController: class {} }))
jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({ execute: jest.fn() })) }))
jest.mock("@/common/security/actor-policy", () => ({
	assertPlatformAdministrator: jest.fn(async () => {
		throw new ForbiddenException("Platform administrator approval is required")
	}),
	assertCompanyAccess: jest.fn(async () => {
		throw new ForbiddenException("Company access denied")
	}),
	requireCurrentActor: jest.fn(async () => ({ id: "user", companyId: "other", isAdmin: false })),
	isPlatformAdministrator: jest.fn(() => false),
	isCompanyAdministrator: jest.fn(() => false),
}))

describe("BIR technical authorization", () => {
	const service = new BirTechnicalService({ execute: jest.fn() } as never)

	it("initializes the service through the actual Nest module", async () => {
		const module = await Test.createTestingModule({ imports: [BirTechnicalModule] }).compile()
		try {
			expect(module.get(BirTechnicalService)).toBeInstanceOf(BirTechnicalService)
		} finally {
			await module.close()
		}
	})

	it("refuses the release log without a platform administrator", async () => {
		await expect(service.listReleases("user")).rejects.toThrow(
			"Platform administrator approval is required"
		)
	})

	it("refuses another workspace's transition export", async () => {
		await expect(service.transitionExport("user", "company-a")).rejects.toThrow(
			"A workspace administrator is required"
		)
	})

	it("refuses own-billing outside the caller's company", async () => {
		await expect(service.ownBillingReport("user", "company-a")).rejects.toThrow(
			"Company access denied"
		)
	})
})
