import { BadRequestException } from "@nestjs/common"

import { SetupController } from "./setup.controller"
import type { SetupService } from "./setup.service"

jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => undefined }))

jest.mock("@repo/db/client", () => ({
	createDBClient: jest.fn(() => {
		throw new Error("This controller test must not connect to a database.")
	}),
}))

const session = {
	user: { id: "administrator", isAdmin: true, role: "super_administrator" },
} as unknown as Parameters<SetupController["saveStep"]>[1]

function fixture() {
	const service = {
		saveStep: jest.fn().mockResolvedValue({ ok: true }),
		initializeRecords: jest.fn().mockResolvedValue({ ok: true }),
		updateRecord: jest.fn().mockResolvedValue({ ok: true }),
		deleteRecord: jest.fn().mockResolvedValue({ ok: true }),
		updateRecordStatus: jest.fn().mockResolvedValue({ ok: true }),
		listModuleRecords: jest.fn().mockResolvedValue({ records: [] }),
	}
	return { controller: new SetupController(service as unknown as SetupService), service }
}

describe("invoice setup API scope", () => {
	it("rejects chart mutations for administrators before calling the service", async () => {
		const { controller, service } = fixture()
		const operations = [
			// @ts-expect-error Historical clients can still submit this retired setup step.
			() => controller.saveStep({ step: "accounts", draft: {} }, session),
			() => controller.initializeRecords({ module: "accounts" }, session),
			() => controller.updateRecord("accounts", "4", { accountName: "Changed" }, session),
			() => controller.deleteRecord("accounts", "4", session),
			() => controller.updateRecordStatus("accounts", "4", { status: "Archived" }, session),
		]
		for (const operation of operations)
			await expect(operation()).rejects.toBeInstanceOf(BadRequestException)
		for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled()
	})

	it("rejects unsupported and malformed setup requests before calling the service", async () => {
		const { controller, service } = fixture()
		await expect(controller.initializeRecords(null, session)).rejects.toBeInstanceOf(
			BadRequestException
		)
		await expect(controller.updateRecord("users", "4", {}, session)).rejects.toBeInstanceOf(
			BadRequestException
		)
		await expect(controller.moduleRecords(undefined, session)).rejects.toBeInstanceOf(
			BadRequestException
		)
		await expect(controller.moduleRecords("suppliers", session)).rejects.toBeInstanceOf(
			BadRequestException
		)
		for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled()
	})

	it.each(["company", "tax"] as const)("keeps the %s invoice setup step", async step => {
		const { controller, service } = fixture()
		const body = { step, draft: { name: "Invoice setup" } }
		await expect(controller.saveStep(body, session)).resolves.toEqual({ ok: true })
		expect(service.saveStep).toHaveBeenCalledWith(body, "administrator")
	})

	it("forwards tax record changes with the authenticated actor", async () => {
		const { controller, service } = fixture()
		const draft = { code: "VAT12", name: "VAT 12%" }
		await controller.initializeRecords({ module: "tax" }, session)
		await controller.updateRecord("tax", "4", draft, session)
		await controller.deleteRecord("tax", "4", session)
		await controller.updateRecordStatus("tax", "4", { status: "Archived" }, session)
		expect(service.initializeRecords).toHaveBeenCalledWith("tax", "administrator")
		expect(service.updateRecord).toHaveBeenCalledWith("tax", 4, draft, "administrator")
		expect(service.deleteRecord).toHaveBeenCalledWith("tax", 4, "administrator")
		expect(service.updateRecordStatus).toHaveBeenCalledWith("tax", 4, "Archived", "administrator")
	})

	it.each(["company-profile", "tax-configuration", "chart-of-accounts"])(
		"keeps the read-only %s lookup needed by invoice setup",
		async moduleKey => {
			const { controller, service } = fixture()
			await expect(controller.moduleRecords(moduleKey, session)).resolves.toEqual({ records: [] })
			expect(service.listModuleRecords).toHaveBeenCalledWith("administrator", moduleKey)
		}
	)
})
