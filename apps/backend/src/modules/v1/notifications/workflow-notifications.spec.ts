import { PATH_METADATA } from "@nestjs/common/constants"

import { requireCompanyActor, requireCurrentActor } from "@/common/security/actor-policy"

import { NotificationsService } from "./notifications.service"
import { WorkflowNotificationsController } from "./workflow-notifications.controller"

jest.mock("@repo/db/client", () => ({ createDBClient: jest.fn(() => ({})) }))
jest.mock("@/common/realtime/realtime.service", () => ({ RealtimeService: class {} }))
jest.mock("@/common/security/actor-policy", () => ({
	requireCompanyActor: jest.fn(),
	requireCurrentActor: jest.fn(),
	isPlatformAdministrator: () => false,
}))
jest.mock("@thallesp/nestjs-better-auth", () => ({ Session: () => () => {} }))
jest.mock("@repo/contracts", () => ({
	APP_ROLES: ["super_administrator"],
	isAppRole: (value: unknown) => value === "super_administrator",
	toAppRole: (value: unknown) =>
		["super_administrator", "superadmin", "accounting", "supply", "inspection", "enduser"].includes(
			value as string
		)
			? "super_administrator"
			: null,
}))

function fixture() {
	const realtime = { emitCollectionUpdated: jest.fn(), emitNotificationCreated: jest.fn() }
	const service = new NotificationsService(realtime as any)
	const publish = jest.spyOn(service, "publishSystem").mockImplementation(
		async input =>
			({
				...input,
				id: "server-notification",
				createdAt: "2026-10-23T00:00:00.000Z",
				readByRoles: [],
				readByUserIds: [],
			}) as any
	)
	return { service, publish, realtime }
}

const notification = { title: "Request sent", message: "A requisition is awaiting review." }

describe("authenticated workflow notifications", () => {
	beforeEach(() => {
		jest
			.mocked(requireCompanyActor)
			.mockResolvedValue({ id: "actor-a", companyId: "company-a" } as any)
	})
	afterEach(() => jest.clearAllMocks())

	it("binds company and actor identity on the server while preserving bounded workflow context", async () => {
		const { service, publish } = fixture()
		const result = await service.publishWorkflow(
			{
				...notification,
				audience: "supply",
				deepLink: "/enduser/request-item?id=4",
				companyId: "company-b",
				id: "forged-id",
				createdAt: "1900-01-01",
				context: {
					companyId: "company-b",
					actorId: "victim",
					userId: "victim",
					requestId: "4",
					readByUserIds: ["victim"],
				},
			},
			"actor-a"
		)
		expect(requireCompanyActor).toHaveBeenCalledWith("actor-a")
		expect(publish).toHaveBeenCalledWith({
			...notification,
			audience: "super_administrator",
			deepLink: "/enduser/request-item?id=4",
			context: { companyId: "company-a", actorId: "actor-a", requestId: "4" },
		})
		expect(result.id).toBe("server-notification")
	})

	it.each([
		{ title: "", message: "Message" },
		{ title: "a".repeat(161), message: "Message" },
		{ ...notification, message: "a".repeat(2001) },
		{ ...notification, audience: "unknown-role" },
		{ ...notification, deepLink: "https://evil.example/path" },
		{ ...notification, deepLink: "//evil.example/path" },
		{ ...notification, deepLink: "/\\evil.example" },
		{ ...notification, deepLink: "/path\nheader" },
		{ ...notification, context: [] },
		{ ...notification, context: JSON.parse('{"__proto__":{"polluted":true}}') },
		{ ...notification, context: { value: "a".repeat(1001) } },
		{ ...notification, context: { a: { b: { c: { d: { e: true } } } } } },
	])("rejects invalid content without creating a notification: %j", async input => {
		const { service, publish } = fixture()
		await expect(service.publishWorkflow(input, "actor-a")).rejects.toMatchObject({ status: 400 })
		expect(publish).not.toHaveBeenCalled()
	})

	it("requires an active company actor before creating anything", async () => {
		const { service, publish } = fixture()
		jest.mocked(requireCompanyActor).mockRejectedValueOnce(new Error("Unavailable"))
		await expect(service.publishWorkflow(notification, "revoked")).rejects.toThrow("Unavailable")
		expect(publish).not.toHaveBeenCalled()
	})

	it("persists and delivers the company notification through the existing notification service", async () => {
		const { service, publish, realtime } = fixture()
		publish.mockRestore()
		jest.spyOn(service as any, "ensureStorage").mockResolvedValue(undefined)
		const tx = { execute: jest.fn() }
		Object.defineProperty(service, "db", { value: { transaction: async (work: any) => work(tx) } })
		const save = jest.spyOn(service as any, "saveCollection").mockResolvedValue(undefined)
		jest.spyOn(service as any, "loadCollection").mockResolvedValue([])
		const result = await service.publishWorkflow(notification, "actor-a")
		expect(save).toHaveBeenCalledWith([result], tx, expect.any(Date))
		expect(realtime.emitNotificationCreated).toHaveBeenCalledWith(result)
		jest.spyOn(service as any, "loadCollection").mockResolvedValue([result])
		jest.mocked(requireCurrentActor).mockResolvedValue({
			id: "actor-b",
			companyId: "company-b",
			role: "super_administrator",
		} as any)
		await expect(service.list({}, "actor-b")).resolves.toEqual([])
	})

	it("registers the versioned workflow route and forwards only the session identity", async () => {
		const { service, publish } = fixture()
		const controller = new WorkflowNotificationsController(service)
		expect(Reflect.getMetadata(PATH_METADATA, WorkflowNotificationsController)).toBe(
			"notifications"
		)
		expect(
			Reflect.getMetadata(PATH_METADATA, WorkflowNotificationsController.prototype.publish)
		).toBe("workflow")
		await controller.publish(notification, { user: { id: "actor-a" } } as any)
		expect(publish).toHaveBeenCalledTimes(1)
		await expect(controller.publish(notification, null as any)).rejects.toMatchObject({
			status: 401,
		})
	})
})
